// LIVE end-to-end check of the real product: the person's own Chrome with AnyMCP installed FROM THE CHROME WEB STORE,
// the published bridge (from the GitHub release), and Claude Code as the AI app. Nothing here is a test build.
//
// The person does what a user does: installs from the store, pairs, and turns Instant on for two tabs:
//   1. https://books.toscrape.com                 (a public practice site)
//   2. http://127.0.0.1:4173/orders               (the synthetic Acme portal: `npm run fixture -- --control`)
// Then:   npx tsx scripts/live-check.ts --token=<bridge token> [--model=claude-sonnet-5-5]
//
// L1: the agent opens the Poetry category on books.toscrape.com and lists five titles (checked against an independent
//     fetch of the page). L2: the agent saves a note on order A-1004 of the synthetic portal; AnyMCP shows an approval
//     sheet in the person's side panel; the person approves; the portal's own write log confirms exactly one write.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const arg = (n: string, d = "") => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=") ?? d;
const TOKEN = arg("token");
const MODEL = arg("model", "claude-sonnet-5-5");
const MCP = arg("mcp", "http://127.0.0.1:47820/mcp");
const PORTAL = arg("portal", "http://127.0.0.1:4173");
if (!TOKEN) throw new Error("pass --token=<the bridge token>");
const TOOLS = ["site_list", "site_read", "site_click", "site_type", "site_select", "site_press_key", "site_go_to", "site_scroll", "site_wait_for"];
const html = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

function claude(prompt: string): Promise<{ answer: string; turns: number; cost: number; tools: string[]; ok: boolean; model: string }> {
  const tmp = mkdtempSync(join(os.tmpdir(), "anymcp-live-"));
  const cfg = join(tmp, "mcp.json");
  writeFileSync(cfg, JSON.stringify({ mcpServers: { anymcp: { type: "http", url: MCP, headers: { Authorization: `Bearer ${TOKEN}` } } } }));
  return new Promise((res) => {
    const p = spawn("claude", ["-p", prompt, "--model", MODEL, "--mcp-config", cfg, "--strict-mcp-config", "--tools", "", "--allowedTools", TOOLS.map((t) => `mcp__anymcp__${t}`).join(","), "--output-format", "stream-json", "--verbose", "--max-turns", "30", "--no-session-persistence"], {
      env: { ...process.env, MCP_TIMEOUT: "60000", MCP_CONNECTION_NONBLOCKING: "false" },
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stdin.end();
    p.on("close", (code) => {
      rmSync(tmp, { recursive: true, force: true });
      const tools: string[] = [];
      let fin: Record<string, unknown> = {};
      for (const l of out.split(/\r?\n/))
        try {
          const j = JSON.parse(l) as { type?: string; message?: { content?: { type: string; name?: string }[] } };
          for (const b of j.message?.content ?? []) if (b.type === "tool_use") tools.push(String(b.name).replace("mcp__anymcp__", ""));
          if (j.type === "result") fin = j as Record<string, unknown>;
        } catch {
          /* not JSON */
        }
      res({ answer: String(fin.result ?? ""), turns: Number(fin.num_turns ?? 0), cost: Number(fin.total_cost_usd ?? 0), tools, ok: code === 0 && fin.is_error !== true, model: Object.keys((fin.modelUsage ?? {}) as object).join(",") });
    });
  });
}

const checks: { step: string; pass: boolean; detail: string }[] = [];
const check = (step: string, pass: boolean, detail: string) => {
  checks.push({ step, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${step}: ${detail}`);
};

// L1: public site
const poetry = await (await fetch("https://books.toscrape.com/catalogue/category/books/poetry_23/index.html")).text();
const truth = [...poetry.matchAll(/<h3><a href="[^"]+" title="([^"]*)">([^<]*)<\/a><\/h3>/g)].slice(0, 5).map((m) => ({ full: html(m[1]!), short: html(m[2]!) }));
const l1 = await claude("Use the AnyMCP Instant tools on books.toscrape.com, which I have open. Go to the Poetry category and list the first 5 book titles exactly as shown. Only the 5 titles, one per line.");
const got = l1.answer.split(/\r?\n/).map((x) => x.replace(/^[-*\d.\s]+/, "").trim()).filter(Boolean);
const miss = truth.filter((t, i) => got[i] !== t.full && got[i] !== t.short);
check("L1 public site, store-installed extension: Poetry titles", l1.ok && miss.length === 0 && l1.tools.length > 0, `${l1.model}, ${l1.turns} turns, $${l1.cost.toFixed(4)}, tools ${l1.tools.join(" → ")}; missing ${miss.length}/5`);

// L2: approval in the person's own side panel, judged by the portal's write log
await fetch(`${PORTAL}/__control/chaos`, { method: "POST", body: JSON.stringify({ reset: true }) });
console.log("\n>>> In the AnyMCP side panel an approval request will appear for “Save draft note”. Click Approve. <<<\n");
const l2 = await claude(`Use the AnyMCP Instant tools on the site ${PORTAL} that I have open (the Acme Support Portal). Add the customer note "Live check from the store build" to order A-1004 and save it as a draft note.`);
const st = (await (await fetch(`${PORTAL}/__control/state`)).json()) as { writeLog: { orderId: string; note: string }[] };
const w = st.writeLog;
check("L2 approval in the real side panel, then one write", l2.ok && w.length === 1 && w[0]!.orderId === "A-1004" && w[0]!.note.trim() === "Live check from the store build", `${l2.turns} turns, $${l2.cost.toFixed(4)}, tools ${l2.tools.join(" → ")}; server write log: ${JSON.stringify(w)}`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
mkdirSync(resolve(ROOT, "eval/results"), { recursive: true });
writeFileSync(resolve(ROOT, `eval/results/live-store-${stamp}.json`), JSON.stringify({ when: new Date().toISOString(), extension: "Chrome Web Store install (person's own Chrome)", bridge: "GitHub release v0.2.1 via npx", client: `Claude Code ${MODEL}`, checks }, null, 1));
console.log(`\n${checks.filter((c) => c.pass).length}/${checks.length} live checks passed → eval/results/live-store-${stamp}.json`);
