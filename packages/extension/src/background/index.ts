// AnyMCP Extension service worker. Wires: bridge client <-> orchestrator <-> side panel <-> recording.
//
// MV3 rules honoured here:
//  - every listener is registered synchronously at top level (the worker can be torn down at any time)
//  - no state is trusted to survive: run progress is journaled; in-flight runs found after a restart are
//    finalised honestly (see Orchestrator.recoverInterrupted); the bridge socket is re-established
//  - nothing consequential is retried automatically

import "../shared/zod-init";
import { ANYMCP_VERSION, isInstantToolName, newExecutionId, toolDefinitionHash, type ResultEnvelope, type RunRecord } from "anymcp-protocol";
import type { FromContent } from "../shared/messages";
import { REQUEST_TAG, type PanelRequest, type PanelResponse, type TabCandidate } from "../shared/panel-api";
import { isTrustedPanelSender } from "../shared/sender";
import { INSTANT_MODES, type HereView, type PanelState, type TestOutcomeView } from "../shared/types";
import { ApprovalCenter } from "./approvals";
import { BridgeClient, DEFAULT_BRIDGE_URL } from "./bridge-client";
import { InstantManager, closedToExtensions } from "./instant";
import { Orchestrator } from "./orchestrator";
import { RecordingManager } from "./recording";
import * as store from "./storage";
import { getOwnedTabs, showTab } from "./tabs";

declare const __ANYMCP_TEST__: boolean;
const IS_TEST = typeof __ANYMCP_TEST__ !== "undefined" && __ANYMCP_TEST__;

/**
 * Test-only hooks. In the production build `__ANYMCP_TEST__` is the constant `false`, so this whole expression folds to
 * `null` and the hook code and its strings are REMOVED from the shipped bundle (verified by a build test), not merely
 * disabled at runtime.
 */
const TEST_HOOKS =
  typeof __ANYMCP_TEST__ !== "undefined" && __ANYMCP_TEST__
    ? {
        prefix: "__test.",
        startedAt: Date.now(), // lets a test prove the worker really was restarted
        async handle(req: PanelRequest): Promise<PanelResponse> {
          if (req.type === "__test.setup") {
            for (const o of req.origins) await store.addGrant(o);
            for (const def of req.definitions) {
              const hash = await toolDefinitionHash(def);
              if (!(await store.getToolVersion(def.id, def.version))) await store.saveDraft(def, "sample");
              await store.markTested(def.id, def.version, hash);
              await store.setStatus(def.id, def.version, "enabled");
            }
            await syncIfConnected();
            return { ok: true };
          }
          if (req.type === "__test.state") return { ok: true, data: await buildState() };
          if (req.type === "__test.swStartedAt") return { ok: true, data: TEST_HOOKS_STARTED() };
          return { ok: false, error: "Unknown request." };
        },
      }
    : null;
const TEST_HOOKS_STARTED = () => (TEST_HOOKS ? TEST_HOOKS.startedAt : 0);

// ---------------------------------------------------------------- panel state broadcast
const panelPorts = new Set<chrome.runtime.Port>();
let broadcastTimer: ReturnType<typeof setTimeout> | null = null;
let lastTest: TestOutcomeView | null = null;
/** Why the last right-click "give my AI app this page" did not work (shown once in the panel). */
let instantNotice: string | null = null;

/** The active tab, as far as Chrome reveals it (only sites AnyMCP may access have a visible address). */
async function hereView(grants: Record<string, unknown>): Promise<HereView> {
  // The address is visible when the person allowed the site, or when they clicked AnyMCP's toolbar icon or menu item
  // on this tab (Chrome's activeTab grant, kept while the tab stays on that site).
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab) return { kind: "other" };
    const url = tab.url || tab.pendingUrl;
    if (!url) return { kind: "hidden" };
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return { kind: "other" };
    const owned = Object.values(await getOwnedTabs()).includes(tab.id ?? -1);
    const instantOn = tab.id !== undefined && !!(await instant.sessionFor(tab.id));
    return { kind: "site", tabId: tab.id ?? -1, origin: u.origin, allowed: !!grants[u.origin], anymcpTab: owned, instant: instantOn, closed: closedToExtensions(u) };
  } catch {
    return { kind: "other" };
  }
}

async function buildState(): Promise<PanelState> {
  const [tools, grants, runs, settings, recording] = await Promise.all([store.listToolRows(), store.getGrants(), store.getRuns(), store.getSettings(), recordingMgr.view()]);
  const here = await hereView(grants);
  return {
    version: ANYMCP_VERSION,
    isTestBuild: IS_TEST,
    conn: bridge.view(),
    tools,
    grants: Object.entries(grants).map(([origin, g]) => ({ origin, grantedAt: g.grantedAt })),
    runs: runs.slice(-50).reverse(),
    active: orchestrator.view(),
    approval: approvals.current(),
    settings,
    recording,
    lastTest,
    here,
    instant: {
      sessions: await instant.views(),
      busy: instant.busy ? { tool: instant.busy.tool, origin: instant.busy.origin } : null,
      bridgeSupports: bridge.connected ? bridgeHasInstant() : null,
      notice: instantNotice,
      remembered: await store.listLevels(),
    },
  };
}

/** Bridges before 0.2.0 do not list the Instant tools. */
function bridgeHasInstant(): boolean {
  const v = bridge.view().bridgeVersion;
  if (!v) return false;
  const [maj = 0, min = 0] = v.split(".").map((n) => Number.parseInt(n, 10));
  return maj > 0 || min >= 2;
}

function broadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(async () => {
    broadcastTimer = null;
    if (panelPorts.size === 0) return;
    const state = await buildState();
    for (const p of panelPorts) {
      try {
        p.postMessage({ type: "state", state });
      } catch {
        panelPorts.delete(p);
      }
    }
  }, 40);
}

function setBadge(kind: "idle" | "running" | "approval") {
  const text = kind === "idle" ? "" : kind === "running" ? "RUN" : "OK?";
  void chrome.action.setBadgeText({ text });
  void chrome.action.setBadgeBackgroundColor({ color: kind === "approval" ? "#b54708" : "#0b57d0" });
  void chrome.action.setTitle({ title: kind === "idle" ? "AnyMCP" : kind === "running" ? "AnyMCP is running a tool" : "AnyMCP needs your approval" });
}

// ---------------------------------------------------------------- core objects
const approvals = new ApprovalCenter(broadcast);
const recordingMgr = new RecordingManager(broadcast);

const bridge: BridgeClient = new BridgeClient({
  onRunRequest: (m) => {
    if (isInstantToolName(m.toolId)) {
      void instant.handle(m).then((env) => bridge.sendResult(env));
      return;
    }
    void orchestrator.start({ executionId: m.executionId, toolId: m.toolId, version: m.version, definitionHash: m.definitionHash, args: m.args, trigger: "mcp" });
  },
  onRunCancel: (m) => {
    instant.cancel(m.executionId);
    if (orchestrator.active?.req.executionId === m.executionId) orchestrator.stop(m.reason === "bridge_shutdown" ? "bridge_shutdown" : "client_cancelled");
  },
  onReady: () => {
    void (async () => {
      await recoverInterrupted();
      await bridge.syncTools();
      await bridge.resendPending();
    })();
  },
  onDown: () => {
    // An approval prompt that can no longer be answered over the bridge is withdrawn: never leave a stale prompt armed.
    const a = orchestrator.active;
    if (a && a.req.trigger === "mcp" && a.record.state === "awaiting_approval") orchestrator.stop("bridge_shutdown");
    if (approvals.current()?.instant) instant.cancelBusy();
  },
  onChange: broadcast,
});

const orchestrator: Orchestrator = new Orchestrator({
  approvals,
  sendEvent: (id, phase, detail) => bridge.sendEvent(id, phase, detail),
  sendResult: (env: ResultEnvelope, recovered?: boolean) => void bridge.sendResult(env, recovered),
  requestResync: () => void bridge.syncTools(),
  onChange: broadcast,
  setBadge,
});

const instant: InstantManager = new InstantManager({
  approvals,
  sendEvent: (id, phase, detail) => bridge.sendEvent(id, phase, detail),
  onChange: broadcast,
  setBadge,
  otherRunActive: () => !!orchestrator.active,
});

async function recoverInterrupted() {
  if (orchestrator.active) return;
  const runs: RunRecord[] = await store.getRuns();
  const envs = await orchestrator.recoverInterrupted(runs);
  for (const env of envs) await bridge.sendResult(env, true);
  if (envs.length) broadcast();
}

async function startup() {
  // The toolbar icon is handled in action.onClicked (below) instead of Chrome opening the panel by itself: only a real
  // click event gives AnyMCP Chrome's activeTab grant on the tab the person is looking at (Instant mode).
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      { id: INSTANT_MENU, title: "AnyMCP: give my AI app this page (Instant MCP)", contexts: ["page", "frame", "selection", "link", "editable", "image"] },
      () => void chrome.runtime.lastError,
    );
  });
  await chrome.alarms.create("anymcp-keepalive", { periodInMinutes: 0.5 });
  await recoverInterrupted();
  await bridge.init();
}

// ---------------------------------------------------------------- listeners (top level, synchronous)
const INSTANT_MENU = "anymcp-instant";

// Toolbar icon: open the panel (this must happen inside the click), which then shows what AnyMCP can do on this tab.
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  broadcast();
});

// Right-click on any page, "AnyMCP: give my AI app this page": Instant on for this tab, right away.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== INSTANT_MENU || !tab || tab.id === undefined) return;
  if (tab.windowId !== undefined) void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  void instant.start(tab.id).then((r) => {
    instantNotice = r.ok ? null : r.error;
    broadcast();
  });
});
chrome.runtime.onInstalled.addListener(() => void startup());
chrome.runtime.onStartup.addListener(() => void startup());
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "anymcp-keepalive") void bridge.init();
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "anymcp-panel" || port.sender?.id !== chrome.runtime.id) return;
  panelPorts.add(port);
  port.onDisconnect.addListener(() => panelPorts.delete(port));
  void buildState().then((state) => port.postMessage({ type: "state", state }));
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  void recordingMgr.onTabUpdated(tabId, info.status, tab.url);
  void instant.onTabUpdated(tabId, info, tab);
  if (tab.active && (info.url || info.status === "complete")) broadcast(); // "This site" follows the active tab
});
chrome.tabs.onActivated.addListener(() => broadcast());
chrome.windows.onFocusChanged.addListener(() => broadcast());
chrome.tabs.onRemoved.addListener((tabId) => {
  void recordingMgr.onTabRemoved(tabId);
  void instant.onTabRemoved(tabId);
});

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse: (r: PanelResponse) => void) => {
  const m = msg as { [REQUEST_TAG]?: true; req?: PanelRequest } & Partial<FromContent>;
  // ---- from an extension page (side panel): must carry our tag AND come from our own extension origin ----
  if (m && m[REQUEST_TAG] && m.req) {
    if (!isTrustedPanelSender(sender, chrome.runtime.id)) {
      sendResponse({ ok: false, error: "Not allowed." });
      return false;
    }
    void handlePanel(m.req).then(sendResponse, (e: unknown) => sendResponse({ ok: false, error: String((e as Error)?.message ?? e) }));
    return true;
  }
  // ---- from one of our content scripts ----
  if (sender.id === chrome.runtime.id && sender.tab && m && "kind" in m) {
    const c = m as FromContent;
    if (c.kind === "instant.stop") void instant.stop(sender.tab.id!);
    else if (c.kind === "content.stop") {
      if (orchestrator.active?.req.executionId === c.runId) orchestrator.stop("user_stopped");
    } else if (c.kind === "record.event") void recordingMgr.onEvent(c.event as never, sender.tab.id);
    else if (c.kind === "record.pick.done") void recordingMgr.onPick(c.pick as never, sender.tab.id);
    else if (c.kind === "record.stop-requested") void recordingMgr.stop();
  }
  return false;
});

// ---------------------------------------------------------------- panel API
const ok = <T>(data?: T): PanelResponse<T> => ({ ok: true, data });
const fail = (error: string): PanelResponse<never> => ({ ok: false, error });

async function syncIfConnected() {
  if (bridge.connected) await bridge.syncTools();
  broadcast();
}

async function handlePanel(req: PanelRequest): Promise<PanelResponse> {
  if (TEST_HOOKS && req.type.startsWith(TEST_HOOKS.prefix)) return TEST_HOOKS.handle(req);
  switch (req.type) {
    case "state":
      return ok(await buildState());

    // ---- connection ----
    case "pair": {
      const r = await bridge.pair(req.url || DEFAULT_BRIDGE_URL, req.code);
      return r.ok ? ok() : fail(r.error);
    }
    case "reconnect":
      await bridge.connect();
      return ok();
    case "forget":
      await bridge.forget();
      return ok();
    case "credentials":
      return ok(await bridge.requestCredentials());
    case "client.disconnect":
      return ok(await bridge.disconnectClient());

    // ---- complete revocation: tools off, site access removed, bridge unpaired, token rotated ----
    case "revoke.all": {
      orchestrator.stop("user_stopped");
      await instant.stopAll();
      await store.disableAllTools();
      const grants = await store.getGrants();
      for (const origin of Object.keys(grants)) await chrome.permissions.remove({ origins: [`${origin}/*`] }).catch(() => false);
      await store.clearGrants();
      await bridge.revokeAll();
      broadcast();
      return ok();
    }

    // ---- origins ----
    case "origin.granted": {
      // The panel called chrome.permissions.request inside a click. Verify Chrome really granted it.
      if (!(await chrome.permissions.contains({ origins: [`${req.origin}/*`] }))) return fail("Chrome did not grant access to that site.");
      await store.addGrant(req.origin);
      broadcast();
      return ok();
    }
    case "origin.revoke": {
      await chrome.permissions.remove({ origins: [`${req.origin}/*`] }).catch(() => false);
      await store.removeGrant(req.origin);
      for (const s of await instant.sessions()) if (s.origin === req.origin) await instant.stop(s.tabId);
      for (const row of await store.listToolRows()) if (row.origins.includes(req.origin)) await store.disableTool(row.id);
      await syncIfConnected();
      return ok();
    }

    // ---- tools ----
    case "tool.nextVersion":
      return ok(await store.nextVersion(req.id));
    case "tool.definition": {
      const v = await store.getToolVersion(req.id, req.version);
      return v ? ok(v.definition) : fail("That tool version does not exist.");
    }
    case "tool.save": {
      const hash = await store.saveDraft(req.definition, req.source);
      broadcast();
      return ok({ hash });
    }
    case "tool.test": {
      if (orchestrator.active || instant.busy) return fail("A run is already in progress.");
      const v = await store.getToolVersion(req.id, req.version);
      if (!v) return fail("That tool version does not exist.");
      const env = await orchestrator.start({ executionId: newExecutionId(), toolId: req.id, version: req.version, args: req.args, trigger: "test" });
      if (env.status === "success") await store.markTested(req.id, req.version, v.definitionHash);
      const record = (await store.getRuns()).find((r) => r.executionId === env.executionId);
      if (record) lastTest = { toolId: req.id, version: req.version, at: new Date().toISOString(), record };
      broadcast();
      return ok({ envelope: env });
    }
    case "tool.enable": {
      await store.setStatus(req.id, req.version, "enabled");
      await syncIfConnected();
      return ok();
    }
    case "tool.disable":
      await store.disableTool(req.id);
      await syncIfConnected();
      return ok();
    case "tool.delete":
      await store.deleteTool(req.id);
      await syncIfConnected();
      return ok();

    // ---- runs / approvals ----
    case "run.stop": {
      instant.cancelBusy();
      const r = orchestrator.stop("user_stopped");
      return ok(r);
    }
    case "approval.decide": {
      const r = approvals.decide(req.executionId, req.bindingHash, req.decision);
      return r.ok ? ok() : fail(r.error);
    }
    case "history.clear":
      await store.clearRuns();
      lastTest = null;
      broadcast();
      return ok();
    case "settings.update": {
      await store.saveSettings({ ...(await store.getSettings()), ...req.settings });
      broadcast();
      return ok();
    }
    case "tab.show": {
      const owned = await getOwnedTabs();
      const id = orchestrator.active?.tabId ?? Object.values(owned)[0];
      if (id !== undefined && id !== null) await showTab(id);
      return ok();
    }

    // ---- recording ----
    case "tabs.candidates": {
      const grants = await store.getGrants();
      const tabs = await chrome.tabs.query({ currentWindow: true });
      // AnyMCP's own automation tabs are not offered: the next tool run would navigate them away mid-recording
      const owned = new Set(Object.values(await getOwnedTabs()));
      const out: TabCandidate[] = [];
      for (const t of tabs) {
        if (t.id === undefined || owned.has(t.id) || !t.url || !/^https?:/.test(t.url)) continue;
        const origin = new URL(t.url).origin;
        out.push({ tabId: t.id, title: (t.title ?? t.url).slice(0, 80), url: t.url, origin, allowed: !!grants[origin] });
      }
      return ok(out);
    }
    case "tabs.hidden": {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      return ok(tabs.filter((t) => !t.url && !t.pendingUrl).length);
    }
    case "record.start": {
      if (orchestrator.active || instant.busy) return fail("Wait for the running tool to finish before recording.");
      if (Object.values(await getOwnedTabs()).includes(req.tabId)) return fail("That is a tab AnyMCP uses to run tools. Open the website in a tab of your own and record there.");
      if (await instant.sessionFor(req.tabId)) return fail("Instant MCP is on for that tab. Turn it off for that tab first, then record there.");
      const r = await recordingMgr.start(req.tabId);
      return r.ok ? ok() : fail(r.error);
    }
    case "record.stop":
      await recordingMgr.stop();
      return ok();
    case "record.discard":
      await recordingMgr.discard();
      return ok();
    case "record.pick":
      await recordingMgr.setPick(req.mode);
      return ok();
    case "record.removePick": {
      const rec = await recordingMgr.view();
      if (rec) {
        rec[req.list] = rec[req.list].filter((x: { id: string }) => x.id !== req.id) as never;
        await chrome.storage.session.set({ recording: rec });
        broadcast();
      }
      return ok();
    }
    case "record.spec":
      return ok(await recordingMgr.toSpec());

    // ---- Instant mode ----
    case "instant.start": {
      let tabId = req.tabId;
      if (tabId === undefined) {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        tabId = tab?.id;
      }
      if (tabId === undefined) return fail("There is no tab to use.");
      const r = await instant.start(tabId);
      instantNotice = null;
      broadcast();
      return r.ok ? ok({ origin: r.origin }) : fail(r.error);
    }
    case "instant.stop":
      await instant.stop(req.tabId);
      broadcast();
      return ok();
    case "instant.mode": {
      if (!INSTANT_MODES.includes(req.mode)) return fail("Unknown setting.");
      const r = await instant.setMode(req.tabId, req.mode);
      broadcast();
      return r.ok ? ok() : fail(r.error);
    }
    case "instant.forgetLevel": {
      // Stop remembering a site's level. A tab Instant is on for right now keeps its level until Instant is turned off.
      if (typeof req.origin !== "string" || !req.origin) return fail("Unknown site.");
      await store.rememberLevel(req.origin, "ask_risky");
      broadcast();
      return ok();
    }

    default:
      return fail("Unknown request.");
  }
}

// run once per worker start (also covers the very first load after install)
void startup();
