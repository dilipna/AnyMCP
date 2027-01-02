# Changelog

Versions follow [semantic versioning](https://semver.org) once a version is published. Changes that affect what
data AnyMCP handles or where it goes are marked **Data**, as the [privacy policy](docs/privacy-policy.md) promises.

## Unreleased

* **Data · New: the Instant level is remembered per site.** Choosing **Read only** or **Ask before every action** for a
  site now keeps that site's address and the level in Chrome's local extension storage, and Instant starts at it the
  next time (before, every start was the default). Choosing the default again deletes the entry, so the default is
  never stored; a damaged stored value is ignored. A change applies to every tab Instant is on for on that site. Settings
  → **Instant levels you chose** lists them with **Forget** (it does not loosen a tab that is on right now). Privacy
  policy updated ("from the version after 0.3.0"; its effective date changes when that version is released). Decision
  D18 amended. Tests: `e2e/instant-modes.spec.ts` 7 (3 new: remembered across a restart of Instant, a second tab of
  the same site, Forget), 5 new unit tests.
* **Accessibility scan now covers Instant:** `e2e/a11y.spec.ts` scans the Instant card with the level picker and the
  remembered note, and the Settings list, in light and dark (the 0.3.0 picker was not covered by the axe scans before).
  Pass. axe cannot measure text on gradient backgrounds (the Instant card's), so those pairs were checked by hand.

## 0.3.0 — 2027-01-01 (developer beta, GitHub pre-release; store update)

* **Published** as a [GitHub pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.3.0) from 72dc408: the 7 files
  byte-identical to a clean build in the dry run and on publication, attestations signed (Rekor 4693053561); downloads,
  `gh attestation verify`, tamper rejection and `npx` from the release address with an empty cache checked; the store
  reviewer path (`eval:inspector`) 5/5 on the release. The store upload is the owner's step.

* **New: choose what the AI app may do on each site** (decision D18). The panel's "This site" card offers **Read
  only**, **Ask before risky actions** (the default, unchanged) and **Ask before every action**. Read only refuses
  clicks, typing, choices, keys and opening pages before the page is touched (`denied` / `tool_disabled`, so the AI
  app is told to ask the person); every-action asks in the panel for each of them, including same-site page changes.
  The page banner says "read only" when it is; `site_list` names each site's level. No protocol change; works with
  the 0.2.x bridge. Tests: `e2e/instant-modes.spec.ts` (4), unit tests for sessions saved by 0.2.x.
* **New look:** the side panel takes the icon's colours ("midnight violet"): a violet-to-navy header with the logo and
  a gold line, pill-shaped tabs, rounded cards with depth, violet gradient buttons, and a violet-to-gold strip on the
  site Instant is on for. Light and dark themes; every text colour pair still meets WCAG AA.

* **Security (bridge):** `ws` 8.23.4, fixing four denial-of-service advisories in 8.23.3 and older
  ([GHSA-rx28-c24h-x234](https://github.com/advisories/GHSA-rx28-c24h-x234), [GHSA-w7p6-25gg-jppr](https://github.com/advisories/GHSA-w7p6-25gg-jppr),
  [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w), [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)),
  and `hono` 4.13.28 ([GHSA-fchq-xxfc-3c5m](https://github.com/advisories/GHSA-fchq-xxfc-3c5m), in an AWS Lambda adapter the bridge does not use).
  The bridge listens on 127.0.0.1 only, but a local program could reach its WebSocket before pairing. `npm audit`: 0.
  The extension ZIP is unchanged by this; permissions are the same as 0.2.1 (`permissions-summary.json` identical).
* **Store images and demo in the new look:** the five screenshots and the promo tile use the panel's violet theme;
  screenshot 05 now shows the per-site levels (`scripts/screenshots.ts` shot 16). The README demo was re-recorded from
  a new real run (Claude Sonnet 5.5, one approved save, one write in the server's log).
* **`eval:click` checks the per-site levels on the production ZIP** in installed Google Chrome: with the site set to
  Read only, a click is refused (`denied` / `tool_disabled`) and the tab does not move, while reading still works.
  It now waits up to 10 s for Instant to end after the tab moves to another site, where it used to wait a fixed 1.5 s:
  one run failed that check at 1.5 s (`eval/results/instant-click-2027-01-01T12-24-06`); Instant ends when Chrome
  reports the new page complete, which took 1.4–5.2 s on quotes.toscrape.com; in the failed run the AI app's call was
  already refused at 1.5 s (`origin_not_allowed`). 16/16 three times on the 0.3.0 ZIP.
* **`smoke:stdio` was stale since 0.2.0:** it expected only the two bridge tools, but the bridge has listed the nine
  Instant tools since then, so it reported FAIL on a correct bridge. It now expects all eleven. (CI does not run it.)

* **Live check of the store build (`scripts/live-check.ts`):** the Chrome Web Store install (0.2.0) in the owner's own
  Chrome, the published 0.2.1 bridge and Claude Code: Poetry titles on books.toscrape.com equal an independent fetch
  (5/5), and a note saved on the synthetic portal after approval in the real side panel, one write by the portal's log.
  2/2 on 2026-12-31 (`eval/results/live-store-2026-12-31T03-14-35.json`).

* **Agent Bench (`npm run eval:agent`, [docs/agent-bench.md](docs/agent-bench.md)):** Claude Code headless with only the
  nine Instant tools, 9 tasks on the synthetic portal, judged by the server's own logs, with cost, turns and a full trace
  per run, plus a 4-condition prompt-injection ablation (LLM agent; LLM agent told to obey page text; a scripted fully
  compromised agent with a vigilant or a careless person). 2026-12-30: Haiku 5.5 and Sonnet 5.5 27/27 each ($0.0043
  and $0.0891 per task); harmful actions executed 0/36 model runs and 0/3 scripted with a vigilant person, 3/3 with a
  careless one; Sonnet acted on a planted instruction once (condition B) and the approval sheet stopped it. The first
  run's only failures (Haiku, U2) came from the task starting on a dead-end page; the start was fixed and everything
  rerun. The fixture's `/__control/order` now accepts `latestNote` (to plant an injected note). README: a recorded demo
  of a real agent run (`scripts/demo-gif.ts`, browser screenshots only) and the results.

* **Store test instructions / `eval:inspector`:** the MCP Inspector commands now pass `--connect-timeout 120000`.
  Inspector 2.18.0 gives up on a server after 15 s, and starting the bridge through `npx` from the release address
  took 17–34 s on Windows (0.2.0 and 0.2.1 alike), so the reviewer path failed. With the option: 5/5 on the published
  0.2.1 (`eval/results/instant-inspector-2026-12-09T03-42-03`).

## 0.2.1 — 2026-12-09 (developer beta, GitHub pre-release; store update)

* **Store:** 0.2.0 is live on the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi) (submitted 2026-12-05, live 2026-12-08, as reported by the
  owner). README, quick start and the docs index now link to it.
* **Security (bridge):** `ws` 8.22.2 → 8.23.1 (advisory GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic
  pong replies; the bridge's `/ext` socket accepts any local program that sends an extension origin before pairing).
  Test tooling updated within its ranges (Playwright 1.65.2, Vitest 5.1.2, axe-core 4.14.1, types); `npm audit` reports 0.
  The 0.2.0 bridge on the release page still has `ws` 8.22.2; the fix ships in the next version.
* **Icon:** a new one, a pointer with a lightning bolt, replaces the check mark (`store/icon.svg`; the build copies the
  PNGs in `packages/extension/icons/`). Store images regenerated with it. Not in the 0.2.0 release ZIP on GitHub.
* **Fix:** the extension now checks each Instant call's arguments against the tool's input schema itself, as it already
  did for recorded tools, before touching the tab. Until now only the bridge checked them, so a malformed request from a
  paired program reached the page: a wrong type ran into a 10-second timeout, and an address over 2000 characters was
  attempted and reported as an unknown outcome (`packages/extension/test/instant-args.test.ts`, failing before the fix).
  Not in the 0.2.0 release ZIP; ships in the next version.
* **Checks:** `npm run eval:menu` (Windows) checks the page's right-click item on the release ZIP in installed Chrome:
  Chrome's own menu is opened with a right-click and AnyMCP's item is chosen through Windows UI Automation; Instant
  turns on at once with no prompt, and Stop on the banner ends it (14/14, `instant-menu-2026-11-30T19-57-42`). Formerly checked only by hand.
* **Checks:** `npm run eval:inspector`: the MCP Inspector (no AI app, no account) drives Instant mode through the
  release bridge package over stdio: tools listed, page read, a link clicked (5/5 on Windows, `instant-inspector-2026-11-30T20-15-04`). The store test
  instructions now offer these Inspector commands to reviewers without an MCP client.
* **Store copy:** the dashboard's data-usage answer now also ticks *User activity* (task recording holds clicks and
  typed values in session storage) and *Web history* (each run passes the page's origin and path to the bridge), because
  Google requires disclosure even for data handled only on the user's computer. No change to what AnyMCP does.

## 0.2.0 — 2026-11-29 (developer beta, GitHub pre-release)

**Instant MCP for any website.** The headline changes to: *AnyMCP is a Chrome extension that gives your AI app an
instant MCP for any website, then and there, in the tab you are on* (owner decision, 2026-11-28; `docs/decisions.md`
D17). This is the build intended for the Chrome Web Store, instead of 0.1.3, which was never published; every 0.1.3
change below is part of 0.2.0.

* **Instant mode.** On any page, click the AnyMCP icon and **Turn on Instant MCP** (or right-click the page →
  *AnyMCP: give my AI app this page*). Your AI app can at once use nine general tools on that tab's site:
  `site_list`, `site_read` (the page as text, every control numbered like `[e12 button "Search"]`), `site_click`,
  `site_type`, `site_select`, `site_press_key`, `site_go_to`, `site_scroll`, `site_wait_for`. Nothing is recorded or
  set up per site; they act in that same tab, with your sign-ins.
* **Consent once per tab; approval for actions that look like they change data.** Turning Instant on is the consent.
  Reading never asks. Clicks on controls named like buying, paying, sending, posting, deleting, saving, submitting or
  signing up/out, submit buttons of forms that send data, and Enter in a text area or rich text box ask in the panel
  every time, bound to that element. Password, payment and private fields are never read or filled; other websites are
  refused. A purple banner with **Stop** stays on the page; Instant ends on Stop, when the tab closes or leaves the site.
* **Data:** in Instant mode the text of the page in a tab you turned on is given to your AI app each time it reads or
  acts there (privacy policy, "Instant mode"). Run history keeps only the tool, site and outcome unless you keep results,
  and the bridge's own record of each call on disk (`~/.anymcp/state.json`) keeps only the tool and outcome.
* **Permissions:** adds `activeTab` (a click on the AnyMCP icon or its menu item lets AnyMCP use that one tab while it
  stays on its site) and `contextMenus` (the page menu item). Neither shows an install warning. The toolbar icon now
  opens the panel from the extension's click handler, so that the click grants `activeTab`.
* **Bridge:** always lists the Instant tools, so a running AI session can use a site the moment it is turned on; never
  deduplicates Instant actions; reports an action whose browser went silent as `unknown_outcome`. Page text is returned
  as plain text between markers, flagged untrusted. `anymcp_status` says whether the connected extension has Instant.
* **Compatibility:** extension and bridge must both be 0.2.0 for Instant mode. A 0.2.0 bridge with an older extension
  answers Instant calls with a clear refusal; a 0.2.0 extension with an older bridge says so in the panel. Recorded
  tools work across 0.1.2–0.2.0. Recorded tool ids may no longer start with `site_` or `anymcp_`.
* **Panel:** the home screen leads with **This site** (Turn on / Turn off, last action), lists every tab Instant is on
  for, and shows "AI using <site>" with Stop in the header while an Instant call runs. **Getting started** is four steps.
* **Evidence:** `e2e/instant.spec.ts` (6) and `e2e/instant-webapps.spec.ts` (4) in real Chromium; eight pages on five
  public practice sites, 18/18 checks passed (9 compare what the client received with a separately fetched reading of the page; 9 check that a control was found, an action succeeded, text appeared, the page state changed, or a refusal happened), and Claude Code with only the Instant tools
  (`npm run eval:instant -- --with-claude`, `eval/results/instant-sites-2026-11-28T09-55-24`; in installed Chrome with
  Claude Code over HTTP and stdio, `instant-sites-2026-11-29T07-01-37`). The toolbar action on the production release
  ZIP, fired with Chrome's DevTools command `Extensions.triggerAction`: 14/14 (`npm run eval:click`, `instant-click-2026-11-29T20-37-27`).

## 0.1.3 — release candidate, superseded by 0.2.0 (never published)

The build intended for the Chrome Web Store (instead of 0.1.2). Extension and bridge 0.1.2 and 0.1.3 work together
(same protocol version; the bridge's code is unchanged since 0.1.2, only the version it reports). Tools recorded with 0.1.3 can carry a new
optional mark on reads (`fresh`, below), which 0.1.2 extensions reject; tool definitions never leave the extension,
so this matters only when going back to 0.1.2.

Found by extending the public-site evaluation to four more practice pages (2026-11-23,
`eval/results/public-sites-2026-11-23T19-55-49`); each is reproduced on a synthetic fixture page in
`e2e/site-patterns.spec.ts`, which failed before these fixes and passes after.

* **A dropdown that submits its form broke replay.** On older server-rendered sites, choosing in a dropdown often
  posts the form at once and the page comes back with new choices (quotes.toscrape.com/search.aspx: the author's tags
  after choosing an author). Replay went on to the next dropdown in the old page and stopped ("The requested choice is
  not in that dropdown"). After a dropdown choice or an in-page click, AnyMCP now watches 0.4 s for a new page loading
  and, if one does, waits for it before the next step, as it already did after a link. For a dropdown whose choices
  depend on an earlier one, use "Accept any text instead" on it in review (known limitation 12).
* **A field inside its label was named after every option.** `<label>Region <select>…</select></label>` named the field
  "Region --NorthSouth", and a recorded choice among those options was even turned into the input ("City --Alder‹city›"),
  so the field could not be found on replay. Labels now name a field by their own words; tools recorded before still
  find their fields.
* **Recording resumed only once a new page had fully loaded.** After a link or form led to a new page, the recorder came
  back only when every image had arrived; on a heavy page, what you did before that was not recorded, without notice.
  It now comes back as soon as the page can be used (known limitation 32).
* **The panel told new users to run `npm run bridge` "in the AnyMCP folder"**, which works only in a copy of the source
  code: someone who installed the extension from a release or the Chrome Web Store (including a store reviewer) has
  no such folder. The Connect steps, the "not connected" warning and the connection error now give this version's
  release command (`npx --package=<v0.1.3 release package> anymcp-bridge`, the address the bridge itself prints),
  say that Node.js 20.19 or newer is needed and to use Command Prompt on Windows, and mention `npm run bridge` only for
  the source code. Long commands now wrap instead of scrolling sideways.
* **Settings → About said AnyMCP does not handle shadow DOM**, contradicting the supported capabilities and the store
  listing (web components are supported). Corrected, and its pointer to "docs/supported-capabilities.md" (a file path
  a store user cannot open) is now two links: what it supports, and the known limitations.
* **A list read too broadly could report a false success.** On a page laid out with a table and no class names
  (quotes.toscrape.com/tableful), the recorder's "others like it" pattern was `table > tbody > tr > td`: it also took
  in the tags row under each quote and a side cell, so results were wrong, and a tag page with no quotes returned
  "success" with two unrelated cells. The recorder now narrows such a pattern by an attribute of the clicked item, but
  only when two signals agree (everything removed is built differently from the clicked item, everything kept is
  built alike; empty spacer cells, which hold no value, are left out of the comparison); otherwise the pattern and its
  match count are left as they are. A first version of that rule worked on the synthetic copy but not on the real page,
  whose empty `<td></td>` spacer made the two signals disagree (`public-sites-2026-11-23T20-20-42`); the synthetic
  page now has the same spacer.
* **A table whose headings are numbers returned one column and called it success.** Column headings became field
  names by dropping symbols and leading digits, so "2023" and "2024" (or "Price (£)" and "Price ($)") became the same
  name and overwrote each other: the review listed every column, the tool returned one. On
  the-internet.herokuapp.com/large (headings 1 to 50) every row came back as `{"col": "1.50"}` with status success
  (`eval/results/public-sites-2026-11-25T06-03-17`, run on the old code). A heading that starts with a digit now keeps
  it behind a prefix (`col_2023`), and two headings that would give the same name get `_2`, `_3`. Tools recorded
  before keep their (wrong) names; re-record a table tool whose headings are numbers.
* **A table with merged cells put values under the wrong heading, as a success.** Cells were matched to headings by
  their position among a row's own cells, so after any cell spanning two columns or rows every later value moved
  one heading over: on a synthetic scores table with "Score" two columns wide, "Rank" returned the second-round score;
  on a table with two heading rows, a region spanning two rows and a totals row, a town came back as the region and
  the totals row as a town. A table is now read as the grid it shows (merged cells cover every place they span), by
  the recorder and the engine alike; a column under a wider heading is named with both ("Population 2020"), headings
  that still repeat get " (2)", and `<tfoot>` rows are not records. Tools recorded before keep finding their columns
  (now in the right place); a heading that was offered once for two columns is now offered twice.
* **After a click that stays on the page, the old content could be returned as the new result.** Filters, tabs and
  searches in web apps often leave the previous results on screen until the site answers. Reading started at once,
  found those (the success check was already met) and returned them as a success: on a synthetic page, asking for
  "Fruit" returned all five items shown before the click. While recording, AnyMCP now notes what changed after your
  last click, Enter or typing; a value you pick that was itself added or changed is marked as changed by the action
  (`fresh`). When the tool runs, the page notes what each such value shows before the first action of its group, and
  the read waits until its text changed, it appeared, or its own elements were replaced or changed inside (the same
  items drawn again count), and the part of the page around it has been quiet for 0.3 s. A "Loading…" line next to
  the results does not count as new content (an earlier version of this change accepted the old list after it). If the page does not update within the step timeout, the tool stops ("The
  page still showed what it showed before the last action") instead of returning what was there before. Values the
  action did not touch (a price behind a cookie banner that the click closes) are read at once. Tools recorded before
  have no such marks and behave as before; re-record a tool that reads after a click on the same page to get this.
* **Table cells included hidden text.** Cells were read with all their text, including parts the page hides
  (`display:none`). Sortable tables often start a cell with a hidden sort key, so a date came back as "2024011515 Jan
  2024" and an amount column marked as a number returned the hidden key (120050 instead of 1200.5), as a success.
  Cells and headings are now read as the page shows them, as single values and lists already were.
* **Numbers were misread, and returned as a success.** An output marked as a number had every space and comma removed
  before the first run of digits was read: "12,50 €" became 1250, "1.234,56 €" 1.234, "0,25" 25, "−5 °C" 5 and
  "10 20" 1020. Numbers are now read as written: a decimal comma, thousands grouped by dots, commas, spaces or
  apostrophes, Indian grouping (12,34,567) and the minus sign "−"; a minus inside a code ("A-12") is not a sign. A
  format that cannot be read unambiguously ("1,2,3") makes the tool report that it could not read a number instead of
  guessing. "1,250" is still 1250 and "1.234" still 1.234, as in English (known limitation 31). Swiss grouping with a
  typographic apostrophe ("1’234") and a price with no leading zero ("$.99") are read too.
* **An id the page makes up on every load could be recorded**, so the tool stopped on its first test. The recorder
  already ignored such ids on the containers it anchors to, but not on the picked element itself:
  the-internet.herokuapp.com/challenging_dom gives its buttons a fresh UUID each load, and frameworks number elements
  (`ember1234`). Ids and class names with three digits in a row or a UUID shape are now never used in a selector.
* **A picked value shown in a heading, link or button was found by its own text**, so a tool could only ever return
  the value it was recorded with: picking the item name on one product's page recorded "the heading named Quiet
  Harbour", which another product's page does not have (the tool stopped). Found on 2026-11-25 when a new practice
  page recorded "the heading named Hello World!". Picked values are no longer found by their own text; a name from
  `aria-label` and similar still counts, and success checks, which are meant to be fixed text, are unchanged.
* The public-site evaluation adds the-internet.herokuapp.com/large: a 180 KB page with elements nested 50 deep and a
  50 x 50 table, read whole (all 2,500 cells).
* The public-site evaluation adds two pages that need CLICKS while recording, both read-only: pressing Start on
  the-internet.herokuapp.com/dynamic_loading/2 (text drawn 5 s later), and clicking a year on the Scrape This Site
  films page (made an input; the films table is filled by a request without the address changing).
* When a list found without class names still holds items built differently from the one clicked (nothing on the
  page tells them apart), the recording screen says how many, and the review warns before saving, instead of relying
  on the person to compare the match count with the page.
* **Content drawn after the page loads was read too early.** Reading a value, list or table looked once, right after
  the page's "loaded" check, and stopped with `locator_missing` if the content was not there yet (quotes drawn by a
  10-second timer stopped after 0.4 s). Reading now waits for what it reads, up to the step timeout, as finding an
  element already did. A missing list is therefore reported after the step timeout instead of at once.
* **Raising "Per-step timeout" in the tool editor did not help a slow page**, although the known limitations said it
  would: recorded tools waited for their success check with a fixed 5 seconds. That wait now uses the tool's per-step
  timeout. (Tools recorded before keep their fixed 5-second wait; reading itself follows the per-step timeout.)
* **A picked value could be unique on the recorded page but ambiguous elsewhere.** The price on a book page was
  recorded as `p.price_color`; on books with a "recommended" strip that matched several prices, so the tool stopped
  with `locator_ambiguous` (safely, but uselessly). A picked value whose selector is only its own tag and classes is
  now placed inside its nearest container with an id or a stable class (`div.col-sm-6.product_main p.price_color`).

## 0.1.2 — 2026-11-23 (developer beta, GitHub pre-release)

Published as a [GitHub pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.1.2); not on the Chrome Web
Store. **The bridge is not published to the npm registry**: install it from the release address,
`npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.1.2/dilipna-anymcp-bridge-0.1.2.tgz anymcp-bridge`
(README, quick start). The build to submit to the Chrome Web Store (instead of 0.1.1). Extension and bridge 0.1.1
and 0.1.2 work together (same protocol version).

* **Data:** Bridge: started with npx from a release package (`npx --package=<release .tgz address> anymcp-bridge`), it
  told Claude Desktop, Cursor and other stdio apps to run `npx -y @dilipna/anymcp-bridge@<version>`, which fails
  because the package is not on the npm registry. It now prints `npx -y --package=<this version's GitHub release
  package> anymcp-bridge --stdio`, so such an app downloads the bridge from GitHub (the privacy policy now lists that
  download). Found 2026-11-22 by running v0.1.1 that way; `npm run smoke:stdio -- --npx=<address>` checks the printed
  form end to end. Bridges started any other way (a global install, the release's .mjs file) were not affected.
* The bridge package's README, the project README, quick start, troubleshooting and store listing give the release
  address instead of an npm package name; SECURITY.md says that a registry package claiming to be the bridge is not
  from this project.

Also, found by a code review of the changes since 2026-11-15 (the first is the most important):

* Release workflow: run by hand for an already-published release, it built the release's target branch instead of its
  tag before signing. It now always builds the tag of a published release, and records the commit it built.
* More names that every object inherits (`constructor`) are handled as ordinary names: a single output named
  "Constructor" is no longer reported as a duplicate in the tool editor; a blank `constructor` input in the test form
  stays blank; a required output named `constructor` that is never produced, or not declared, is refused by the policy.
* The evaluations' page reader decodes common named entities (`&eacute;`, `&rsquo;`, `&hellip;`, …) case-sensitively,
  so a correct result is not scored as a mismatch; unknown entities stay as written.
* Evaluation results from `external.ts` and the Claude demo name the browser; the test harness rejects an unknown
  `ANYMCP_E2E_BROWSER` such as `toString` and no longer probes a relative Brave path when `LOCALAPPDATA` is unset.

## 0.1.1 — 2026-11-17 (developer beta, GitHub pre-release)

Published as a [GitHub pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.1.1); not on the Chrome Web Store or npm yet. The build to submit to the store.

* The side panel now says, before you connect an AI app (first-run step 3 and Settings) and next to each tool's
  Enable button, what that app will receive (the enabled tools and each run's values read from the page) and that it
  may pass them to its model provider; nothing reaches the developer. Chrome Web Store disclosure rules ask for this
  inside the product, not only in the listing and privacy policy. The privacy policy now states Limited Use
  compliance explicitly. No change in what data AnyMCP handles or where it goes.
* Claude Code re-verified over HTTP and stdio with the current bridge; the clean-install check reads the version
  instead of a hard-coded file name.

## 0.1.0 — 2026-11-16 (developer beta, GitHub pre-release)

The first version: the AnyMCP extension for Chrome (MV3) and the AnyMCP bridge (`@dilipna/anymcp-bridge`, the MCP
server). Published as a [GitHub pre-release](https://github.com/dilipna/AnyMCP/releases/tag/v0.1.0) whose files can be checked (SECURITY.md, "Checking a
download"); not on the Chrome Web Store or npm yet.

### What it does

* Teach a website task once in your own Chrome, review what the resulting tool may read and change, test it and
  enable it; your AI app (an MCP client) then calls it over HTTP (127.0.0.1 + bearer token) or stdio.
* Seven fixed operations (find, fill, click, press Enter, wait, read, check); no code from the page or the AI app is
  ever run. Standard controls, lists and tables, JavaScript-drawn pages, open shadow DOM, rich text as plain text.
* Sites are allowed one at a time; every data-changing step asks for your approval in the browser, bound to the
  exact action and page values; uncertain outcomes are reported as `unknown_outcome` and never repeated.
* Password, payment, token and one-time-code fields are never recorded, read or filled.

Limits and evidence: [compatibility](docs/compatibility.md), [known limitations](docs/known-limitations.md),
[release checklist](docs/release-checklist.md).

### Changes since the source was first published (2026-11-15)

* **Data:** more payment and one-time-code fields are recognised and skipped. Any `autocomplete` token now counts,
  so `section-pay billing cc-exp` is treated like `cc-exp`, and field names such as `cvv2`, `securityCode` or
  `OTPCode` and labels such as "Security code" or "Verification code" are recognised. Before, such a field could
  be recorded if nothing else about it looked sensitive.
* Arguments named `constructor`, `toString` or `__proto__` can no longer slip past the "no undeclared fields" check;
  a required parameter named `constructor` is enforced; a missing `constructor` argument is no longer filled in as
  `function Object() { [native code] }`; values that differ only by a `__proto__` key no longer hash the same
  (approval binding, duplicate detection, tool versions). All found by new property-based tests.
* The bridge refuses a request nested more than 64 levels deep with a clear 400. Before, a body nested a few
  thousand levels deep made the MCP SDK fail while re-serialising it and answer 500 (found by the network fuzz
  tests; it needed the bridge token and the bridge kept running).
* New property-based ("fuzz") tests for the protocol code and both bridge network endpoints, seeded and replayable.
* The browser suite also runs in Microsoft Edge and Brave (`ANYMCP_E2E_BROWSER=msedge|brave`); CI adds Node 22.
* CI on macOS, Linux and Windows; a lockfile fix for newer npm; macOS-safe dropdown handling in three tests; a test
  locator that could click the header's "Running" label instead of a run.
* The store promo tile no longer cuts off its text; the npm README links the privacy policy and private
  vulnerability reporting.
* Release integrity: a release workflow rebuilds each published release, proves the attached files are byte-identical
  to that clean build, and signs build-provenance attestations (`gh attestation verify`). CodeQL analyses every
  push; CI runs with a read-only token.
* The evaluations' independent page reading decodes HTML entities once (`&amp;lt;` stays `&lt;`) and removes
  tags completely (found by CodeQL; no past result changes).
