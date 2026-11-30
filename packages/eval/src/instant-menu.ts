// THE PAGE'S RIGHT-CLICK ITEM, checked in installed Google Chrome (windowed) with the PRODUCTION build. Windows only.
//
//   npx tsx packages/eval/src/instant-menu.ts [--zip=release/anymcp-extension-<v>.zip]
//
// Chrome's DevTools protocol cannot choose a context-menu item, but on Windows Chrome's real right-click menu is visible
// to UI Automation (the accessibility interface screen readers use), and its items can be invoked through it. So:
//   1. before the menu, AnyMCP cannot see or use the tab (negative control)
//   2. a right-click on the page (DevTools protocol) opens Chrome's own menu, which lists AnyMCP's item
//   3. choosing the item (UI Automation, win-menu.ps1) turns Instant on for that tab at once, with no permission prompt,
//      opens the side panel, and shows the banner (manual test I6)
//   4. the MCP client reads and clicks in that tab; results equal an independent reading of the page
//   5. a trusted click on the banner's Stop ends Instant, and the client is refused (manual test I7)
// Uses books.toscrape.com (made for scraping practice), read-only, paced. Results: eval/results/instant-menu-*.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium, type CDPSession, type Page } from "@playwright/test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { ANYMCP_VERSION, type ResultEnvelope } from "anymcp-protocol";
import { startBridge } from "../../bridge/src/bridge";
import { REQUEST_TAG, type PanelRequest, type PanelResponse } from "../../extension/src/shared/panel-api";
import type { PanelState } from "../../extension/src/shared/types";
import { htmlText } from "./html-text";
import { gitRevision, sourceTreeHash } from "./revision";

const ROOT = resolve(import.meta.dirname, "../../..");
const ZIP = resolve(ROOT, process.argv.find((a) => a.startsWith("--zip="))?.slice(6) ?? `release/anymcp-extension-${ANYMCP_VERSION}.zip`);
const MENU_ITEM = "AnyMCP: give my AI app this page (Instant MCP)"; // packages/extension/src/background/index.ts
const BOOKS = "https://books.toscrape.com";
const UA = "AnyMCP-readonly-check/0.2 (+https://github.com/dilipna/AnyMCP)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const titles = async (url: string) => {
  await sleep(1500);
  const html = await (await fetch(url, { headers: { "user-agent": UA } })).text();
  return [...html.matchAll(/<h3><a href="[^"]+" title="[^"]*">([^<]*)<\/a><\/h3>/g)].map((m) => htmlText(m[1]!));
};
const ps = (script: string, args: string[]) =>
  JSON.parse(execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", resolve(import.meta.dirname, script), ...args], { encoding: "utf8" }).trim()) as Record<string, unknown>;

interface Check {
  step: string;
  pass: boolean;
  detail: string;
}

/** Centre of the banner's Stop button, found through its closed shadow root (the DevTools protocol pierces it). */
async function stopButtonCentre(cdp: CDPSession): Promise<{ x: number; y: number } | null> {
  interface N { nodeId: number; backendNodeId: number; nodeName: string; attributes?: string[]; children?: N[]; shadowRoots?: N[] }
  const { root } = (await cdp.send("DOM.getDocument", { depth: -1, pierce: true })) as unknown as { root: N };
  let button: N | null = null;
  const walk = (n: N, inBanner: boolean) => {
    const banner = inBanner || (n.attributes ?? []).includes("data-anymcp-banner");
    if (banner && n.nodeName === "BUTTON") button ??= n;
    for (const c of [...(n.children ?? []), ...(n.shadowRoots ?? [])]) walk(c, banner);
  };
  walk(root, false);
  if (!button) return null;
  const { quads } = (await cdp.send("DOM.getContentQuads", { backendNodeId: (button as N).backendNodeId })) as { quads: number[][] };
  const q = quads[0]!;
  return { x: (q[0]! + q[2]! + q[4]! + q[6]!) / 4, y: (q[1]! + q[3]! + q[5]! + q[7]!) / 4 };
}

async function main() {
  if (process.platform !== "win32") throw new Error("instant-menu.ts uses Windows UI Automation; run it on Windows.");
  const work = mkdtempSync(join(os.tmpdir(), "anymcp-menu-"));
  const extDir = join(work, "extension");
  mkdirSync(extDir);
  execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", ZIP, "-C", extDir]);
  const home = join(work, "bridge-home");
  const bridge = await startBridge({ mcpPort: 0, extPort: 0, home });
  const ctx = await chromium.launchPersistentContext(join(work, "profile"), {
    channel: "chrome",
    headless: false, // the right-click menu exists only in a real window
    viewport: null,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--window-size=1280,800", "--window-position=40,40", "--no-first-run"],
  });
  const checks: Check[] = [];
  const check = (step: string, pass: boolean, detail: string) => {
    checks.push({ step, pass, detail });
    console.log(`${pass ? "PASS" : "FAIL"}  ${step}: ${detail}`);
  };
  let client: Client | null = null;
  try {
    const cdp = await ctx.browser()!.newBrowserCDPSession();
    const { id } = (await cdp.send("Extensions.loadUnpacked" as never, { path: extDir } as never)) as { id: string };
    // the browser process owns Chrome's menus; UI Automation looks only at that process's windows
    const { processInfo } = (await cdp.send("SystemInfo.getProcessInfo" as never)) as { processInfo: { type: string; id: number }[] };
    const browserPid = processInfo.find((p) => p.type === "browser")?.id;
    if (!browserPid) throw new Error("could not find the browser process id");

    // AnyMCP's own page for state and controls, in a window of its own so the person's window holds only their tab
    const panelOpened = ctx.waitForEvent("page");
    await cdp.send("Target.createTarget", { url: `chrome-extension://${id}/sidepanel.html`, newWindow: true } as never);
    const panel = await panelOpened;
    await panel.waitForLoadState();
    const call = async <T,>(req: PanelRequest): Promise<PanelResponse<T>> =>
      (await panel.evaluate(async ({ tag, r }) => chrome.runtime.sendMessage({ [tag]: true, req: r }), { tag: REQUEST_TAG, r: req })) as PanelResponse<T>;
    const state = async () => ((await call<PanelState>({ type: "state" })) as { data: PanelState }).data;
    const m = (await panel.evaluate(async () => (await fetch(chrome.runtime.getURL("manifest.json"))).json())) as { version: string; permissions: string[]; host_permissions?: string[] };
    check("production build loaded", m.version === ANYMCP_VERSION && (m.host_permissions ?? []).length === 0 && m.permissions.includes("contextMenus") && m.permissions.includes("activeTab"), `version ${m.version}; permissions ${m.permissions.join(", ")}; host_permissions ${JSON.stringify(m.host_permissions ?? [])}`);
    const paired = await call({ type: "pair", url: bridge.extUrl, code: bridge.pairingCode() });
    if (!paired.ok) throw new Error(`pairing: ${paired.error}`);
    client = new Client({ name: "anymcp-menu-check", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(bridge.mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${bridge.token()}` } } }));
    const run = async (name: string, args: Record<string, unknown> = {}) => {
      await sleep(1500);
      return (await client!.callTool({ name, arguments: args })).structuredContent as unknown as ResultEnvelope;
    };
    const content = (env: ResultEnvelope) => (env.output as { content?: string } | undefined)?.content ?? "";
    const panelTargets = async () => {
      const { targetInfos } = (await cdp.send("Target.getTargets")) as { targetInfos: { url: string }[] };
      return targetInfos.filter((t) => t.url === `chrome-extension://${id}/sidepanel.html`).length;
    };

    // the person's own tab, on a site AnyMCP was never allowed
    const site: Page = ctx.pages().find((p) => p !== panel) ?? (await ctx.newPage());
    await site.goto(`${BOOKS}/`, { waitUntil: "domcontentloaded" });
    await site.bringToFront();
    const pageCdp = await ctx.newCDPSession(site);

    // 1. negative control
    let st = await state();
    check("before the menu: the tab is hidden from AnyMCP", st.here.kind === "hidden", `This-site card: ${st.here.kind}`);
    const early = await call({ type: "instant.start" });
    check("before the menu: Instant cannot be turned on", !early.ok, early.ok ? "it turned on (unexpected)" : early.error);
    const panelsBefore = await panelTargets();

    // 2. Chrome's own right-click menu lists AnyMCP's item
    await site.mouse.click(420, 420, { button: "right" });
    const seen = ps("win-menu.ps1", ["-ProcessId", String(browserPid), "-Name", MENU_ITEM, "-TimeoutMs", "6000"]);
    check("right-click on the page: Chrome's menu lists AnyMCP's item", seen.found === true, `menu items: ${(seen.names as string[]).join(" · ")}`);

    // 3. choosing it: Instant on for this tab, at once (manual test I6)
    const chose = ps("win-menu.ps1", ["-ProcessId", String(browserPid), "-Name", MENU_ITEM, "-Invoke", "-TimeoutMs", "3000"]);
    check("choosing the item (UI Automation)", chose.invoked === true, `invoked via ${chose.via ?? "nothing"}; patterns ${(chose.patterns as string[]).join(", ")}`);
    let on = false;
    for (let i = 0; i < 20 && !on; i++) {
      await sleep(250);
      st = await state();
      on = st.instant.sessions.some((s) => s.origin === BOOKS);
    }
    check("Instant is on for that tab straight away (no Turn on press, no permission prompt)", on, `${st.instant.sessions.length} session(s): ${st.instant.sessions.map((s) => s.origin).join(", ") || "none"}`);
    const panelsAfter = await panelTargets();
    check("the side panel opened in that window", panelsAfter > panelsBefore, `AnyMCP panel pages: ${panelsBefore} before, ${panelsAfter} after`);
    await site.locator("[data-anymcp-banner]").waitFor({ state: "attached", timeout: 5000 }).catch(() => undefined);
    const banner = await site.locator("[data-anymcp-banner]").count();
    check("the banner with Stop is on the page", banner === 1, `${banner} banner element(s)`);
    check("no permanent site permission was granted", (await state()).grants.length === 0, `allowed sites: ${(await state()).grants.length}`);

    // 4. the AI client uses that tab
    const read = await run("site_read");
    const homeTruth = await titles(`${BOOKS}/`);
    const missHome = homeTruth.filter((t) => !content(read).includes(t));
    check("site_read in that tab equals the page", read.status === "success" && homeTruth.length > 0 && missHome.length === 0, `${read.status}; ${homeTruth.length - missHome.length}/${homeTruth.length} titles`);
    const poetry = /\[(e\d+) link "Poetry"/.exec(content(read))?.[1];
    const clicked = poetry ? await run("site_click", { ref: poetry }) : null;
    const poetryTruth = await titles(`${BOOKS}/catalogue/category/books/poetry_23/index.html`);
    const missPoetry = clicked ? poetryTruth.filter((t) => !content(clicked).includes(t)) : poetryTruth;
    check("site_click moves the person's tab and reads the new page", !!clicked && clicked.status === "success" && poetryTruth.length > 0 && missPoetry.length === 0 && site.url().includes("poetry_23"), clicked ? `${clicked.status}; tab at ${new URL(site.url()).pathname}; ${poetryTruth.length - missPoetry.length}/${poetryTruth.length} titles` : "no Poetry link");

    // 5. Stop on the banner, a trusted click (manual test I7)
    await site.locator("[data-anymcp-banner]").waitFor({ state: "attached", timeout: 5000 }).catch(() => undefined);
    const stop = await stopButtonCentre(pageCdp);
    if (stop) await site.mouse.click(stop.x, stop.y);
    let off = false;
    for (let i = 0; i < 20 && !off; i++) {
      await sleep(250);
      off = (await state()).instant.sessions.length === 0;
    }
    check("Stop on the banner ends Instant", !!stop && off, stop ? `${(await state()).instant.sessions.length} session(s) after Stop` : "Stop button not found");
    check("the banner is gone", (await site.locator("[data-anymcp-banner]").count()) === 0, `${await site.locator("[data-anymcp-banner]").count()} banner element(s)`);
    const after = await run("site_read");
    check("after Stop: the AI client is refused", after.status === "denied", `${after.status} (${after.reasonCode})`);
  } catch (e) {
    check("script", false, String((e as Error).message ?? e));
  } finally {
    const browser = ctx.browser()?.version() ?? "unknown";
    await client?.close().catch(() => undefined);
    await ctx.close().catch(() => undefined);
    await bridge.close().catch(() => undefined);
    rmSync(work, { recursive: true, force: true });
    const passed = checks.filter((c) => c.pass).length;
    const env = {
      anymcpVersion: ANYMCP_VERSION,
      artifact: ZIP.replace(ROOT, "").replace(/\\/g, "/"),
      sourceTreeSha256: sourceTreeHash().sha256,
      git: gitRevision(),
      browser: `Google Chrome (real, installed, windowed) ${browser}`,
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      method: "right-click on the page with the Chrome DevTools protocol (Input.dispatchMouseEvent); AnyMCP's item in Chrome's own menu chosen through Windows UI Automation (InvokePattern); Stop clicked with a trusted protocol click; production build, no host permissions",
      finishedAt: new Date().toISOString(),
    };
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const out = resolve(ROOT, "eval/results");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `instant-menu-${stamp}.json`), JSON.stringify({ env, checks }, null, 2) + "\n");
    writeFileSync(
      join(out, `instant-menu-${stamp}.md`),
      [
        "# AnyMCP Instant mode: the page's right-click item in real Chrome, production build",
        "",
        "> The release ZIP, unpacked and loaded in installed Google Chrome in a normal window. A right-click on the page opens Chrome's own menu; AnyMCP's item in it is chosen through Windows UI Automation, the accessibility interface screen readers use (a person's mouse or keyboard choice is not simulated at the operating-system level). One public practice site, read-only.",
        "",
        `**${passed} of ${checks.length} checks passed.**`,
        "",
        ...Object.entries(env).map(([k, v]) => `- ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`),
        "",
        "| step | pass | detail |",
        "|---|---|---|",
        ...checks.map((c) => `| ${c.step} | ${c.pass ? "✓" : "✗"} | ${c.detail.replace(/\|/g, "\\|")} |`),
      ].join("\n") + "\n",
    );
    console.log(`\n${passed}/${checks.length} checks passed → eval/results/instant-menu-${stamp}.{json,md}`);
    process.exitCode = passed === checks.length ? 0 : 1;
  }
}

await main();
