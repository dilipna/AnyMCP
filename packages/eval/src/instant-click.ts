// THE REAL TOOLBAR CLICK, checked in installed Google Chrome with the PRODUCTION build (no host access at all).
//
//   npx tsx packages/eval/src/instant-click.ts [--zip=release/anymcp-extension-<v>.zip]
//
// Automation cannot click Chrome's toolbar, but Chrome's DevTools protocol has Extensions.triggerAction, which fires an
// extension's toolbar action on a tab the way a click does. With it, this script checks what Instant mode depends on:
//   1. before the click AnyMCP cannot see or use the tab (negative control)
//   2. after the action the panel sees the site, and Instant turns on with no permission prompt (activeTab)
//   3. the MCP client reads and clicks in that tab; results equal an independent reading of the page
//   4. Chrome keeps the access when the tab moves within the same site; with the site set to Read only, a click is refused
//   5. Chrome drops it when the tab moves to another site, and Instant ends there
// Not covered (no protocol for it): the page's right-click menu item, and a person's eyes on the docked panel.
// Uses books.toscrape.com (made for scraping practice), read-only, paced. Results: eval/results/instant-click-*.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { ANYMCP_VERSION, type ResultEnvelope } from "anymcp-protocol";
import { startBridge } from "../../bridge/src/bridge";
import { REQUEST_TAG, type PanelRequest, type PanelResponse } from "../../extension/src/shared/panel-api";
import type { PanelState } from "../../extension/src/shared/types";
import { htmlText } from "./html-text";
import { gitRevision, sourceTreeHash } from "./revision";

const ROOT = resolve(import.meta.dirname, "../../..");
const ZIP = resolve(ROOT, process.argv.find((a) => a.startsWith("--zip="))?.slice(6) ?? `release/anymcp-extension-${ANYMCP_VERSION}.zip`);
const BOOKS = "https://books.toscrape.com";
const UA = "AnyMCP-readonly-check/0.2 (+https://github.com/dilipna/AnyMCP)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const titles = async (url: string) => {
  await sleep(1500);
  const html = await (await fetch(url, { headers: { "user-agent": UA } })).text();
  return [...html.matchAll(/<h3><a href="[^"]+" title="[^"]*">([^<]*)<\/a><\/h3>/g)].map((m) => htmlText(m[1]!));
};

interface Check {
  step: string;
  pass: boolean;
  detail: string;
}

async function main() {
  const work = mkdtempSync(join(os.tmpdir(), "anymcp-click-"));
  const extDir = join(work, "extension");
  mkdirSync(extDir);
  // the exact release artifact, unpacked as a person would (tar on Windows 10+, macOS and Linux reads zip files)
  const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar"; // not Git Bash's GNU tar
  execFileSync(tar, ["-xf", ZIP, "-C", extDir]);
  const home = join(work, "bridge-home");
  const bridge = await startBridge({ mcpPort: 0, extPort: 0, home });
  const ctx = await chromium.launchPersistentContext(join(work, "profile"), {
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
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
    const manifest = (await (await ctx.newPage()).goto(`chrome-extension://${id}/manifest.json`))!;
    const m = (await manifest.json()) as { version: string; permissions: string[]; host_permissions?: string[] };
    check("production build loaded", m.version === ANYMCP_VERSION && (m.host_permissions ?? []).length === 0 && m.permissions.includes("activeTab"), `version ${m.version}; permissions ${m.permissions.join(", ")}; host_permissions ${JSON.stringify(m.host_permissions ?? [])}`);

    const panel = await ctx.newPage();
    await panel.goto(`chrome-extension://${id}/sidepanel.html`);
    const call = async <T,>(req: PanelRequest): Promise<PanelResponse<T>> =>
      (await panel.evaluate(async ({ tag, r }) => chrome.runtime.sendMessage({ [tag]: true, req: r }), { tag: REQUEST_TAG, r: req })) as PanelResponse<T>;
    const state = async () => ((await call<PanelState>({ type: "state" })) as { data: PanelState }).data;
    const paired = await call({ type: "pair", url: bridge.extUrl, code: bridge.pairingCode() });
    if (!paired.ok) throw new Error(`pairing: ${paired.error}`);
    client = new Client({ name: "anymcp-click-check", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(bridge.mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${bridge.token()}` } } }));
    const run = async (name: string, args: Record<string, unknown> = {}) => {
      await sleep(1500);
      return (await client!.callTool({ name, arguments: args })).structuredContent as unknown as ResultEnvelope;
    };
    const content = (env: ResultEnvelope) => (env.output as { content?: string } | undefined)?.content ?? "";

    // a tab of the person's own, on a site AnyMCP was never allowed
    const site: Page = await ctx.newPage();
    await site.goto(`${BOOKS}/`, { waitUntil: "domcontentloaded" });
    await site.bringToFront();
    const tabTarget = async () => {
      const { targetInfos } = (await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] } as never)) as { targetInfos: { targetId: string; url: string }[] };
      return targetInfos.find((t) => t.url.startsWith(BOOKS))!.targetId;
    };

    // 1. negative control
    let st = await state();
    check("before the click: the tab is hidden from AnyMCP", st.here.kind === "hidden", `This-site card: ${st.here.kind}`);
    const early = await call({ type: "instant.start" });
    check("before the click: Instant cannot be turned on", !early.ok, early.ok ? "it turned on (unexpected)" : early.error);

    // 2. the toolbar action, as a click fires it
    await cdp.send("Extensions.triggerAction" as never, { id, targetId: await tabTarget() } as never);
    await sleep(500);
    st = await state();
    check("after the toolbar action: the panel sees this site", st.here.kind === "site" && st.here.origin === BOOKS, st.here.kind === "site" ? `This site: ${st.here.origin}, Instant ${st.here.instant ? "on" : "off"}` : `This-site card: ${st.here.kind}`);
    const on = await call({ type: "instant.start" });
    check("Turn on Instant MCP (no permission prompt exists for activeTab)", on.ok, on.ok ? "on" : on.error);
    const banner = await site.locator("[data-anymcp-banner]").count();
    check("the banner with Stop is on the page", banner === 1, `${banner} banner element(s)`);
    check("no permanent site permission was granted", (await state()).grants.length === 0, `allowed sites: ${(await state()).grants.length}`);

    // 3. the AI client uses that tab
    const read = await run("site_read");
    const homeTruth = await titles(`${BOOKS}/`);
    const missHome = homeTruth.filter((t) => !content(read).includes(t));
    check("site_read in that tab equals the page", read.status === "success" && missHome.length === 0, `${read.status}; ${homeTruth.length - missHome.length}/${homeTruth.length} titles`);
    const poetry = /\[(e\d+) link "Poetry"/.exec(content(read))?.[1];
    const clicked = poetry ? await run("site_click", { ref: poetry }) : null;
    const poetryTruth = await titles(`${BOOKS}/catalogue/category/books/poetry_23/index.html`);
    const missPoetry = poetryTruth.filter((t) => !content(clicked!).includes(t));
    check("site_click moves the person's tab and reads the new page", !!clicked && clicked.status === "success" && missPoetry.length === 0 && site.url().includes("poetry_23"), clicked ? `${clicked.status}; tab at ${new URL(site.url()).pathname}; ${poetryTruth.length - missPoetry.length}/${poetryTruth.length} titles` : "no Poetry link");

    // 4. same site, new page (the person navigates): Chrome keeps the access
    await site.goto(`${BOOKS}/catalogue/category/books/travel_2/index.html`, { waitUntil: "domcontentloaded" });
    await sleep(800);
    const again = await run("site_read");
    const travelTruth = await titles(`${BOOKS}/catalogue/category/books/travel_2/index.html`);
    const missTravel = travelTruth.filter((t) => !content(again).includes(t));
    check("after navigating within the site: still on, still readable", again.status === "success" && missTravel.length === 0 && (await state()).instant.sessions.length === 1, `${again.status}; ${travelTruth.length - missTravel.length}/${travelTruth.length} titles`);
    check("the banner came back on the new page", (await site.locator("[data-anymcp-banner]").count()) === 1, `${await site.locator("[data-anymcp-banner]").count()} banner element(s)`);

    // 4b. the person chooses "Read only" for the site (0.3.0, D18): reading works, acting is refused before the page changes
    const tabId = (await state()).instant.sessions[0]?.tabId;
    const ro = tabId === undefined ? { ok: false, error: "no session" } : await call({ type: "instant.mode", tabId, mode: "read" });
    const book = /\[(e\d+) link "/g;
    const links = [...content(again).matchAll(book)].map((m) => m[1]!);
    const urlBefore = site.url();
    const refused = links.length ? await run("site_click", { ref: links[links.length - 1]! }) : null;
    await sleep(800);
    check("Read only: a click is refused and the tab does not move", ro.ok && (await state()).instant.sessions[0]?.mode === "read" && refused?.status === "denied" && refused.reasonCode === "tool_disabled" && site.url() === urlBefore, `${ro.ok ? "level read" : ro.error}; ${refused ? `${refused.status} (${refused.reasonCode})` : "no link to try"}; tab ${site.url() === urlBefore ? "unchanged" : "MOVED"}`);
    const stillReads = await run("site_read");
    check("Read only: the page can still be read", stillReads.status === "success" && content(stillReads).includes(travelTruth[0] ?? "\u0000"), stillReads.status);
    if (tabId !== undefined) await call({ type: "instant.mode", tabId, mode: "ask_risky" });

    // 5. another site: Chrome drops the access, Instant ends there
    await site.goto("https://quotes.toscrape.com/", { waitUntil: "domcontentloaded" });
    // Instant ends when Chrome reports the new page complete (the address is hidden then); wait for it, up to 10 s.
    const left = Date.now();
    st = await state();
    while (st.instant.sessions.length > 0 && Date.now() - left < 10_000) {
      await sleep(250);
      st = await state();
    }
    check("after moving to another site: Instant has ended", st.instant.sessions.length === 0, `${st.instant.sessions.length} session(s) after ${((Date.now() - left) / 1000).toFixed(1)} s`);
    check("after moving to another site: the tab is hidden from AnyMCP again", st.here.kind === "hidden", `This-site card: ${st.here.kind}`);
    const after = await run("site_read");
    check("after moving to another site: the AI client is refused", after.status === "denied" && after.reasonCode === "origin_not_allowed", `${after.status} (${after.reasonCode})`);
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
      browser: `Google Chrome (real, installed) ${browser}`,
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      method: "Extensions.triggerAction (Chrome DevTools protocol) on the tab, standing in for a person's click on the toolbar icon; production build, no host permissions",
      finishedAt: new Date().toISOString(),
    };
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const out = resolve(ROOT, "eval/results");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `instant-click-${stamp}.json`), JSON.stringify({ env, checks }, null, 2) + "\n");
    writeFileSync(
      join(out, `instant-click-${stamp}.md`),
      [
        "# AnyMCP Instant mode: the toolbar action in real Chrome, production build",
        "",
        "> The release ZIP, unpacked and loaded in installed Google Chrome; the toolbar action fired with Chrome's own `Extensions.triggerAction` on the tab (a person's click does the same; the page's right-click item has no such protocol and is not covered). One public practice site, read-only.",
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
    console.log(`\n${passed}/${checks.length} checks passed → eval/results/instant-click-${stamp}.{json,md}`);
    process.exitCode = passed === checks.length ? 0 : 1;
  }
}

await main();
