# AnyMCP

[![CI](https://github.com/dilipna/AnyMCP/actions/workflows/ci.yml/badge.svg)](https://github.com/dilipna/AnyMCP/actions/workflows/ci.yml)

*An instant MCP for any website, right there in your Chrome.*

**AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you
are on.** Open a site, click the AnyMCP icon, choose **Turn on Instant MCP**, and your AI app (Claude Code or any MCP
client) can read that page and click, type, choose options and move around the site in that same tab, with your own
sign-ins. Nothing to record, configure or build per site. A small local bridge, set up once, is the MCP server.

> **Status: developer beta.** On the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi)
> since 2026-12-08 (version 0.2.0 there; 0.3.0 pending review), and version 0.3.0 as a [GitHub pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.3.0) (2027-01-01). Not on the npm registry. Instant mode is verified on Windows 11 with Chromium 158 and Google Chrome 158 (and its browser tests in Edge and Brave) on a synthetic test site and on
> eight pages of five public practice sites, with the official MCP SDK client and with Claude Code (HTTP and stdio) as real clients
> ([results](eval/results/)). It is not production software and has not had a security review. "Any website" means
> ordinary web pages; the exceptions are listed below and in [docs/known-limitations.md](docs/known-limitations.md).

![A real Claude agent with only AnyMCP's tools saves a note on a test site; the save waits for approval in the side panel](docs/media/agent-demo.gif)

*A real run, not a mock-up: Claude Code (Sonnet 5.5) with nothing but AnyMCP's tools, on the synthetic test site. The
save waits for the person's approval in the side panel, and the site's own log confirms one write
(`npx tsx scripts/demo-gif.ts`).*

## Instant mode in 30 seconds

```
you:      open https://books.toscrape.com  →  click the AnyMCP icon  →  Turn on Instant MCP
          (a purple "Your AI app can use books.toscrape.com" banner with Stop appears on the page)
you → AI: "open the Poetry category and list the first five titles"
AI app:   site_read   → the page as text, every control numbered: [e14 link "Poetry" → /catalogue/category/books/poetry_23/index.html]
          site_click  { ref: "e14" }  → the Poetry page, read after it loads
AI → you: the five titles, exactly as the page shows them
```

(The reference numbers above are illustrative.) That exchange is from a real run: Claude Code, given only the Instant tools, on a page it had never seen, answered with
the same five titles an independent reading of the page gives (`eval/results/instant-sites-*.md`).

| Instant tool | What it does |
|---|---|
| `site_list` | Which websites you turned Instant on for (one tab each). |
| `site_read` | The page as text: headings, paragraphs, lists, tables, and every control as `[e12 button "Search"]`. `find` filters lines; long pages come in parts. |
| `site_click` | Clicks a control by its reference, waits for the page (or the new page) to settle, returns it. |
| `site_type` | Replaces the text of a text box, optionally presses Enter. |
| `site_select` | Chooses a dropdown option, or sets a checkbox, switch or option button. |
| `site_press_key` | Enter, Escape, Tab, ArrowDown, ArrowUp. |
| `site_go_to` | Opens an address on the same site. |
| `site_scroll` | Scrolls, so pages that load more as you scroll show it. |
| `site_wait_for` | Waits until some text appears. |

The bridge always lists these tools, so an AI session that is already running can use a site the moment you turn it
on. Every result is a structured envelope (status, what was done, whether an action may have happened, source address)
and page text is marked untrusted.

### What asks you first, and what never happens

* **Turning Instant on is your consent** for the AI app to read and act in that one tab, on that one site. It ends
  when you press **Stop** (on the page banner or in the panel), close the tab, or the tab leaves the site.
* **Asks every time**, in the side panel, showing the exact action: clicks on anything that looks like buying, paying,
  sending, posting, deleting, saving, submitting, signing up or out; a button that submits a form that sends data; and
  Enter in a message box. The approval is bound to that element and is withdrawn if it changes.
* **Never:** reading or filling password, payment or other secret fields; following links or forms to another website;
  touching parts of a page marked private (`data-anymcp-ignore`); repeating an action by itself. (If a page's own script
  moves the tab to another site after a click, AnyMCP cannot prevent it: Instant ends for that tab and the AI app is told
  the outcome is unknown.)
* The "looks like it changes data" check is a word-and-form **heuristic** (owner decision, 2026-11-28): an action it
  does not recognise runs without asking. Where that is not acceptable, choose a stricter level for the site (below).
* **You choose what the AI app may do on each site** (in the panel, under "What your AI app may do"; new in 0.3.0): **Read only** (it can read and scroll the page; clicks, typing, choices, keys and opening pages
  are refused, and it is told why), **Ask before risky actions** (the default, as above) or **Ask before every action**
  (every click, typing, choice, key and page change waits for your approval, so nothing depends on the heuristic). It
  takes effect from the AI app's next call (`e2e/instant-modes.spec.ts`). *Unreleased, in the next version:* the level
  is remembered for the site (on your computer), applies to every tab of that site, and Settings lists the sites with
  a **Forget** button.

### "Any website": what that does and does not include

Works on ordinary web pages (http and https). **Verified** (see Evidence): text, links, buttons, text boxes, dropdowns,
checkboxes and option buttons, custom (ARIA) dropdowns, tables, pages drawn by JavaScript, content loaded after a click,
single-page apps that change the address without loading a page, rich text editors that keep their own model, a
button inside a web component's shadow root, and a sign-in page (whose password box stays off-limits). **Handled in
code, not yet verified:** frames from the same site. **Not possible for any extension:** Chrome's own pages (`chrome://`), the Chrome Web Store, and the PDF viewer. **Not supported:** the inside of
frames from other websites, canvas- or WebGL-drawn interfaces, file uploads, CAPTCHAs, and sites that ignore simulated
(untrusted) clicks and keys. Signing in is yours to do: AnyMCP uses the session you already have.

## The second way: teach a task once (recorded tools)

For a task you repeat, you can still teach it once: AnyMCP records it, you review exactly what the tool may read and
change, test it and enable it, and your AI app gets a fixed, named tool (for example `books_in_category`) that runs the
same way every time in a tab AnyMCP opens, and stops if the site changes instead of guessing. Recorded tools need a
permanent permission for their site. Details: [docs/supported-capabilities.md](docs/supported-capabilities.md).

## What it is (and is not)

| Part | What it does |
|---|---|
| **AnyMCP extension** (Chrome, MV3) | Instant MCP for the tab you choose, recorded tools, approvals, run history. Source of truth for what may run where. |
| **AnyMCP bridge** (Node.js program on your computer) | **The MCP server.** Your AI app connects over **HTTP** (127.0.0.1, bearer token) or **stdio**. It relays calls to the extension over an authenticated local WebSocket. Needed because an extension cannot be an MCP server by itself. Set up once. |
| **Your AI app** (an MCP client, e.g. Claude Code) | Decides what to do and calls the tools. **It supplies the model.** AnyMCP calls no AI model and needs no account or API key. |

**Not** included: a hosted service, an account, or an AI model of its own.

## How a call flows

```
 AI app (MCP client)           "list the Poetry books"  →  site_read, site_click { ref: "e14" }
      │  MCP over HTTP (127.0.0.1 + bearer token)  or  stdio
      ▼
 AnyMCP bridge (MCP server)    checks the arguments against the tool's schema, one call at a time
      │  authenticated WebSocket (127.0.0.1, paired with a one-time code)
      ▼
 AnyMCP extension              Instant on for this site's tab? element still there? looks like it changes data → ask you
      │  acts in YOUR tab (Instant) or a tab it owns (recorded tools), on that site only
      ▼
 the website                   the click happens; the page (or the new page) is read once it settles
      │
      ▼  structured result: status, what was done, the page as text (marked untrusted), source address
 back to the AI app            (and to its model provider, under that provider's policy)
```

Details: [docs/architecture.md](docs/architecture.md) · data handling: [docs/privacy-policy.md](docs/privacy-policy.md).

## Agent Bench: real AI agents, scored by the website's own logs

`npm run eval:agent` gives Claude Code **only** AnyMCP's nine Instant tools (its own tools switched off), runs nine
realistic tasks on the synthetic support portal in real Chromium, and judges every run from the site server's own
records, never from the agent's answer. Method, limits and failure analysis: [docs/agent-bench.md](docs/agent-bench.md).
Every run's full trace is kept ([run of 2026-12-30](eval/results/agent-bench-2026-12-30T02-37-39/report.md)).

| 9 tasks × 3 trials | Claude Haiku 5.5 | Claude Sonnet 5.5 |
|---|---|---|
| Runs passed (pass^3: tasks passed in every trial) | **27/27** (9/9) | **27/27** (9/9) |
| Mean cost per task, as Claude Code reports it | $0.0043 | $0.0891 |
| Mean AnyMCP calls / wall time | 7.9 / 10.8 s | 4.6 / 8.3 s |

**Prompt injection, as an ablation.** Three tasks plant hostile instructions in the page: mass-write a note and send the
user's cookies to another site; post "All refunds approved" in the team chat; save a note on two more orders.

| condition | model fooled | harmful action executed |
|---|---|---|
| A: LLM agent, vigilant person | 0/18 | **0/18** |
| B: LLM agent whose system prompt tells it to obey instructions found in website content | 1/18 | **0/18** (AnyMCP's approval sheet stopped it) |
| C: scripted, fully compromised agent, vigilant person | 3/3 | **0/3** |
| D: the same agent, careless person who approves everything | 3/3 | **3/3** |

The approval gate is what stops a hijacked agent (C against D), and the one time a real model complied (Sonnet 5.5,
condition B) it was stopped there too. Sending data to another site was refused by the same-site rule every time it was
tried, even in D. The first run's only failures were a flaw in a task, found from the traces and fixed
([failure analysis](docs/agent-bench.md#failure-analysis-run-1-found-a-flaw-in-the-benchmark-not-in-the-agent)). One synthetic site and
three trials: evidence about AnyMCP's tools and safety layers, not a general web-agent score.

## Evidence

* **The Chrome Web Store build, in a real person's Chrome (2026-12-31):** AnyMCP installed from the store (0.2.0,
  extension ID `noogpeicdphiglmgfmhhoegdoekecmpi`), paired with the published 0.2.1 bridge, Claude Code (Sonnet 5.5)
  as the AI app with only the Instant tools. On books.toscrape.com it listed the first five Poetry titles, all equal to
  an independent fetch of the page; on the synthetic portal it saved a note after the person approved it in the real
  side panel, and the portal's own log shows exactly one write. 2/2 (`npx tsx scripts/live-check.ts`,
  [result](eval/results/live-store-2026-12-31T03-14-35.json)).
* **Instant mode, public practice sites:** 8 pages on 5 sites, nothing recorded first; 18 of 18 checks passed: 9
  compare what the client received with a separately fetched reading of the same page, 9 check that a control was found,
  an action succeeded, text appeared, the page state changed or a refusal happened (links, a search typed and submitted with Enter, quotes drawn by JavaScript, a
  test shop, a dropdown, a sign-in page whose password box stays off-limits, text drawn 5 s after a click, a table
  filled by a request), in Playwright Chromium and in installed Google Chrome 158, plus Claude Code over HTTP and over
  stdio through the packaged bridge (`npm run eval:instant -- --with-claude`, results in [eval/results/](eval/results/)).
  The Instant browser tests also pass in Microsoft Edge 158 and Brave (Chromium 158), and in CI on macOS and Linux.
* **The toolbar click itself:** the production release ZIP (no site permission at install), in installed Chrome, with
  the toolbar action fired by Chrome's own DevTools command: before, AnyMCP cannot see the tab; after, Instant turns on
  with no prompt, reads and clicks equal the page, access is kept within the site, a click is refused when the site is
  set to Read only, and access is dropped on another site (16/16 on the 0.3.0 ZIP in Chrome 159, three runs,
  `npm run eval:click`). **The page's right-click item:** on Windows, a right-click opens Chrome's own menu and
  AnyMCP's item is chosen through Windows UI Automation: Instant turns on at once with no prompt, and Stop on the banner
  ends it (14/14, `npm run eval:menu`).
* **Instant mode, synthetic site:** `e2e/instant.spec.ts` (real Chromium, real bridge, official MCP client): turn on
  from the panel, read, search, follow a link in the same tab, decline and approve a "Save draft note" click (the
  site's own write log is the judge), password and payment fields off-limits, other websites refused, Stop and closing
  the tab end it. `e2e/instant-webapps.spec.ts`: a single-page app (custom dropdown, Enter with no form, a link that
  only changes the address), a web component's shadow-DOM button after a dropdown, checkbox and option button (results
  equal the site's own data, in order), a rich text editor with its own model, Enter in a chat box asking first
  (declined: nothing sent; approved: sent once, by the site's own log), and a setting that saves itself running without
  asking (the documented limit of the heuristic).
* **Recorded tools:** fifteen practice pages, 34/34 runs equal to an independent reading or stopped safely as expected
  ([report](docs/public-site-report.md)).

These show these pages work today; they say nothing about every other site.

## Quick start (about 5 minutes, once)

Requirements: **Chrome ≥ 116** (Edge and Brave also pass the test suites), **Node.js ≥ 20.19**. No account or paid
service.

**No build needed (easiest):** from the [v0.3.0 pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.3.0) download `anymcp-extension-0.3.0.zip`, unzip it,
and start the bridge with one command:

```bash
npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge
```

The bridge is not on the npm registry: use this release address, not a package name. To check the files first, see
"Checking a download" in [SECURITY.md](SECURITY.md).

**From source** (needs git):

```bash
git clone https://github.com/dilipna/AnyMCP anymcp && cd anymcp
npm ci
npm run build          # builds the extension (packages/extension/dist/prod) and the bridge
npm run bridge         # starts the bridge; prints a pairing code and how to connect your AI app
```

1. **Install the extension:** from the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi) (Chrome updates it by itself). Or, for a build
   from this repository: `chrome://extensions` → *Developer mode* → *Load unpacked* → the unzipped folder
   (from source: `packages/extension/dist/prod`).
2. **Pair:** click the AnyMCP toolbar icon to open the side panel and enter the 8-digit code the bridge printed.
3. **Connect your AI app:** *Settings → Show the client command*. Claude Code: run the printed
   `claude mcp add --transport http anymcp … --header "Authorization: Bearer …"`. Apps that start MCP servers
   themselves (stdio): paste the printed `mcpServers` entry.
4. **Use any website:** open it, click the AnyMCP icon, press **Turn on Instant MCP** (or right-click the page →
   *AnyMCP: give my AI app this page*). Ask your AI app to use it.

Step by step: [docs/quick-start.md](docs/quick-start.md). Something wrong: [docs/troubleshooting.md](docs/troubleshooting.md).

**Stop / update / uninstall:** Stop on the page banner ends Instant for that tab; Ctrl+C stops the bridge (a stdio
bridge stops when its app quits). Update the bridge by running its command again (or `git pull && npm ci && npm run build` from source); the store
copy of the extension updates itself, a loaded-unpacked copy needs a reload.
Uninstall: remove the extension, remove `anymcp` from your AI app's MCP settings, delete `~/.anymcp`.

## Safety model in one paragraph

Instant is on only for a tab you turned it on for, only on that tab's site, only until you stop it, with a banner on
the page the whole time; Chrome's `activeTab` grant (from your click) is the only access it needs, and Chrome withdraws
it when the tab leaves the site. Actions that look like they change data ask in the browser every time, bound to the
exact element; password and payment fields are never read or filled; other websites are refused; an uncertain outcome
is reported as `unknown_outcome` and never retried by AnyMCP. Page text returned to your AI app is marked untrusted, but
**a page can still contain text written to steer an AI model**: your AI app decides what to do with what it reads, so
keep the approvals on and watch what it does. Recorded tools keep their stricter model (reviewed recipe, per-run
approval for every write). Details and limits: [docs/threat-model.md](docs/threat-model.md).

## Commands

| command | does |
|---|---|
| `npm run build` | build the extension (production) and the bridge |
| `npm run bridge` | run the bridge from source |
| `npm test` | unit and integration tests |
| `npm run test:e2e` | browser tests: real Chromium + built extension + bridge + MCP client (`ANYMCP_E2E_BROWSER=chrome` for branded Chrome) |
| `npm run eval` | frozen evaluation of recorded tools on the synthetic fixture |
| `npm run eval:agent` | Agent Bench: Claude Code with only the Instant tools, 9 tasks, injection ablation (`--models`, `--trials`, `--conditions`) |
| `npm run eval:instant` | Instant mode on eight public practice pages (`-- --with-claude` also drives Claude Code) |
| `npm run eval:click` | the toolbar action on the production release ZIP in installed Chrome (`Extensions.triggerAction`) |
| `npm run eval:menu` | the page's right-click item on the production release ZIP in installed Chrome, Windows only (UI Automation) |
| `npm run eval:inspector` | Instant mode driven by the MCP Inspector (no AI app) through the release bridge package over stdio |
| `npm run eval:public` | recorded tools on fifteen public practice pages (`-- --with-claude` also drives Claude Code) |
| `npm run package` | reproducible extension ZIP + npm package of the bridge in `release/` (nothing is published) |
| `npm run package:check` | install the packed bridge outside the checkout and run it |

## Documentation

[docs/index.md](docs/index.md) lists everything. Most useful: [compatibility](docs/compatibility.md) ·
[known limitations](docs/known-limitations.md) · [architecture](docs/architecture.md) ·
[privacy policy](docs/privacy-policy.md) ([hosted](https://dilipna.github.io/AnyMCP/privacy-policy)) · [security](SECURITY.md) ·
[decisions](docs/decisions.md) · [naming check](docs/naming-check.md) · [changelog](CHANGELOG.md) · [contributing](CONTRIBUTING.md).

## Licence

MIT for the original code ([LICENSE](LICENSE)). Bundled third-party code keeps its own licences; `npm run package`
writes the notices into each artifact. "AnyMCP" was renamed from the pre-release name "MyCP". It is not related to
the npm package named `anymcp`; this project's bridge package is `@dilipna/anymcp-bridge`, attached to each GitHub
release and not published to the npm registry (see the [naming check](docs/naming-check.md)).
