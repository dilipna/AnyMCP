# AnyMCP — progress file (for resuming)

Product: **AnyMCP** (extension display name "AnyMCP Extension", formerly "MyCP"). Headline since 2026-11-28 (owner):
"AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you are
on." Code statement: "An instant MCP for any website, right there in your Chrome." **Instant mode** (nine site_* tools,
one click per tab, decisions D17) is the main way; recorded tools ("teach once, review, run") are the second way.
Chrome MV3 extension + local bridge (the MCP server). Developer beta.
Priorities: honest execution > permission boundaries > recovery > simple install > evaluation > polish > extras.

Repository: https://github.com/dilipna/AnyMCP (public; `main` pushed 2026-11-15, after one history rewrite that dropped
pre-rename panel images, so commit ids before that date changed: map in `docs/evaluation-protocol.md`). Do not rewrite
public history. Commits use the owner's GitHub no-reply identity. Private vulnerability reporting is on. GitHub Pages
serves `docs/` at https://dilipna.github.io/AnyMCP/ (privacy policy: `/privacy-policy`).

## Layout
- `packages/protocol` — zod schemas (ToolDefinition: 7 ops locate/fill/click/press/waitFor/extract/assert), policy,
  result envelope, approval binding, messages. `anymcp-protocol/light` = zod-free subset for the content script.
- `packages/bridge` — MCP server (SDK v2, stateless Streamable HTTP on 127.0.0.1 + bearer token; `--stdio` in
  `src/stdio.ts` becomes / forwards to / takes over the one bridge) + authenticated WebSocket to the extension.
  State in `~/.anymcp` (pre-release `~/.mycp` copied once).
- `packages/extension` — service worker (orchestrator, approvals, bridge client, recording), content script (locator,
  engine, recorder, banner), React side panel. `scripts/build.mjs --target=prod|e2e`.
- `packages/fixture` — synthetic sites (orders portal, catalog, single-page app, self-saving settings, header-less table,
  rich text inbox with a model-keeping editor and an Enter-to-send chat).
- `packages/eval` — frozen fixture evaluation (protocol v2), `public-sites.ts` (15 pages on 5 public practice sites, 5 with typing, clicks or dropdowns; `--only=<label words>`, optional Claude Code).
- `e2e/` — Playwright: real Chromium or branded Chrome + built extension + bridge + MCP SDK client.
- `scripts/` — build-all, package-release (ZIP + npm tarball), verify-npm-package, clean-install-check, stdio-smoke, demo-claude.

## Verified (2026-11-14 unless dated; re-run to confirm)
| Check | Command | Result |
|---|---|---|
| Instant mode, synthetic site (2026-11-28, 0.2.0 candidate, uncommitted tree) | `npx playwright test e2e/instant.spec.ts e2e/instant-webapps.spec.ts` | 7/7 + 4/4 |
| Instant mode, public practice sites + Claude Code (2026-11-28) | `npm run eval:instant -- --with-claude` | 18/18 checks passed (9 compare what the client received with a separately fetched reading of the page; 9 check that a control was found, an action succeeded, text appeared, the page state changed, or a refusal happened); Claude Code (HTTP, only site_* tools) exact 5 Poetry titles in 3 calls (`instant-sites-2026-11-28T09-55-24`) |
| Instant mode in Google Chrome 158.0.8127.37 (2026-11-29) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:instant -- --chrome --with-claude` | 92/92; 18/18 + Claude Code HTTP ✓ stdio ✓ (`instant-sites-2026-11-29T07-01-37`) |
| Instant mode: the page's right-click item on the release ZIP, real Chrome 158 on Windows 11 (2026-11-30, f12d711) | `npm run eval:menu` | 14/14: Chrome's own menu lists the item; chosen through Windows UI Automation, Instant on at once (no prompt, no grant), side panel opened, banner; read/click equal the page; banner Stop ends it (manual I6 + I7) (`instant-menu-2026-11-30T19-57-42`) |
| Instant mode driven by the MCP Inspector, release bridge .tgz over stdio, Windows (2026-11-30) | `npm run eval:inspector` | 5/5: nine tools listed, site_read 20/20, site_click Poetry 19/19 (`instant-inspector-2026-11-30T20-15-04`); offered to reviewers in the test instructions |
| Instant tests in Edge 158.0.4370.45 and Brave 1.100.59 (2026-11-29) | `ANYMCP_E2E_BROWSER=msedge|brave npx playwright test e2e/instant*.spec.ts` | 11/11 each |
| Unit + integration (2026-11-29, 0.2.0 candidate) | `npm test` | 246/246 (adds: Instant run records on the bridge's disk keep no page text or typed text) |
| Browser suite + fixture evaluation (2026-11-28, 0.2.0 candidate) | `npm run test:e2e`; `npm run eval` | 92/92 (Chromium 158); 170/170, 0 false success, 0 unapproved (`fixture-chromium-2026-11-28T20-56-53`) |
| Package (2026-11-28, 0.2.0) | `npm run package -- --verify`; `npm run package:check` | reproducible; packed bridge installs and serves the Instant tools over stdio |
| Typecheck / unit + integration + property tests | `npm run typecheck` / `npm test` | clean / 212 pass (2026-11-27, cea701f) |
| Browser suite | `npm run test:e2e` (Chromium 158); `ANYMCP_E2E_BROWSER=chrome` (157.0.8103.52), `=msedge` (Edge 157.0.4341.60), `=brave` (1.99.57) | 67/67 each (2026-11-16) |
| Fixture evaluation | `npm run eval` | 170/170, 0 false success, 0 unapproved |
| Chrome 158 + Claude Code, 15 pages (2026-11-27, code of a42b4bd: + typed hockey search) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:public -- --chrome --with-claude` | 81/81; 34/34, both slow-page checks, revocation 15/15, Claude Code HTTP ✓ stdio ✓ (`public-sites-2026-11-27T23-51-11`) |
| Public sites (14 pages, 5 sites, 2026-11-27, code of cea701f: + quotes search form) | `npm run eval:public` | 32/32, both slow-page checks, revocation 14/14 (`public-sites-2026-11-27T19-03-42`) |
| Public sites (13 pages, 5 sites, 2026-11-27, code of e373de1: + AJAX shop) | `npm run eval:public` | 29/29, both slow-page checks, revocation 13/13 (`public-sites-2026-11-27T18-26-33`) |
| Public sites (12 pages, 5 sites, 2026-11-25, code of 23981ab) | `npm run eval:public` | 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-25T09-55-48`) |
| Public sites (12 pages, 5 sites, 2026-11-25, code of 1943928: new-content rule for recorded changes only) | `npm run eval:public` | 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-25T09-35-46`) |
| Public sites (12 pages, 5 sites, 2026-11-25, code of 17967c9: hidden text, numbers, new content after actions) | `npm run eval:public` | 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-25T09-15-36`) |
| Public sites (12 pages, 5 sites, 2026-11-25, code of b55f22c: merged cells, numbers) | `npm run eval:public` | 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-25T08-42-14`) |
| Public sites (12 pages, 5 sites, 2026-11-25, code of 39f4141) | `npm run eval:public` | 25/25, both slow-page checks, revocation 12/12 |
| Public sites (11 pages, 5 sites, 2026-11-25) | `npm run eval:public` | 24/24, both slow-page checks, revocation 11/11 |
| Public sites (9 pages, 5 sites, 2026-11-23, after fixes) | `npm run eval:public` | 20/20, slow-page check, revocation 9/9 |
| Chrome 158.0.8127.37 + Claude Code 2.1.207 (2026-11-25, 23981ab) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:public -- --chrome --with-claude` | 79/79; 25/25 + Claude Code HTTP ✓ stdio ✓ (`public-sites-2026-11-25T10-04-22`) |
| Chrome 157.0.8103.79 + Claude Code (2026-11-23, a1c4d85) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:public -- --chrome --with-claude` | 71/71; 20/20 + Claude Code HTTP ✓ stdio ✓ |
| Public sites (5 pages, 4 sandboxes, 2026-11-18; 2026-11-23 with 0.1.2) | `npm run eval:public` | 11/11, revocation 5/5 |
| Public sites (3 sandboxes) | `npm run eval:public -- --with-claude` (Chromium) and `-- --chrome` | 7/7 equal independent reading in both; Claude Code HTTP + stdio ✓ |
| Packaging | `npm run package -- --verify`, `npm run package:check` | reproducible; tarball installs and runs outside the checkout |
| Clean checkout | `node scripts/clean-install-check.mjs` | PASSED |
| Release v0.1.2 (pre-release, 2026-11-23) | `release.yml` on publication (run 45251293145); `gh attestation verify`; install from the release address | 7/7 files identical to a clean build from the tag (6d0b101); attestations verify (Rekor 4056249726), altered copy rejected; `npx --package=<v0.1.2 address>` and `npm install -g` work with an empty cache; printed stdio entry passes `smoke:stdio --npx` |
| Release v0.1.1 (pre-release) | `release.yml` on publication (run 44156695564); `gh attestation verify` | 7/7 files identical to a clean build from the tag; attestations verify for all 3 artifacts |
| Release v0.1.0 (pre-release) | `release.yml` on publication (run 44007518598); `gh attestation verify` | 7/7 files identical to a clean build from the tag; attestations verify for all 3 artifacts |
| CI 2026-11-23 | GitHub Actions run 45128313242 at 6d0b101 (all 5 jobs) | all green; 169/169, 67/67; artifacts byte-identical on every job and locally |
| CI 2026-11-16 | GitHub Actions run 43929412593 at c4e474b (macOS 26 arm64, Ubuntu 26.04 Node 24 + 22 + 20.19, Windows Server 2025) | all green; artifacts byte-identical on every job and to the local build |

## Next (state on 2027-01-01)
**v0.3.0 PUBLISHED 2027-01-01** (GitHub pre-release, tag at 72dc408; dry run and publication: 7/7 identical; attestations,
Rekor 4693053561; downloads, attestation, tamper rejection, npx with empty cache, `eval:inspector` 5/5 and `eval:click`
16/16 verified). Per-site permission levels (D18), the midnight-violet panel, ws 8.23.4. The store still serves 0.2.0;
0.2.1 was never uploaded there. **Owner:** upload `release/anymcp-extension-0.3.0.zip` to the live store item (Package tab
→ Upload new package), replace the five screenshots and the promo tile, add the new description line and paste the
updated test instructions (`store/dashboard-copy.txt`), then submit for review.

### State on 2026-12-09
**v0.2.1 PUBLISHED 2026-12-09** (GitHub pre-release, tag at 578e641; dry run and publication: 7/7 identical; attestations,
Rekor 4303842596; downloads, attestation, tamper rejection, npx with empty cache and `eval:inspector` 5/5 verified).
New icon, extension-side Instant argument checks, ws 8.23.1. **Owner:** upload `release/anymcp-extension-0.2.1.zip`
to the live store item (Package tab → Upload new package), paste the updated test instructions, submit for review.

### State on 2026-12-05
**0.2.0 submitted 2026-12-05; LIVE on the Chrome Web Store as of 2026-12-08 (owner):** https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi The uploaded package is the
release ZIP `anymcp-extension-0.2.0.zip` (owner, 2026-12-05), so the installed extension shows the earlier check mark. New icon and store images are in `main` source; the next version ships
them. While in review keep the repository, the v0.2.0 release download and the privacy policy page reachable.

### State on 2026-11-29
**v0.2.0 PUBLISHED 2026-11-29** as a GitHub pre-release (https://github.com/dilipna/AnyMCP/releases/tag/v0.2.0), tag at b294437 (CI green; dry run and publication
run: 7/7 files identical to a clean build; attestations signed, Rekor 4183654363; downloads, attestations and npx from
the release address verified). Remaining, all owner: Chrome Web Store submission (upload release ZIP, Unlisted, paste
`store/dashboard-copy.txt`, tick Limited Use; developer account + US$5); optional hand check of the right-click item
(manual test I6); first-time users; lawyer review of the privacy policy; external security review.
2026-11-30: store copy re-checked field by field against the v0.2.0 ZIP and Google's current pages. Data usage now ticks
Website content + User activity + Web history (user-data FAQ Q3: local handling must be disclosed); draft reviewer
answers in `store/listing.md`. The right-click item (I6) and banner Stop (I7) are now verified on Windows by
`npm run eval:menu` (14/14, `instant-menu-2026-11-30T19-57-42`), so the description keeps "(or right-click the page)". An unlisted screencast for
the test instructions is still recommended. Desktop screen capture was tried for real docked-panel screenshots and
dropped: it captured another window on the owner's screen (deleted at once, never committed or published).

### Before publication (2026-11-28)
**0.2.0 (Instant mode) replaces 0.1.3 as the store candidate** (owner, 2026-11-28: hold the store until Instant ships).
Committed locally only; nothing pushed. Before anything else:
0. Done 2026-11-29: pushed (5fd8ed1, owner's "push approved"); CI [run 46236953744](https://github.com/dilipna/AnyMCP/actions/runs/46236953744) all green (92/92 each job); toolbar action on
   the release ZIP via `Extensions.triggerAction` 14/14 (`npm run eval:click`, `instant-click-2026-11-29T20-37-27`).
1. Owner: `docs/manual-release-test.md` **Part 1b** (a person's click, the docked panel and the right-click item; the
   toolbar action itself is verified: was "automation cannot
   do them; activeTab path is Prepared but untested) on a build from `npm run package`.
2. ~~Branded Chrome / Edge / Brave~~ done 2026-11-29 (Chrome 92/92 + eval 18/18 with Claude Code HTTP and stdio; Edge and Brave Instant tests 11/11). CI on push (needs "push approved").
3. Store renders regenerated 2026-11-29 (slides 01–02 show Instant mode). Real docked-panel screenshots still recommended (shot list in docs/quick-start.md).
4. Then the release flow below, with 0.2.0 in place of 0.1.3 (release notes: `store/release-notes-0.2.0.md`).

### Earlier plan (2026-11-26, for 0.1.3; superseded by the above)
Released: v0.1.0, v0.1.1 and **v0.1.2** (2026-11-23) as GitHub PRE-RELEASES (verified, attested). **v0.1.3 is a
release candidate, committed locally, not pushed** (it points README at a release that does not exist yet); all
fixes before it are on `main` (f774b89, CI green). Target: Chrome Web Store the week of 2026-11-30.
1. Owner runs `docs/manual-release-test.md` on the exact candidate (`release/anymcp-extension-0.1.3.zip`, unpacked;
   bridge for the test: `node release/anymcp-bridge-0.1.3.mjs`). Fix anything found (reproduce first).
2. On "release approved": push the candidate, CI on all five jobs, draft release with the 7 files, release.yml dry run,
   ask the final OK, publish, verify downloads and attestations, `npx --package=<v0.1.3 address>` with an empty cache.
3. Chrome Web Store: upload anymcp-extension-0.1.3.zip, Unlisted, paste `store/dashboard-copy.txt`, tick Limited Use.
   Real docked-panel screenshots still recommended (list in docs/quick-start.md).
4. 3–5 first-time users (docs/first-time-user-test.md); turn feedback into fixes.
5. Cursor 3.18.9 is installed (needs the owner's sign-in to test as an MCP client); Claude Desktop is not.
6. Later: lawyer review of the privacy policy, external security review. npm stays dropped (owner, 2026-11-22).

## Decisions that matter (docs/decisions.md)
- Extension is the source of truth for tools; the bridge only gets manifests. Nothing is fetched remotely.
- `commitStarted` journaled before the consequential action; later uncertainty ⇒ `unknown_outcome`; never replayed.
- Site access for recorded tools: per exact origin from an address the person types. Instant mode (D17): `activeTab`
  from a real click on the icon or the page menu item, for that one tab while it stays on its site. No `tabs`.
- Instant consent: turning it on for a tab; heuristic approval for data-changing-looking actions; secrets never read.
- Stored history never contains tool output or URL paths unless opted in.
- Evaluation catalogue is frozen; any change bumps the protocol version (v2 = rename only).

## Bugs found by tests and checks (worth remembering)
production build could not authorize a first site (tab addresses hidden; tests pre-granted localhost) · over-limit MCP
requests got a bare reset instead of 413 · tables without `<thead>` returned their header row as data · a success check
with a live count matched only one search (now warned) · AnyMCP's own run tab offered for recording · failed second
bridge start overwrote the real pairing code · eval used a missing/stale build · slot text invisible to
`checkVisibility()` · checkbox step recorded after the next click · bridge timer wrote to a deleted state dir after
shutdown · mechanical rename turned facts about "MyCP" into false claims about "AnyMCP" in two docs (fixed) · lockfile
from npm 11.6 lacked entries npm 11.19 requires (CI `npm ci` failed everywhere) · ArrowDown on a `<select>` opens the
menu on macOS (3 tests) · fuzz tests (2026-11-16): `__proto__` vanished from canonical JSON (hash collisions),
inherited `constructor`/`toString` passed argument validation or were substituted as values, autocomplete token lists
and `cvv2`/"Security code" fields were not recognised as sensitive · `getByText(tool).first()` clicked the header's `Running “tool”` pill while a run was
ending (flaky on macOS CI; scope panel clicks to `<main>`) · store promo tile clipped its text (no border-box) · bridge started with `npx --package=<release .tgz>` told stdio apps to run `npx @dilipna/anymcp-bridge@v`,
which is not on the registry (2026-11-22; now the release address) · 2026-11-23 on new practice pages: a classless list
pattern took in layout-table neighbours → FALSE SUCCESS on an empty page (narrowed by attribute when shape agrees,
spacer cells ignored) · reading did not wait for late content and the recorded success wait was fixed at 5 s (editor
timeout useless) · a picked value unique on one page was ambiguous on the next (anchored to its container) · 2026-11-25: a picked value shown
in a heading/link was found by its own text, so a tool could only return the recorded value (values never use their
own text now).
