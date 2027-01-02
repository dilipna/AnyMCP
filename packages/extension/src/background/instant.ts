// Instant mode, service-worker side: which tabs the person opened up to their AI app, and running one Instant call.
//
// A session is ONE tab on ONE site (origin), started by the person from the side panel or the page's context menu.
// It ends when they press Stop (banner or panel), close the tab, the tab leaves the site, or Chrome restarts
// (sessions live in chrome.storage.session). Chrome's `activeTab` grant, given when the person clicks the AnyMCP icon or
// its context-menu item on that tab, lets AnyMCP use the tab without a permanent site permission; Chrome keeps that
// grant while the tab stays on the same site and drops it when the tab moves to another one, exactly when the session
// ends. A site the person allowed permanently (Settings → Allowed sites) works too.
//
// Consent model (owner decision 2026-11-28): turning Instant on is consent for the AI app to read and act in that tab;
// actions that look like buying, sending, deleting, saving or submitting still need an approval in the panel each time.

import {
  INSTANT_APPROVAL_TTL_SECONDS,
  INSTANT_DEFINITION_HASH,
  INSTANT_TOOL_VERSION,
  computeBindingHash,
  formatIssues,
  instantToolSpec,
  makeEnvelope,
  redactEnvelopeForStorage,
  validateAgainstSchema,
  type ActionMayHaveOccurred,
  type ApprovalRequest,
  type InstantKey,
  type InstantToolSpec,
  type OutcomeStatus,
  type ReasonCode,
  type ResultEnvelope,
  type RunPhase,
  type RunRecord,
} from "anymcp-protocol";
import type { ActResult, CheckResult, InstantAction, PageSnapshot } from "../shared/messages";
import type { InstantMode, InstantSessionView } from "../shared/types";
import type { ApprovalCenter } from "./approvals";
import { getLevels, getSession, getSettings, levelFor, rememberLevel, setSession, upsertRun } from "./storage";
import { TabError, ensureContent, getOwnedTabs, navigationStarted, send, waitComplete } from "./tabs";

export interface InstantSession {
  tabId: number;
  origin: string;
  title: string;
  startedAt: string;
  lastAction: { at: string; text: string } | null;
  /** What the AI app may do here; missing on sessions stored by 0.2.x, which means "ask_risky". */
  mode?: InstantMode;
}

export const modeOf = (s: Pick<InstantSession, "mode">): InstantMode => s.mode ?? "ask_risky";
const MODE_LABEL: Record<InstantMode, string> = { read: "read only", ask_risky: "asks before risky actions", ask_all: "asks before every action" };
const ASK_ALL_REASON = "you chose “Ask before every action” for this site";
const readOnlyStop = (origin: string) =>
  new Stop(
    "denied",
    "tool_disabled",
    `Instant is read-only for ${origin}: the person lets the AI app read and scroll this page, but not click, type, choose, press keys or open pages. Nothing was done. If an action is needed, ask the person to change “What your AI app may do here” in the AnyMCP panel.`,
  );

export interface InstantDeps {
  approvals: ApprovalCenter;
  sendEvent: (executionId: string, phase: RunPhase, detail?: string) => void;
  onChange: () => void;
  setBadge: (kind: "idle" | "running" | "approval") => void;
  /** A recorded tool is running or being tested: one thing at a time. */
  otherRunActive: () => boolean;
}

export interface InstantRequest {
  executionId: string;
  toolId: string;
  version: number;
  definitionHash: string;
  args: Record<string, unknown>;
}

/** Pages no extension may script; saying so beats a confusing failure. */
export function closedToExtensions(url: URL): string | null {
  if (url.protocol !== "https:" && url.protocol !== "http:") return "AnyMCP works on web pages (http and https) only, not on browser pages, files or PDFs.";
  if (url.host === "chromewebstore.google.com" || (url.host === "chrome.google.com" && url.pathname.startsWith("/webstore"))) {
    return "Chrome does not let any extension use the Chrome Web Store.";
  }
  return null;
}

const HOW_TO_TURN_ON =
  "Ask the user to open the website in Chrome, click the AnyMCP icon in the toolbar and choose “Turn on Instant MCP” (or right-click the page and choose “AnyMCP: give my AI app this page”).";
const KEY = "instantSessions";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Match the AI app's `site` (an origin, a host, or any address on the site) to a session. */
export function matchSite(sessions: InstantSession[], site: string): InstantSession | undefined {
  const s = site.trim().toLowerCase().replace(/\/+$/, "");
  if (!s) return undefined;
  // exact: the origin, the host with its port, or any address on that origin
  for (const x of sessions) {
    const u = new URL(x.origin);
    if (s === x.origin.toLowerCase() || s === u.host.toLowerCase()) return x;
    try {
      if (new URL(s).origin.toLowerCase() === x.origin.toLowerCase()) return x;
    } catch {
      /* not an address */
    }
  }
  // loose: the host name alone (with or without www.), only when exactly one tab matches it, never a guess between two
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  const loose = sessions.filter((x) => bare(new URL(x.origin).hostname) === bare(s));
  return loose.length === 1 ? loose[0] : undefined;
}

interface Busy {
  executionId: string;
  cancelled: boolean;
  tool: string;
  origin: string | null;
}

class Stop extends Error {
  constructor(readonly status: OutcomeStatus, readonly reason: ReasonCode, message: string, readonly acted: ActionMayHaveOccurred = false) {
    super(message);
  }
}

/** After an action the tab ended up on another website: Instant ends there (AnyMCP may not see that site). */
class LeftSite extends Error {}

export class InstantManager {
  busy: Busy | null = null;

  constructor(private readonly d: InstantDeps) {}

  // ---------------------------------------------------------------- sessions
  async sessions(): Promise<InstantSession[]> {
    return getSession<InstantSession[]>(KEY, []);
  }

  private async save(list: InstantSession[]) {
    await setSession(KEY, list);
    this.d.onChange();
  }

  async views(): Promise<InstantSessionView[]> {
    return (await this.sessions()).map((s) => ({ tabId: s.tabId, origin: s.origin, title: s.title, startedAt: s.startedAt, lastAction: s.lastAction, mode: modeOf(s) }));
  }

  async sessionFor(tabId: number): Promise<InstantSession | undefined> {
    return (await this.sessions()).find((s) => s.tabId === tabId);
  }

  /** Turn Instant on for a tab. Needs the tab's address to be visible to AnyMCP (activeTab or an allowed site). */
  async start(tabId: number): Promise<{ ok: true; origin: string } | { ok: false; error: string }> {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return { ok: false, error: "That tab is gone." };
    if (Object.values(await getOwnedTabs()).includes(tabId)) return { ok: false, error: "That is a tab AnyMCP opened to run recorded tools (they navigate it). Use Instant MCP in a tab of your own." };
    const raw = tab.url || tab.pendingUrl;
    if (!raw) {
      return { ok: false, error: "Chrome has not let AnyMCP see this tab yet. Click the AnyMCP icon in Chrome's toolbar while this tab is showing (or right-click the page → AnyMCP), then turn Instant on." };
    }
    const url = new URL(raw);
    const closed = closedToExtensions(url);
    if (closed) return { ok: false, error: closed };
    const origin = url.origin;
    try {
      await ensureContent(tabId, [origin], null, 8000);
    } catch (e) {
      if (e instanceof TabError && e.kind === "denied")
        return { ok: false, error: "Chrome did not let AnyMCP use this tab. Click the AnyMCP icon in the toolbar while this tab is showing (Chrome then lets AnyMCP use it), then turn Instant on." };
      return { ok: false, error: `AnyMCP could not start on this page: ${(e as Error).message}` };
    }
    // Start at the level the person chose for this site before (remembered on this computer), else the default.
    const mode = levelFor(await getLevels(), origin);
    const list = (await this.sessions()).filter((s) => s.tabId !== tabId);
    list.push({ tabId, origin, title: (tab.title ?? origin).slice(0, 120), startedAt: new Date().toISOString(), lastAction: null, mode });
    await this.save(list);
    await this.banner(tabId, origin, true, mode === "read");
    void chrome.action.setBadgeText({ tabId, text: "AI" }).catch(() => undefined);
    void chrome.action.setBadgeBackgroundColor({ tabId, color: "#6941c6" }).catch(() => undefined);
    return { ok: true, origin };
  }

  async stop(tabId: number): Promise<void> {
    const list = await this.sessions();
    const s = list.find((x) => x.tabId === tabId);
    if (!s) return;
    if (this.busy && this.busy.origin === s.origin) this.cancelBusy();
    await this.save(list.filter((x) => x.tabId !== tabId));
    await this.banner(tabId, s.origin, false);
    void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => undefined);
  }

  /** The person changes what the AI app may do on this tab's site. It applies to every tab Instant is on for on that
   * site, is remembered for the site (the default is not stored), and takes effect from the AI app's next call. */
  async setMode(tabId: number, mode: InstantMode): Promise<{ ok: true } | { ok: false; error: string }> {
    const list = await this.sessions();
    const s = list.find((x) => x.tabId === tabId);
    if (!s) return { ok: false, error: "Instant is not on for that tab any more." };
    await this.save(list.map((x) => (x.origin === s.origin ? { ...x, mode } : x)));
    await rememberLevel(s.origin, mode);
    for (const x of list) if (x.origin === s.origin) await this.banner(x.tabId, x.origin, true, mode === "read");
    return { ok: true };
  }

  async stopAll(): Promise<void> {
    for (const s of await this.sessions()) await this.stop(s.tabId);
  }

  private async banner(tabId: number, origin: string, show: boolean, readOnly = false) {
    try {
      if (show) await ensureContent(tabId, [origin], null, 5000);
      await send(tabId, { kind: "instant.banner", show, origin, readOnly }, 2000);
    } catch {
      /* the page is gone or changing; the next page load shows it again */
    }
  }

  /** Keep sessions honest as tabs change: a tab that leaves its site (or that Chrome no longer lets AnyMCP see) ends. */
  async onTabUpdated(tabId: number, info: { status?: string; url?: string }, tab: chrome.tabs.Tab): Promise<void> {
    const s = await this.sessionFor(tabId);
    if (!s) return;
    const raw = tab.url || info.url;
    let origin: string | null = null;
    try {
      origin = raw ? new URL(raw).origin : null;
    } catch {
      origin = null;
    }
    if (!origin) {
      if (info.status === "complete") await this.stop(tabId); // the address is hidden again: the tab left the site
      return;
    }
    if (origin !== s.origin) return this.stop(tabId);
    if (tab.title && tab.title !== s.title) await this.save((await this.sessions()).map((x) => (x.tabId === tabId ? { ...x, title: tab.title!.slice(0, 120) } : x)));
    if (info.status === "complete") await this.banner(tabId, s.origin, true, modeOf(s) === "read");
  }

  async onTabRemoved(tabId: number): Promise<void> {
    const list = await this.sessions();
    if (list.some((s) => s.tabId === tabId)) await this.save(list.filter((s) => s.tabId !== tabId));
  }

  cancelBusy(): boolean {
    if (!this.busy) return false;
    this.busy.cancelled = true;
    this.d.approvals.cancel(this.busy.executionId);
    return true;
  }

  cancel(executionId: string): void {
    if (this.busy?.executionId === executionId) this.cancelBusy();
  }

  /** Sessions whose tab still exists and still shows their site. Others are dropped. */
  private async live(): Promise<InstantSession[]> {
    const out: InstantSession[] = [];
    let changed = false;
    for (const s of await this.sessions()) {
      const t = await chrome.tabs.get(s.tabId).catch(() => null);
      let origin: string | null = null;
      try {
        origin = t?.url ? new URL(t.url).origin : null;
      } catch {
        origin = null;
      }
      if (t && origin === s.origin) out.push(s);
      else changed = true;
    }
    if (changed) await this.save(out);
    return out;
  }

  // ---------------------------------------------------------------- one call
  async handle(req: InstantRequest): Promise<ResultEnvelope> {
    const startedAt = new Date().toISOString();
    const spec = instantToolSpec(req.toolId);
    const tool = { id: req.toolId, version: INSTANT_TOOL_VERSION };
    const finish = async (env: ResultEnvelope, origin: string | null, acted: boolean, approval: string | null): Promise<ResultEnvelope> => {
      await this.record(req, spec, env, origin, acted, approval);
      return env;
    };
    if (!spec || req.definitionHash !== INSTANT_DEFINITION_HASH || req.version !== INSTANT_TOOL_VERSION) {
      return finish(makeEnvelope({ executionId: req.executionId, tool, status: "denied", reasonCode: "tool_not_found", message: "That Instant tool does not exist in this version of AnyMCP.", startedAt }), null, false, null);
    }
    // the bridge checks the arguments too; this second check keeps a malformed request away from the page
    const argIssues = validateAgainstSchema(spec.input, req.args);
    if (argIssues.length) {
      return finish(makeEnvelope({ executionId: req.executionId, tool, status: "invalid_input", reasonCode: "schema_violation", message: `The arguments were rejected: ${formatIssues(argIssues)}.`, startedAt }), null, false, null);
    }
    if (this.busy || this.d.otherRunActive()) {
      return finish(makeEnvelope({ executionId: req.executionId, tool, status: "precondition_failed", reasonCode: "bridge_busy", message: "AnyMCP is busy with another action. Wait for it to finish, then retry.", startedAt }), null, false, null);
    }
    const busy: Busy = { executionId: req.executionId, cancelled: false, tool: spec.name, origin: null };
    this.busy = busy;
    this.d.setBadge("running");
    this.d.onChange();
    this.d.sendEvent(req.executionId, "received");
    let origin: string | null = null;
    let acted = false;
    let approval: string | null = null;
    try {
      const sessions = await this.live();
      if (spec.name === "site_list") {
        const sites = [];
        const modes: string[] = [];
        for (const s of sessions) {
          modes.push(`${s.origin} (${MODE_LABEL[modeOf(s)]})`);
          const t = await chrome.tabs.get(s.tabId).catch(() => null);
          sites.push({ site: s.origin, title: (t?.title ?? s.title).slice(0, 200), url: t?.url ? new URL(t.url).origin + new URL(t.url).pathname : s.origin });
        }
        const env = makeEnvelope({
          executionId: req.executionId,
          tool,
          status: sites.length ? "success" : "empty",
          reasonCode: sites.length ? "ok" : "no_results",
          message: sites.length ? `Instant is on for ${sites.length} website(s): ${modes.join(", ")}.` : `Instant is not on for any website yet. ${HOW_TO_TURN_ON}`,
          output: { sites, how_to_add: HOW_TO_TURN_ON },
          untrustedContent: sites.length > 0,
          startedAt,
        });
        return await finish(env, null, false, null);
      }

      const session = this.pick(sessions, req.args.site);
      origin = session.origin;
      busy.origin = origin;
      this.d.sendEvent(req.executionId, "permission_checked");
      const { page, did, approvedBy } = await this.run(spec, session, req, busy, () => (acted = true));
      approval = approvedBy;
      await this.note(session.tabId, did);
      const env = makeEnvelope({
        executionId: req.executionId,
        tool,
        status: "success",
        reasonCode: "ok",
        message: did,
        actionMayHaveOccurred: acted,
        source: { origin: session.origin, path: new URL(page.url).pathname, capturedAt: new Date().toISOString() },
        output: page,
        untrustedContent: true,
        startedAt,
      });
      return await finish(env, origin, acted, approval);
    } catch (e) {
      const stop =
        e instanceof Stop
          ? e
          : e instanceof TabError
            ? new Stop(
                acted ? "unknown_outcome" : "precondition_failed",
                e.kind === "closed" ? "tab_closed" : e.kind === "denied" ? "origin_not_allowed" : e.kind === "timeout" ? "timeout" : "navigation_interrupted",
                acted ? `${e.message} The action had already been done in the page; check what the page shows with site_read.` : e.message,
                acted ? "unknown" : false,
              )
            : new Stop(acted ? "unknown_outcome" : "failed", "internal_error", `AnyMCP hit an internal error: ${String((e as Error)?.message ?? e).slice(0, 200)}`, acted ? "unknown" : false);
      const env = makeEnvelope({ executionId: req.executionId, tool, status: stop.status, reasonCode: stop.reason, message: stop.message, actionMayHaveOccurred: stop.acted, startedAt });
      return await finish(env, origin, acted, approval);
    } finally {
      this.busy = null;
      this.d.setBadge("idle");
      this.d.onChange();
    }
  }

  private pick(sessions: InstantSession[], site: unknown): InstantSession {
    if (!sessions.length) throw new Stop("denied", "origin_not_allowed", `Instant is not on for any website. ${HOW_TO_TURN_ON}`);
    if (typeof site === "string" && site.trim()) {
      const hit = matchSite(sessions, site);
      if (!hit) throw new Stop("denied", "origin_not_allowed", `Instant is not on for ${site.slice(0, 100)}. It is on for: ${sessions.map((s) => s.origin).join(", ")}. ${HOW_TO_TURN_ON}`);
      return hit;
    }
    if (sessions.length > 1) throw new Stop("invalid_input", "schema_violation", `Instant is on for several websites (${sessions.map((s) => s.origin).join(", ")}). Say which one with the site argument.`);
    return sessions[0]!;
  }

  private checkCancelled(busy: Busy, acted: boolean) {
    if (busy.cancelled) {
      throw acted
        ? new Stop("unknown_outcome", "user_stopped", "Stopped after the action was done in the page.", "unknown")
        : new Stop("cancelled_before_action", "user_stopped", "Stopped before anything was done.");
    }
  }

  private async read(session: InstantSession, opts: { find?: string; part?: number; did: string; settleMs?: number }): Promise<PageSnapshot> {
    await ensureContent(session.tabId, [session.origin], null, 10_000);
    return send<PageSnapshot>(session.tabId, { kind: "instant.read", origin: session.origin, ...opts }, 20_000);
  }

  /** After an action: if it started loading a new page, wait for that page; then let the page settle and read it. */
  private async afterAction(session: InstantSession, before: { url: string; status: string | undefined }, did: string): Promise<PageSnapshot> {
    const navigated = await navigationStarted(session.tabId, before, 600);
    if (navigated) {
      await waitComplete(session.tabId, 30_000);
      const t = await chrome.tabs.get(session.tabId).catch(() => null);
      let origin: string | null = null;
      try {
        origin = t?.url ? new URL(t.url).origin : null;
      } catch {
        origin = null;
      }
      if (origin !== session.origin) {
        await this.stop(session.tabId);
        throw new LeftSite();
      }
    }
    return this.read(session, { did, settleMs: navigated ? 1500 : 2500 });
  }

  private async run(
    spec: InstantToolSpec,
    session: InstantSession,
    req: InstantRequest,
    busy: Busy,
    markActed: () => void,
  ): Promise<{ page: PageSnapshot; did: string; approvedBy: string | null }> {
    const a = req.args;
    const tabId = session.tabId;
    const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : undefined);
    switch (spec.name) {
      case "site_read": {
        const page = await this.read(session, { find: str("find"), part: typeof a.part === "number" ? a.part : undefined, did: "Read the page.", settleMs: 800 });
        return { page, did: "Read the page.", approvedBy: null };
      }
      case "site_scroll": {
        await ensureContent(tabId, [session.origin], null, 10_000);
        const r = await send<{ did: string }>(tabId, { kind: "instant.scroll", direction: str("direction") as "down" }, 10_000);
        return { page: await this.read(session, { did: r.did }), did: r.did, approvedBy: null };
      }
      case "site_wait_for": {
        const text = str("text") ?? "";
        const seconds = typeof a.timeout_seconds === "number" ? a.timeout_seconds : 10;
        await ensureContent(tabId, [session.origin], null, 10_000);
        const r = await send<{ found: boolean }>(tabId, { kind: "instant.wait", text, timeoutMs: seconds * 1000 }, seconds * 1000 + 5000);
        this.checkCancelled(busy, false);
        if (!r.found) throw new Stop("precondition_failed", "timeout", `“${text.slice(0, 80)}” did not appear within ${seconds} s. Read the page with site_read to see what it shows.`);
        const did = `“${text.slice(0, 80)}” appeared on the page.`;
        return { page: await this.read(session, { did, settleMs: 500 }), did, approvedBy: null };
      }
      case "site_go_to": {
        const current = (await chrome.tabs.get(tabId)).url ?? session.origin;
        let target: URL;
        try {
          target = new URL(str("url") ?? "", current);
        } catch {
          throw new Stop("invalid_input", "schema_violation", "That is not a valid address.");
        }
        if (target.origin !== session.origin) {
          throw new Stop("denied", "wrong_origin", `${target.origin} is a different website. Instant is on for ${session.origin} only; the user can turn it on for that site too.`);
        }
        const mode = modeOf(session);
        if (mode === "read") throw readOnlyStop(session.origin);
        let approvedBy: string | null = null;
        if (mode === "ask_all") {
          approvedBy = ASK_ALL_REASON;
          await this.approve(req, session, {
            actionText: `Open ${target.pathname}${target.search}`,
            fingerprint: `go_to ${target.href}`,
            reason: ASK_ALL_REASON,
            args: { url: target.href },
            // withdrawn if the tab leaves the site while waiting
            stillValid: async () => {
              const t = await chrome.tabs.get(tabId).catch(() => null);
              try {
                return !!t?.url && new URL(t.url).origin === session.origin;
              } catch {
                return false;
              }
            },
          });
          this.checkCancelled(busy, false);
        }
        markActed();
        this.d.sendEvent(req.executionId, "commit_started");
        await chrome.tabs.update(tabId, { url: target.href });
        await sleep(100);
        await waitComplete(tabId, 30_000);
        const did = `Opened ${target.pathname}${target.search ? "?…" : ""}.`;
        return { page: await this.read(session, { did, settleMs: 1500 }), did, approvedBy };
      }
      case "site_click":
      case "site_type":
      case "site_select":
      case "site_press_key": {
        const action: InstantAction =
          spec.name === "site_click"
            ? { action: "click", ref: str("ref")! }
            : spec.name === "site_type"
              ? { action: "type", ref: str("ref")!, text: str("text") ?? "", pressEnter: a.press_enter === true }
              : spec.name === "site_select"
                ? { action: "select", ref: str("ref")!, value: str("value") ?? "" }
                : { action: "press", key: str("key") as InstantKey, ...(str("ref") ? { ref: str("ref")! } : {}) };
        const mode = modeOf(session);
        if (mode === "read") throw readOnlyStop(session.origin);
        await ensureContent(tabId, [session.origin], null, 10_000);
        const checked = await send<CheckResult>(tabId, { kind: "instant.check", origin: session.origin, action }, 10_000);
        if (!checked.ok) throw new Stop(checked.code === "wrong_origin" ? "denied" : "precondition_failed", checked.code as ReasonCode, checked.detail);

        let expected: string | null = null;
        let approvedBy: string | null = null;
        const reason = checked.risk ?? (mode === "ask_all" ? ASK_ALL_REASON : null);
        if (reason) {
          expected = checked.fingerprint;
          approvedBy = reason;
          const args: Record<string, unknown> = {};
          if (action.action === "type") args.text = action.text;
          if (action.action === "select") args.value = action.value;
          await this.approve(req, session, {
            actionText: checked.actionText,
            fingerprint: checked.fingerprint,
            reason,
            args,
            // withdrawn if the element changes while waiting
            stillValid: async () => {
              try {
                const again = await send<CheckResult>(session.tabId, { kind: "instant.check", origin: session.origin, action }, 3000);
                return again.ok && again.fingerprint === checked.fingerprint;
              } catch {
                return false;
              }
            },
          });
          this.checkCancelled(busy, false);
        }
        const before = await chrome.tabs.get(tabId).then((t) => ({ url: t.url ?? "", status: t.status }));
        this.d.sendEvent(req.executionId, "commit_started");
        markActed();
        let result: ActResult;
        try {
          result = await send<ActResult>(tabId, { kind: "instant.act", origin: session.origin, action, expected }, 15_000);
        } catch (e) {
          // the page unloaded while answering: the click most likely started a navigation
          if (e instanceof TabError && e.kind === "gone") result = { ok: true, did: `${checked.actionText}.` };
          else throw e;
        }
        if (!result.ok) {
          const mayHave = result.acted ? "unknown" : false;
          throw new Stop(
            result.acted ? "unknown_outcome" : result.code === "approval_binding_changed" ? "approval_invalidated" : "precondition_failed",
            result.code as ReasonCode,
            result.detail,
            mayHave,
          );
        }
        this.d.sendEvent(req.executionId, "step_executed");
        try {
          const page = await this.afterAction(session, before, result.did);
          return { page, did: result.did, approvedBy };
        } catch (e) {
          if (e instanceof LeftSite) {
            throw new Stop("unknown_outcome", "wrong_origin", `${result.did} The tab then moved to another website, so Instant ended for this tab (AnyMCP cannot see the new site).`, true);
          }
          throw e;
        }
      }
      default:
        throw new Stop("denied", "tool_not_found", "Unknown Instant tool.");
    }
  }

  /** One approval, bound to this execution, this target and these arguments; withdrawn when stillValid says so. */
  private async approve(
    req: InstantRequest,
    session: InstantSession,
    what: { actionText: string; fingerprint: string; reason: string; args: Record<string, unknown>; stillValid: () => Promise<boolean> },
  ): Promise<void> {
    const args = what.args;
    const bindingHash = await computeBindingHash({
      executionId: req.executionId,
      toolId: req.toolId,
      toolVersion: INSTANT_TOOL_VERSION,
      definitionHash: INSTANT_DEFINITION_HASH,
      origin: session.origin,
      targetFingerprint: what.fingerprint,
      args,
      state: {},
    });
    const t = await chrome.tabs.get(session.tabId).catch(() => null);
    const now = Date.now();
    const request: ApprovalRequest = {
      executionId: req.executionId,
      toolId: req.toolId,
      toolTitle: "Instant",
      toolVersion: INSTANT_TOOL_VERSION,
      origin: session.origin,
      actionText: `${what.actionText}.`,
      args,
      state: t?.url ? [{ id: "page", label: "Page", value: new URL(t.url).pathname }] : [],
      bindingHash,
      requestedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + INSTANT_APPROVAL_TTL_SECONDS * 1000).toISOString(),
      instant: { reason: what.reason },
    };
    this.d.sendEvent(req.executionId, "approval_requested");
    this.d.setBadge("approval");
    const decision = await this.d.approvals.request(request, what.stillValid);
    this.d.setBadge("running");
    if (decision === "approved") {
      this.d.sendEvent(req.executionId, "approval_granted");
      return;
    }
    const map: Record<string, [OutcomeStatus, ReasonCode, string]> = {
      rejected: ["rejected", "approval_rejected", "The user declined this action. Nothing was done."],
      expired: ["approval_expired", "approval_timeout", "Nobody approved this action in time. Nothing was done."],
      invalidated: ["approval_invalidated", "approval_binding_changed", "The page changed while waiting for approval. Nothing was done."],
      cancelled: ["cancelled_before_action", "user_stopped", "The action was stopped before anything was done."],
    };
    const [status, reason, message] = map[decision] ?? map.cancelled!;
    throw new Stop(status, reason, message);
  }

  private async note(tabId: number, text: string) {
    const list = await this.sessions();
    if (!list.some((s) => s.tabId === tabId)) return;
    await this.save(list.map((s) => (s.tabId === tabId ? { ...s, lastAction: { at: new Date().toISOString(), text: text.slice(0, 200) } } : s)));
  }

  /**
   * Run history. Like recorded tools, nothing the page showed is stored unless the person opted in ("keep results"):
   * the stored message is generic, and the page and its path are dropped.
   */
  private async record(req: InstantRequest, spec: InstantToolSpec | undefined, env: ResultEnvelope, origin: string | null, acted: boolean, approval: string | null) {
    const settings = await getSettings();
    const title = spec?.title ?? req.toolId;
    const generic = `${title.replace(/^AnyMCP Instant: /, "Instant: ")}${origin ? ` on ${origin}` : ""}: ${env.status.replace(/_/g, " ")}.`;
    const stored = redactEnvelopeForStorage(env, settings.keepResults);
    const at = new Date().toISOString();
    const record: RunRecord = {
      executionId: req.executionId,
      toolId: req.toolId,
      toolVersion: INSTANT_TOOL_VERSION,
      toolTitle: title,
      trigger: "mcp",
      state: env.status,
      reasonCode: env.reasonCode,
      commitStarted: acted,
      startedAt: env.timing.startedAt,
      finishedAt: env.timing.finishedAt,
      events: [
        { at: env.timing.startedAt, phase: "received", userText: `Your AI app called ${req.toolId}${origin ? ` on ${origin}` : ""}.` },
        ...(approval ? [{ at, phase: "approval_requested" as const, userText: "This action asked for your approval first." }] : []),
        { at, phase: "result_returned", ok: env.status === "success" || env.status === "empty", userText: settings.keepResults ? env.message : generic },
      ],
      envelope: settings.keepResults ? stored : { ...stored, message: generic },
    };
    await upsertRun(record);
  }
}


