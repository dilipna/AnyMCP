// A REVIEWER WITHOUT AN AI APP: the MCP project's own Inspector (no account) drives Instant mode over stdio.
//
//   npx tsx packages/eval/src/instant-inspector.ts [--zip=release/anymcp-extension-<v>.zip]
//
// The Chrome Web Store test instructions offer the MCP Inspector to reviewers who have no MCP client. This checks that
// path with the published pieces: the release ZIP in installed Chrome (toolbar action fired with
// Extensions.triggerAction, then Turn on Instant MCP), a bridge on the default ports with a temporary home, and the
// Inspector's command-line mode (the same server command its window uses) starting the exact stdio entry the panel
// shows: `npx -y --package=<this release's bridge .tgz> anymcp-bridge --stdio` (through `cmd /c` on Windows). It lists
// the tools, reads the page and clicks a link; results must equal an independent reading of the page.
// Uses books.toscrape.com (made for scraping practice), read-only, paced. Results: eval/results/instant-inspector-*.

import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { ANYMCP_VERSION, DEFAULT_EXT_PORT, DEFAULT_MCP_PORT } from "anymcp-protocol";
import { startBridge } from "../../bridge/src/bridge";
import { RELEASE_PACKAGE_URL, stdioLaunchFor } from "../../bridge/src/launch";
import { REQUEST_TAG, type PanelRequest, type PanelResponse } from "../../extension/src/shared/panel-api";
import type { PanelState } from "../../extension/src/shared/types";
import { htmlText } from "./html-text";
import { gitRevision, sourceTreeHash } from "./revision";

const ROOT = resolve(import.meta.dirname, "../../..");
const ZIP = resolve(ROOT, process.argv.find((a) => a.startsWith("--zip="))?.slice(6) ?? `release/anymcp-extension-${ANYMCP_VERSION}.zip`);
const INSPECTOR = "@modelcontextprotocol/inspector";
const BOOKS = "https://books.toscrape.com";
const UA = "AnyMCP-readonly-check/0.2 (+https://github.com/dilipna/AnyMCP)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const win = process.platform === "win32";
const free = (port: number) =>
  new Promise<boolean>((ok) => {
    const s = net.createServer().once("error", () => ok(false)).once("listening", () => s.close(() => ok(true))).listen(port, "127.0.0.1");
  });

interface Check {
  step: string;
  pass: boolean;
  detail: string;
}

async function main() {
  const checks: Check[] = [];
  const check = (step: string, pass: boolean, detail: string) => {
    checks.push({ step, pass, detail });
    console.log(`${pass ? "PASS" : "FAIL"}  ${step}: ${detail}`);
  };
  // the Inspector's stdio server forwards to the bridge on the default ports: never touch one the person is running
  if (!(await free(DEFAULT_MCP_PORT)) || !(await free(DEFAULT_EXT_PORT))) throw new Error(`ports ${DEFAULT_MCP_PORT}/${DEFAULT_EXT_PORT} are in use (is a bridge running?); stop it first`);
  const work = mkdtempSync(join(os.tmpdir(), "anymcp-inspector-"));
  const extDir = join(work, "extension");
  mkdirSync(extDir);
  execFileSync(win ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar", ["-xf", ZIP, "-C", extDir]);
  const home = join(work, "bridge-home");
  // the stdio entry a bridge started with `npx --package=<release .tgz>` shows in the panel
  const stdioLaunch = stdioLaunchFor(join(work, "_npx", "x", "anymcp-bridge.mjs"), { platform: process.platform, execPath: process.execPath, passThrough: [], exists: () => false })!;
  const bridge = await startBridge({ home, stdioLaunch });
  const ctx = await chromium.launchPersistentContext(join(work, "profile"), {
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  let inspectorVersion = "unknown";
  try {
    const cdp = await ctx.browser()!.newBrowserCDPSession();
    const { id } = (await cdp.send("Extensions.loadUnpacked" as never, { path: extDir } as never)) as { id: string };
    const panel = await ctx.newPage();
    await panel.goto(`chrome-extension://${id}/sidepanel.html`);
    const call = async <T,>(req: PanelRequest): Promise<PanelResponse<T>> =>
      (await panel.evaluate(async ({ tag, r }) => chrome.runtime.sendMessage({ [tag]: true, req: r }), { tag: REQUEST_TAG, r: req })) as PanelResponse<T>;
    const paired = await call({ type: "pair", url: bridge.extUrl, code: bridge.pairingCode() });
    if (!paired.ok) throw new Error(`pairing: ${paired.error}`);
    await sleep(800);
    const creds = (await call<{ stdio?: { command: string; args: string[] } | null }>({ type: "credentials" })) as PanelResponse<{ stdio?: { command: string; args: string[] } | null }>;
    const stdio = creds.ok ? creds.data?.stdio : null;
    check("the panel shows the stdio entry for the release bridge", !!stdio && stdio.args.includes(`--package=${RELEASE_PACKAGE_URL}`) && stdio.args.includes("--stdio"), stdio ? `${stdio.command} ${stdio.args.join(" ")}` : "none");
    if (!stdio) throw new Error("no stdio entry");

    const site = await ctx.newPage();
    await site.goto(`${BOOKS}/`, { waitUntil: "domcontentloaded" });
    await site.bringToFront();
    const { targetInfos } = (await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] } as never)) as { targetInfos: { targetId: string; url: string }[] };
    await cdp.send("Extensions.triggerAction" as never, { id, targetId: targetInfos.find((t) => t.url.startsWith(BOOKS))!.targetId } as never);
    await sleep(500);
    const on = await call({ type: "instant.start" });
    check("Instant on for books.toscrape.com (toolbar action, then Turn on Instant MCP)", on.ok, on.ok ? "on" : on.error);
    const st = ((await call<PanelState>({ type: "state" })) as { data: PanelState }).data;
    if (!st.instant.sessions.length) throw new Error("Instant did not turn on");

    // the Inspector, as a reviewer starts it, with the panel's stdio entry as its server
    // asynchronous: the bridge runs in this process and must keep answering while the Inspector works
    const inspector = async (method: string[]) => {
      // Inspector 2.18 stops waiting for a server after 15 s; starting the bridge through npx can take longer.
      const args = ["-y", INSPECTOR, "--cli", "--connect-timeout", "120000", "-e", `ANYMCP_HOME=${home}`, stdio.command, ...stdio.args, ...method];
      const { stdout } = await promisify(execFile)(win ? "cmd" : "npx", win ? ["/c", "npx", ...args] : args, { encoding: "utf8", env: { ...process.env, ANYMCP_HOME: home }, timeout: 180_000 });
      return stdout;
    };
    inspectorVersion = execFileSync(win ? "cmd" : "npm", win ? ["/c", "npm", "view", INSPECTOR, "version"] : ["view", INSPECTOR, "version"], { encoding: "utf8" }).trim();
    const listed = JSON.parse(await inspector(["--method", "tools/list"])) as { tools: { name: string }[] };
    const names = listed.tools.map((t) => t.name);
    const nine = ["site_list", "site_read", "site_click", "site_type", "site_select", "site_press_key", "site_go_to", "site_scroll", "site_wait_for"];
    check("the Inspector lists the nine Instant tools", nine.every((n) => names.includes(n)), `${names.length} tools: ${names.join(", ")}`);

    await sleep(1500);
    const read = JSON.parse(await inspector(["--method", "tools/call", "--tool-name", "site_read"])) as { structuredContent?: { status?: string; output?: { content?: string } } };
    await sleep(1500);
    const html = await (await fetch(`${BOOKS}/`, { headers: { "user-agent": UA } })).text();
    const truth = [...html.matchAll(/<h3><a href="[^"]+" title="[^"]*">([^<]*)<\/a><\/h3>/g)].map((m) => htmlText(m[1]!));
    const text = read.structuredContent?.output?.content ?? "";
    const miss = truth.filter((t) => !text.includes(t));
    check("the Inspector's site_read equals the page", read.structuredContent?.status === "success" && truth.length > 0 && miss.length === 0, `${read.structuredContent?.status}; ${truth.length - miss.length}/${truth.length} titles`);

    // what the test instructions ask next: click the control the reading numbered "Poetry"
    const poetry = /\[(e\d+) link "Poetry"/.exec(text)?.[1];
    await sleep(1500);
    const clicked = poetry ? (JSON.parse(await inspector(["--method", "tools/call", "--tool-name", "site_click", "--tool-arg", `ref=${poetry}`])) as typeof read) : null;
    await sleep(1500);
    const phtml = await (await fetch(`${BOOKS}/catalogue/category/books/poetry_23/index.html`, { headers: { "user-agent": UA } })).text();
    const ptruth = [...phtml.matchAll(/<h3><a href="[^"]+" title="[^"]*">([^<]*)<\/a><\/h3>/g)].map((m) => htmlText(m[1]!));
    const ptext = clicked?.structuredContent?.output?.content ?? "";
    const pmiss = ptruth.filter((t) => !ptext.includes(t));
    check(`the Inspector's site_click (ref=${poetry ?? "?"}, "Poetry") moves the tab and reads the new page`, clicked?.structuredContent?.status === "success" && ptruth.length > 0 && pmiss.length === 0 && site.url().includes("poetry_23"), clicked ? `${clicked.structuredContent?.status}; tab at ${new URL(site.url()).pathname}; ${ptruth.length - pmiss.length}/${ptruth.length} titles` : "no Poetry link in the reading");
  } catch (e) {
    const err = e as Error & { stderr?: string; stdout?: string };
    check("script", false, `${String(err.message ?? e).slice(0, 400)}${err.stderr ? ` | stderr: ${err.stderr.slice(-400)}` : ""}`);
  } finally {
    const browser = ctx.browser()?.version() ?? "unknown";
    await ctx.close().catch(() => undefined);
    await bridge.close().catch(() => undefined);
    rmSync(work, { recursive: true, force: true });
    const passed = checks.filter((c) => c.pass).length;
    const env = {
      anymcpVersion: ANYMCP_VERSION,
      artifact: ZIP.replace(ROOT, "").replace(/\\/g, "/"),
      bridgePackage: RELEASE_PACKAGE_URL,
      inspector: `${INSPECTOR} ${inspectorVersion} (--cli mode)`,
      sourceTreeSha256: sourceTreeHash().sha256,
      git: gitRevision(),
      browser: `Google Chrome (real, installed) ${browser}`,
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      method: "toolbar action fired with Extensions.triggerAction, then Turn on Instant MCP; the MCP Inspector's command-line mode starts the panel's stdio entry, which forwards to the bridge on the default ports (temporary ANYMCP_HOME)",
      finishedAt: new Date().toISOString(),
    };
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const out = resolve(ROOT, "eval/results");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `instant-inspector-${stamp}.json`), JSON.stringify({ env, checks }, null, 2) + "\n");
    writeFileSync(
      join(out, `instant-inspector-${stamp}.md`),
      [
        "# AnyMCP Instant mode driven by the MCP Inspector (no AI app), production build",
        "",
        "> The path the store test instructions offer a reviewer without an MCP client: the release ZIP in installed Google Chrome, the release bridge package started by the MCP Inspector from the panel's stdio entry. One public practice site, read-only.",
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
    console.log(`\n${passed}/${checks.length} checks passed → eval/results/instant-inspector-${stamp}.{json,md}`);
    process.exitCode = passed === checks.length ? 0 : 1;
  }
}

await main();
