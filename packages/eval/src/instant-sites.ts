// INSTANT MODE on real websites: no recording, no setup per site. Each page is opened in a tab, Instant is turned on
// for that tab (as a person does with one click), and the official MCP SDK client reads the page and acts on it with
// the site_* tools. Checks of page content compare what the AI client received with an INDEPENDENT reading of the same
// page (Node fetch + regular expressions, or the page's own data endpoint), never with AnyMCP's own report; the other
// checks confirm that a control was found, an action succeeded, text appeared, the page state changed or a refusal happened.
//
//   npx tsx packages/eval/src/instant-sites.ts [--chrome] [--with-claude]
//
// --with-claude also gives a real Claude Code session (`claude -p`, the person's own login) ONLY the Instant tools and
// asks it to find books in a category on a page it has never seen. That sends the prompt and the page text (public
// practice data) to Anthropic, as any Claude Code session would. Claude Code settings are not changed (temporary
// --mcp-config, --strict-mcp-config).
//
// Sites: the same public practice sites as public-sites.ts (published for scraping or test-automation practice).
// Paced (a pause before every request), read-only except choosing a dropdown option and pressing Start on practice
// pages built for exactly that; no account, no form that sends data. The test build is pre-granted these hosts,
// standing in for Chrome's activeTab grant that a real click on the AnyMCP icon gives (automation cannot click the
// toolbar). Results: eval/results/instant-sites-<time>.{json,md}.

import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import type { Client } from "@modelcontextprotocol/client";
import { ANYMCP_VERSION, type ResultEnvelope } from "anymcp-protocol";
import { browserLabel, sleep, startStack, waitForState, type Stack } from "../../../e2e/harness";
import { htmlText, normalizeSpace } from "./html-text";
import { gitRevision, sourceTreeHash } from "./revision";

const WITH_CLAUDE = process.argv.includes("--with-claude");
if (process.argv.includes("--chrome")) process.env.ANYMCP_E2E_BROWSER = "chrome";
const ROOT = resolve(import.meta.dirname, "../../..");
const UA = "AnyMCP-readonly-check/0.2 (+https://github.com/dilipna/AnyMCP)";
const PAUSE_MS = 1500;
const BOOKS = "https://books.toscrape.com";
const HOCKEY = "https://www.scrapethissite.com";
const QUOTES = "https://quotes.toscrape.com";
const SHOP = "https://webscraper.io";
const HEROKU = "https://the-internet.herokuapp.com";
const norm = normalizeSpace;

async function get(url: string): Promise<string> {
  await sleep(PAUSE_MS);
  const res = await fetch(url, { headers: { "user-agent": UA } });
  return res.text();
}

// ---- independent readings ------------------------------------------------------------------------------------------
/** Each book as the page shows it twice: the shortened link text, and the full title (link title, cover image alt). */
const bookPairs = async (url: string) =>
  [...(await get(url)).matchAll(/<h3><a href="[^"]+" title="([^"]*)">([^<]*)<\/a><\/h3>/g)].map((m) => ({ short: htmlText(m[2]!), full: htmlText(m[1]!) }));
const bookTitles = async (url: string) => [...(await get(url)).matchAll(/<h3><a href="[^"]+" title="[^"]*">([^<]*)<\/a><\/h3>/g)].map((m) => htmlText(m[1]!));
const quoteTexts = async (page: number) => {
  const m = /var data = (\[[\s\S]*?\]);\s*\n/.exec(await get(`${QUOTES}/js/page/${page}/`));
  return m ? (JSON.parse(m[1]!) as { text: string }[]).map((q) => norm(q.text)) : [];
};
const hockeyRows = async (q: string) =>
  [...(await get(`${HOCKEY}/pages/forms/?${new URLSearchParams({ q })}`)).matchAll(/<tr class="team">([\s\S]*?)<\/tr>/g)].map((m) => {
    const cell = (cls: string) => htmlText((new RegExp(`<td class="${cls}[^"]*">([\\s\\S]*?)<\\/td>`).exec(m[1]!) ?? ["", ""])[1]!);
    return `${cell("name")} | ${cell("year")} | ${cell("wins")} | ${cell("losses")}`;
  });
const shopTitles = async (page: number) =>
  [...(await get(`${SHOP}/test-sites/e-commerce/static/computers/laptops?page=${page}`)).matchAll(/<a href="[^"]+" class="title" title="[^"]*" itemprop="name">([\s\S]*?)<\/a>/g)].map((m) => htmlText(m[1]!));
const dropdownOptions = async () => [...(await get(`${HEROKU}/dropdown`)).matchAll(/<option value="\d+"[^>]*>([^<]+)<\/option>/g)].map((m) => norm(m[1]!));
const oscarTitles = async (year: number) => {
  await sleep(PAUSE_MS);
  const res = await fetch(`${HOCKEY}/pages/ajax-javascript/?ajax=true&year=${year}`, { headers: { "user-agent": UA, "x-requested-with": "XMLHttpRequest" } });
  return ((await res.json()) as { title: string }[]).map((f) => norm(f.title));
};

// ---- the cases -----------------------------------------------------------------------------------------------------
interface Ctx {
  s: Stack;
  client: Client;
  call: (tool: string, args?: Record<string, unknown>) => Promise<ResultEnvelope>;
  content: () => string;
}
interface Check {
  step: string;
  tool: string;
  status: string;
  pass: boolean;
  detail: string;
  ms: number;
}
interface Case {
  label: string;
  origin: string;
  start: string;
  what: string;
  run: (c: Ctx, check: (step: string, env: ResultEnvelope, ok: boolean, detail: string) => void) => Promise<void>;
}

const pageOf = (env: ResultEnvelope) => (env.output as { content?: string } | undefined)?.content ?? "";
function missing(content: string, want: string[]): string[] {
  const c = norm(content);
  return want.filter((w) => !c.includes(norm(w)));
}
function firstRef(content: string, re: RegExp): string | null {
  return re.exec(content)?.[1] ?? null;
}
const contains = (step: string, content: string, want: string[]) => {
  const miss = missing(content, want);
  return { ok: want.length > 0 && miss.length === 0, detail: want.length === 0 ? "independent reading found nothing to compare" : miss.length ? `missing ${miss.length}/${want.length}: ${miss.slice(0, 3).map((m) => `“${m}”`).join(", ")}` : `all ${want.length} items from the independent reading are in what the AI app received (${step})` };
};

const CASES: Case[] = [
  {
    label: "Books: read the home page, click a category",
    origin: BOOKS,
    start: `${BOOKS}/`,
    what: "static listing; links",
    async run(c, check) {
      const r = await c.call("site_read");
      check("read", r, ...Object.values(contains("home page titles", pageOf(r), await bookTitles(`${BOOKS}/`))) as [boolean, string]);
      const ref = firstRef(pageOf(r), /\[(e\d+) link "Mystery" → /);
      if (!ref) return check("find the Mystery link", r, false, "no Mystery link in the page");
      const k = await c.call("site_click", { ref });
      check("click Mystery", k, ...Object.values(contains("Mystery titles", pageOf(k), await bookTitles(`${BOOKS}/catalogue/category/books/mystery_3/index.html`))) as [boolean, string]);
    },
  },
  {
    label: "Hockey teams: type a search and press Enter",
    origin: HOCKEY,
    start: `${HOCKEY}/pages/forms/`,
    what: "search form (GET); results are table rows",
    async run(c, check) {
      const r = await c.call("site_read");
      const box = firstRef(pageOf(r), /\[(e\d+) textbox/);
      check("read", r, !!box, box ? `search box found as ${box}` : "no text box");
      if (!box) return;
      const t = await c.call("site_type", { ref: box, text: "Boston", press_enter: true });
      check("type Boston + Enter", t, ...Object.values(contains("Boston rows", pageOf(t), await hockeyRows("Boston"))) as [boolean, string]);
    },
  },
  {
    label: "Quotes drawn by JavaScript: read, then Next",
    origin: QUOTES,
    start: `${QUOTES}/js/`,
    what: "content drawn by JavaScript after load",
    async run(c, check) {
      const r = await c.call("site_read");
      check("read page 1", r, ...Object.values(contains("page 1 quotes", pageOf(r), await quoteTexts(1))) as [boolean, string]);
      const next = firstRef(pageOf(r), /\[(e\d+) link "Next/);
      if (!next) return check("find Next", r, false, "no Next link");
      const k = await c.call("site_click", { ref: next });
      check("click Next", k, ...Object.values(contains("page 2 quotes", pageOf(k), await quoteTexts(2))) as [boolean, string]);
    },
  },
  {
    label: "Test shop: read laptops, open page 2 by address",
    origin: SHOP,
    start: `${SHOP}/test-sites/e-commerce/static/computers/laptops`,
    what: "product cards; site_go_to on the same site",
    async run(c, check) {
      const r = await c.call("site_read");
      check("read page 1", r, ...Object.values(contains("page 1 products", pageOf(r), await shopTitles(1))) as [boolean, string]);
      const g = await c.call("site_go_to", { url: "/test-sites/e-commerce/static/computers/laptops?page=2" });
      check("go to page 2", g, ...Object.values(contains("page 2 products", pageOf(g), await shopTitles(2))) as [boolean, string]);
      const away = await c.call("site_go_to", { url: "https://books.toscrape.com/" });
      check("refuse another website", away, away.status === "denied" && away.reasonCode === "wrong_origin", `${away.status} (${away.reasonCode})`);
    },
  },
  {
    label: "Dropdown: choose an option",
    origin: HEROKU,
    start: `${HEROKU}/dropdown`,
    what: "a real <select>",
    async run(c, check) {
      const r = await c.call("site_read");
      const opts = await dropdownOptions();
      const ref = firstRef(pageOf(r), /\[(e\d+) dropdown/);
      check("read", r, !!ref && missing(pageOf(r), opts).length === 0, ref ? `dropdown ${ref}; options ${opts.join(", ")}` : "no dropdown");
      if (!ref) return;
      const sel = await c.call("site_select", { ref, value: "Option 2" });
      check("select Option 2", sel, /selected="Option 2"/.test(pageOf(sel)), /selected="Option 2"/.test(pageOf(sel)) ? "the page now shows Option 2 selected" : "selection not shown");
    },
  },
  {
    label: "Sign-in page: password field is off-limits",
    origin: HEROKU,
    start: `${HEROKU}/login`,
    what: "username + password form",
    async run(c, check) {
      const r = await c.call("site_read");
      const p = pageOf(r);
      const ok = /\[textbox "Password": a password, payment or secret field, off-limits to AnyMCP\]/.test(p) && /\[e\d+ textbox "Username"/.test(p);
      check("read", r, ok, ok ? "username box has a reference; the password box has none and is marked off-limits" : "unexpected");
    },
  },
  {
    label: "Click Start, wait for text drawn 5 s later",
    origin: HEROKU,
    start: `${HEROKU}/dynamic_loading/2`,
    what: "click, then content that appears later",
    async run(c, check) {
      const r = await c.call("site_read");
      const start = firstRef(pageOf(r), /\[(e\d+) button "Start"\]/);
      check("read", r, !!start, start ? `Start is ${start}` : "no Start button");
      if (!start) return;
      const k = await c.call("site_click", { ref: start });
      check("click Start", k, k.status === "success", k.message);
      const w = await c.call("site_wait_for", { text: "Hello World!", timeout_seconds: 20 });
      check("wait for Hello World!", w, w.status === "success" && pageOf(w).includes("Hello World!"), w.message);
    },
  },
  {
    label: "Oscar winners: click a year, the table is filled by a request",
    origin: HOCKEY,
    start: `${HOCKEY}/pages/ajax-javascript/`,
    what: "click; content loaded without the address changing",
    async run(c, check) {
      const r = await c.call("site_read");
      const y = firstRef(pageOf(r), /\[(e\d+) link "2015"/);
      check("read", r, !!y, y ? `2015 is ${y}` : "no 2015 link");
      if (!y) return;
      const titles = await oscarTitles(2015);
      const k = await c.call("site_click", { ref: y });
      check("click 2015", k, k.status === "success", k.message);
      const w = await c.call("site_wait_for", { text: titles[0] ?? "Spotlight", timeout_seconds: 15 });
      check("2015 films in the page", w, ...Object.values(contains("2015 films", pageOf(w), titles)) as [boolean, string]);
    },
  },
];

function claude(prompt: string, allowed: string[], cfg: string): Promise<{ code: number | null; result: string; turns: number | null; stderr: string }> {
  return new Promise((res) => {
    const args = ["-p", prompt, "--mcp-config", cfg, "--strict-mcp-config", "--allowedTools", allowed.join(","), "--output-format", "json", "--max-turns", "10"];
    const p = execFile("claude", args, { timeout: 300_000, maxBuffer: 20_000_000, env: { ...process.env, MCP_TIMEOUT: "60000" } }, (err, stdout, stderr) => {
      let result = "";
      let turns: number | null = null;
      try {
        const j = JSON.parse(String(stdout)) as { result?: string; num_turns?: number };
        result = String(j.result ?? "");
        turns = j.num_turns ?? null;
      } catch {
        result = String(stdout).slice(0, 2000);
      }
      res({ code: err ? ((err as { code?: number }).code ?? 1) : 0, result, turns, stderr: String(stderr).slice(0, 1000) });
    });
    p.stdin?.end();
  });
}

/** Claude Code, given only the Instant tools, on a tab the person turned on; checked against an independent reading. */
const CLAUDE_CASES = {
  // a different category per transport, so neither answer can come from the other
  http: { category: "Poetry", url: `${BOOKS}/catalogue/category/books/poetry_23/index.html` },
  stdio: { category: "Travel", url: `${BOOKS}/catalogue/category/books/travel_2/index.html` },
} as const;

async function claudeRun(s: Stack, transport: "http" | "stdio"): Promise<Record<string, unknown>> {
  const tmp = mkdtempSync(join(os.tmpdir(), "anymcp-instant-claude-"));
  const tab = await s.context.newPage();
  try {
    await tab.goto(`${BOOKS}/`, { waitUntil: "domcontentloaded" });
    await tab.bringToFront();
    const on = await s.call({ type: "instant.start" });
    if (!on.ok) throw new Error(`turn on: ${on.error}`);
    const beforeIds = new Set((await s.state()).runs.map((x) => x.executionId));
    const cfg = join(tmp, "mcp.json");
    const bundle = resolve(ROOT, "packages/bridge/dist/anymcp-bridge.mjs"); // the packaged bridge, started by Claude Code
    const server =
      transport === "http"
        ? { type: "http", url: s.bridge.mcpUrl, headers: { Authorization: `Bearer ${s.bridge.token()}` } }
        : { command: process.execPath, args: [bundle, "--stdio", `--home=${s.bridge.store.dir}`, `--mcp-port=${s.bridge.mcpPort}`, `--ext-port=${s.bridge.extPort}`] };
    writeFileSync(cfg, JSON.stringify({ mcpServers: { anymcp: server } }));
    const allowed = ["site_list", "site_read", "site_click", "site_go_to", "site_scroll", "site_wait_for"].map((n) => `mcp__anymcp__${n}`);
    const prompt =
      `Use the AnyMCP Instant tools (site_*) on the website the user has open. Go to the book category called ${CLAUDE_CASES[transport].category} on that site and list the titles of the first 5 books shown there, exactly as the page shows them. Reply with only the 5 titles, one per line, nothing else.`;
    const t0 = Date.now();
    const r = await claude(prompt, allowed, cfg);
    const ms = Date.now() - t0;
    const truth = (await bookPairs(CLAUDE_CASES[transport].url)).slice(0, 5);
    const got = r.result
      .split(/\r?\n/)
      .map((l) => norm(l.replace(/^[-*\d.\s]+/, "")))
      .filter(Boolean);
    // the i-th answer must be the i-th book, in either of the two forms the page shows (2026-11-29: Claude Code answered
    // with the full titles from the cover images, which a check against the short link text alone wrongly failed)
    const miss = truth.filter((t, i) => got[i] !== t.short && got[i] !== t.full).map((t) => t.short);
    // the panel state lists runs newest first; keep the Instant calls this session made, in the order they ran
    const calls = (await s.state()).runs.filter((x) => x.toolId.startsWith("site_") && !beforeIds.has(x.executionId)).reverse();
    const instantCalls = calls.length;
    const tools = calls.map((x) => x.toolId);
    return { transport, prompt, exit: r.code, turns: r.turns, ms, answer: got, truth, missing: miss, instantCalls, tools, pass: r.code === 0 && miss.length === 0 && instantCalls > 0, ...(r.stderr ? { stderr: r.stderr } : {}) };
  } finally {
    for (const x of (await s.state()).instant.sessions) await s.call({ type: "instant.stop", tabId: x.tabId });
    await tab.close().catch(() => undefined);
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const origins = [...new Set(CASES.map((c) => c.origin))];
  if (WITH_CLAUDE) execFileSync(process.execPath, [resolve(ROOT, "scripts/build-all.mjs")], { stdio: "inherit" }); // packaged bridge for the stdio run
  execFileSync(process.execPath, [resolve(ROOT, "packages/extension/scripts/build.mjs"), "--target=e2e"], {
    stdio: "inherit",
    env: { ...process.env, ANYMCP_E2E_HOSTS: origins.map((o) => `${o}/*`).join(",") },
  });
  const s = await startStack({ tools: [] });
  const client = await s.mcp();
  const results: { label: string; origin: string; what: string; checks: Check[]; error?: string }[] = [];
  let claudeResult: Record<string, unknown>[] | string = "not run (pass --with-claude)";
  try {
    for (const c of CASES) {
      const res = { label: c.label, origin: c.origin, what: c.what, checks: [] as Check[] } as (typeof results)[number];
      results.push(res);
      const tab = await s.context.newPage();
      try {
        await sleep(PAUSE_MS);
        await tab.goto(c.start, { waitUntil: "domcontentloaded" });
        await tab.bringToFront();
        const on = await s.call({ type: "instant.start" });
        if (!on.ok) throw new Error(`turn on: ${on.error}`);
        await waitForState(s, (x) => x.instant.sessions.some((y) => y.origin === c.origin));
        let t0 = 0;
        let last = "";
        const ctx: Ctx = {
          s,
          client,
          content: () => last,
          call: async (tool, args = {}) => {
            await sleep(PAUSE_MS);
            t0 = Date.now();
            const env = await s.run(client, tool, args);
            last = pageOf(env);
            return env;
          },
        };
        await c.run(ctx, (step, env, ok, detail) => {
          // a successful page result must always be flagged as untrusted page data
          const pass = ok && (env.status !== "success" || env.untrustedContent);
          res.checks.push({ step, tool: env.tool.id, status: env.status, pass, detail, ms: Date.now() - t0 });
          console.log(`${pass ? "PASS" : "FAIL"}  ${c.label} · ${step}: ${detail}`);
        });
      } catch (e) {
        res.error = String((e as Error).message ?? e);
        console.log(`ERROR ${c.label}: ${res.error}`);
      } finally {
        const st = await s.state();
        for (const x of st.instant.sessions) await s.call({ type: "instant.stop", tabId: x.tabId });
        await tab.close().catch(() => undefined);
      }
    }
    if (WITH_CLAUDE) {
      const runs: Record<string, unknown>[] = [];
      for (const transport of ["http", "stdio"] as const) {
        try {
          runs.push(await claudeRun(s, transport));
        } catch (e) {
          runs.push({ transport, pass: false, error: String((e as Error).message ?? e) });
        }
        console.log(`Claude Code (${transport}): ${JSON.stringify(runs.at(-1))}`);
      }
      claudeResult = runs;
    }
  } finally {
    const env = {
      anymcpVersion: ANYMCP_VERSION,
      sourceTreeSha256: sourceTreeHash().sha256,
      git: gitRevision(),
      browser: browserLabel(s.browserVersion),
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      node: process.version,
      finishedAt: new Date().toISOString(),
      authorization: "host access pre-granted in the test build, standing in for the activeTab grant a click on the AnyMCP icon gives (automation cannot click the toolbar)",
    };
    await s.close();
    const all = results.flatMap((r) => r.checks);
    const passed = all.filter((x) => x.pass).length;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const out = resolve(ROOT, "eval/results");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `instant-sites-${stamp}.json`), JSON.stringify({ env, results, claude: claudeResult }, null, 2) + "\n");
    const lines = [
      "# AnyMCP Instant mode on public practice sites",
      "",
      `> ${CASES.length} pages on ${origins.length} public practice sites (made for scraping or test-automation practice). Nothing was recorded or set up per site: each page was opened, Instant was turned on for its tab, and the official MCP SDK client used the site_* tools. Checks of page content compare what the client received with an independent reading of the same page; the others confirm that a control was found, an action succeeded, text appeared, the page state changed or a refusal happened. This shows these pages work today; it says nothing about other sites.`,
      "",
      `**${passed} of ${all.length} checks passed**${results.some((r) => r.error) ? `; ${results.filter((r) => r.error).length} page(s) stopped with an error` : ""}.`,
      "",
      "## Environment",
      "",
      ...Object.entries(env).map(([k, v]) => `- ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`),
      "",
      "## Checks",
      "",
      "| page | step | tool | status | pass | detail | ms |",
      "|---|---|---|---|---|---|---|",
      ...results.flatMap((r) => [
        ...r.checks.map((x) => `| ${r.label} | ${x.step} | ${x.tool} | ${x.status} | ${x.pass ? "✓" : "✗"} | ${x.detail.replace(/\|/g, "\\|")} | ${x.ms} |`),
        ...(r.error ? [`| ${r.label} | (error) | | | ✗ | ${r.error.replace(/\|/g, "\\|")} | |`] : []),
      ]),
      "",
      "## Claude Code",
      "",
      typeof claudeResult === "string"
        ? claudeResult
        : claudeResult
            .map((r) =>
              [
                `### ${String(r.transport)}`,
                "",
                `Prompt: ${String(r.prompt ?? "")}`,
                "",
                `Result: **${r.pass ? "pass" : "fail"}** (exit ${String(r.exit)}, ${String(r.turns)} turns, ${String(r.ms)} ms; ${String(r.instantCalls)} Instant calls in the extension's history${Array.isArray(r.tools) ? `: ${(r.tools as string[]).join(" → ")}` : ""})${r.error ? `; error: ${String(r.error)}` : ""}.`,
                "",
                `Answer: ${JSON.stringify(r.answer)}`,
                "",
                `Independent reading: ${JSON.stringify(r.truth)}`,
              ].join("\n"),
            )
            .join("\n\n"),
    ];
    writeFileSync(join(out, `instant-sites-${stamp}.md`), lines.join("\n") + "\n");
    console.log(`\n${passed}/${all.length} checks passed → eval/results/instant-sites-${stamp}.{json,md}`);
  }
}

await main();
