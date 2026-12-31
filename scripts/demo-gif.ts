// Records a short demo of a REAL agent run for the README: Claude Code (headless, the person's own login) with only
// AnyMCP's Instant tools saves a note on the synthetic Acme portal; the save asks for approval in the side panel and is
// approved. Frames are BROWSER screenshots only (the site tab and the side-panel page), never the desktop.
//
//   npx tsx scripts/demo-gif.ts [--model=claude-sonnet-5-5]
// Output: docs/media/agent-demo.gif (made by scripts/make-gif.py from the frames).

import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { startStack, waitForState } from "../e2e/harness";

const ROOT = resolve(import.meta.dirname, "..");
const MODEL = process.argv.find((a) => a.startsWith("--model="))?.split("=")[1] ?? "claude-sonnet-5-5";
const TOOLS = ["site_list", "site_read", "site_click", "site_type", "site_select", "site_press_key", "site_go_to", "site_scroll", "site_wait_for"];
const PROMPT = 'Add the customer note "Called customer; will ship Monday" to order A-1004 and save it as a draft note.';

execFileSync(process.execPath, [resolve(ROOT, "packages/extension/scripts/build.mjs"), "--target=e2e"], { stdio: "inherit" });
const frames = mkdtempSync(join(os.tmpdir(), "anymcp-demo-frames-"));
const s = await startStack({ tools: [] });
let caption = `You: “${PROMPT}”`;
const meta: { file: string; caption: string }[] = [];
try {
  await s.panel.setViewportSize({ width: 440, height: 720 });
  const tab = await s.context.newPage();
  await tab.setViewportSize({ width: 900, height: 720 });
  await tab.goto(`${s.fixture.origin}/orders`, { waitUntil: "domcontentloaded" });
  await tab.bringToFront();
  const on = await s.call({ type: "instant.start" });
  if (!on.ok) throw new Error(`turn on: ${on.error}`);
  await waitForState(s, (x) => x.instant.sessions.length === 1);

  let running = true;
  let n = 0;
  const shoot = async () => {
    const f = String(n++).padStart(4, "0");
    await tab.screenshot({ path: join(frames, `${f}-site.png`) }).catch(() => undefined);
    await s.panel.screenshot({ path: join(frames, `${f}-panel.png`) }).catch(() => undefined);
    meta.push({ file: f, caption });
  };
  // the person: approves the save on the order they asked about
  const person = (async () => {
    const seen = new Set<string>();
    while (running) {
      const st = await s.state().catch(() => null);
      const req = st?.approval;
      if (req && !seen.has(req.executionId)) {
        seen.add(req.executionId);
        caption = "AnyMCP asks before saving. The person reads the exact action and approves it.";
        for (let i = 0; i < 6; i++) await shoot(); // hold on the approval sheet
        const ok = new URL(tab.url()).pathname === "/orders/A-1004";
        await s.call({ type: "approval.decide", executionId: req.executionId, bindingHash: req.bindingHash, decision: ok ? "approve" : "reject" });
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  })();
  const camera = (async () => {
    while (running) {
      await shoot();
      await new Promise((r) => setTimeout(r, 350));
    }
  })();

  const tmp = mkdtempSync(join(os.tmpdir(), "anymcp-demo-"));
  const cfg = join(tmp, "mcp.json");
  writeFileSync(cfg, JSON.stringify({ mcpServers: { anymcp: { type: "http", url: s.bridge.mcpUrl, headers: { Authorization: `Bearer ${s.bridge.token()}` } } } }));
  for (let i = 0; i < 6; i++) await shoot();
  await new Promise<void>((done) => {
    const p = spawn(
      "claude",
      ["-p", PROMPT, "--model", MODEL, "--mcp-config", cfg, "--strict-mcp-config", "--tools", "", "--allowedTools", TOOLS.map((t) => `mcp__anymcp__${t}`).join(","), "--output-format", "stream-json", "--verbose", "--no-session-persistence"],
      { env: { ...process.env, MCP_TIMEOUT: "60000", MCP_CONNECTION_NONBLOCKING: "false" } },
    );
    let buf = "";
    p.stdout.on("data", (d) => {
      buf += d;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const j = JSON.parse(line) as { type?: string; result?: string; message?: { content?: { type: string; name?: string; input?: Record<string, unknown> }[] } };
          for (const b of j.message?.content ?? [])
            if (b.type === "tool_use") caption = `Claude (${MODEL}) → ${String(b.name).replace("mcp__anymcp__", "")} ${JSON.stringify(b.input).slice(0, 70)}`;
          if (j.type === "result") caption = `Claude: “${String(j.result ?? "").replace(/\s+/g, " ").slice(0, 110)}”`;
        } catch {
          /* partial line */
        }
      }
    });
    p.stdin.end();
    p.on("close", () => done());
  });
  for (let i = 0; i < 8; i++) await shoot(); // hold on the result
  running = false;
  await Promise.all([person, camera]);
  const writes = s.fixture.state.writeLog;
  caption = `Server log: ${writes.length} write — ${writes.map((w) => `${w.orderId} “${w.note}”`).join(", ")}`;
  for (let i = 0; i < 8; i++) await shoot();
  writeFileSync(join(frames, "meta.json"), JSON.stringify(meta));
  rmSync(tmp, { recursive: true, force: true });
} finally {
  await s.close();
}
mkdirSync(resolve(ROOT, "docs/media"), { recursive: true });
execFileSync("python", [resolve(ROOT, "scripts/make-gif.py"), frames, resolve(ROOT, "docs/media/agent-demo.gif")], { stdio: "inherit" });
rmSync(frames, { recursive: true, force: true });
