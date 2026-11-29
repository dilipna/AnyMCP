# Release checklist — AnyMCP 0.1.x and the 0.2.0 candidate (developer beta)

**Overall: developer beta. Pushed to https://github.com/dilipna/AnyMCP (public) on 2026-11-15. v0.1.0 (2026-11-16),
v0.1.1 (2026-11-17, in-product data notice) and v0.1.2 (2026-11-23, the build for the store) published as GitHub PRE-RELEASES (https://github.com/dilipna/AnyMCP/releases/tag/v0.1.2). The bridge is installed from each release's address and is NOT on the npm registry (owner's decision, 2026-11-22). NOT submitted to the Chrome Web Store.** Labels: **Verified end to end** · **Verified locally** · **Mock-tested** · **Prepared but untested** ·
**Blocked** · **Owner** (needs a decision, an account or someone else). Re-run the command to re-check.

## Gates

| # | Gate | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Clean installation: a fresh copy installs, tests, builds, packages and starts | **Verified locally** (Windows 11, Node 24.11) | `node scripts/clean-install-check.mjs`: npm ci, typecheck, tests, build, reproducible package, npm install-and-run check, bridge `/health`, all PASS on 2026-11-14. macOS, Ubuntu, Windows Server, Node 20.19 and 22: **Verified locally (CI)**, every step of `npm ci` → package check passes ([run 43929412593](https://github.com/dilipna/AnyMCP/actions/runs/43929412593)). |
| 2 | Core workflow: an MCP client calls an approved tool and gets a verified result | **Verified end to end** | Claude Code 2.1.207 over HTTP and over stdio on public sandboxes (`eval/results/public-sites-*`; re-verified 2026-11-17 with the current bridge); SDK client in 67 browser tests. Claude Desktop: **Blocked** (not installed). Cursor: **Blocked** (interface not operable here). |
| 3 | Tool creation: authorize a site, record, review, test, enable, revoke | **Verified end to end** (recording on public sites) / **Verified locally** (UI-only journey) | `eval:public`; `e2e/ui-journey.spec.ts`, `recording.spec.ts`, `capabilities.spec.ts`, `webapps.spec.ts`, `richtext.spec.ts`, `authorize-site.spec.ts`. Chrome's own permission prompt: **Prepared but untested** (cannot be automated). |
| 4 | Permission enforcement | **Verified locally** | `permissions.spec.ts` (ungranted site, mid-run redirect, tampered or policy-violating definition, revocation); bridge integration tests (401, Host/Origin, pairing, oversized/malformed/misrouted input); production-build test proves site authorization is reachable. |
| 5 | Failure handling without false success | **Verified locally** (fixture) | fixture evaluation protocol v2: 170/170 correct, 0 false success, 0 unapproved, 105/105 recovered (`eval/results/fixture-chromium-2026-11-14T06-10-35.*`). Real-site writes: none tested. |
| 6 | Usability | **Owner** | Getting-started checklist, plain-language errors, axe WCAG A/AA clean (light and dark, 420 px). **No person outside development has used it.** Sheet: `docs/first-time-user-test.md`. |
| 7 | Packaging | **Verified locally** | `npm run package -- --verify`: extension ZIP, bridge file and npm tarball byte-identical across two clean builds, and across all five CI jobs (macOS, Ubuntu with Node 24, 22 and 20.19, Windows) and this Windows 11 machine; `npm run package:check`: tarball installs outside the checkout with no dependencies and runs (HTTP + stdio). |
| 8 | Store preparation | **Prepared but untested** (not submitted) | `store/listing.md`: text, permission justifications, data-usage answers, URLs. Privacy policy hosted at https://dilipna.github.io/AnyMCP/privacy-policy (GitHub Pages from `docs/`; every link checked; **not reviewed by a lawyer**). Security reports: GitHub private vulnerability reporting (enabled). Images: five 1280×800 renders of the panel page and a 440×280 promo tile in `store/screenshots/` (labelled renders; real-window screenshots still recommended). Missing: developer account, dashboard answers confirmed by the owner. |
| 9 | Evidence: claims link to reproducible results and state limits | **Verified locally** | README → `docs/public-site-report.md`, `docs/compatibility.md`, `eval/results/`; `docs/known-limitations.md`. |
| 10 | Licence and attribution | **Verified locally** | MIT `LICENSE`; each artifact carries LICENSE + third-party notices for what it bundles. |
| 11 | Release integrity | **Verified end to end** | **v0.1.2** published 2026-11-23 as a pre-release from commit 6d0b101 (CI green on all five jobs, [run 45128313242](https://github.com/dilipna/AnyMCP/actions/runs/45128313242): 169/169 unit and 67/67 browser tests on each, artifacts identical on every job and locally): dry run on the draft passed (run 45128955421); on publication all 7 files were identical to a clean build from the tag and attestations were signed for the 3 artifacts (run 45251293145; Rekor log index 4056249726); anonymous downloads match `SHA256SUMS.txt`, `gh attestation verify` succeeds for all three (signer: release.yml at refs/tags/v0.1.2, commit 6d0b101), an altered copy is rejected. **v0.1.1** published 2026-11-17 as a pre-release from commit 7eeea36 (CI green on all five jobs, artifacts identical everywhere): dry run on the draft passed (run 44152874404); on publication all 7 files were identical to a clean build from the tag and attestations were signed for the 3 artifacts (run 44156695564; Rekor log index 3951868767); anonymous downloads match `SHA256SUMS.txt`, `gh attestation verify` succeeds for all three, an altered copy is rejected. **v0.1.0**: v0.1.0 published 2026-11-16 as a pre-release from commit 00b0945 (CI green on all five jobs). `.github/workflows/release.yml` rebuilt it from the tag, found all 7 attached files byte-identical to that clean build and signed SLSA build-provenance attestations for the extension ZIP, bridge file and npm package (run 44007518598; Rekor log index 3940663943). Files downloaded anonymously from the release match `SHA256SUMS.txt`, `gh attestation verify <file> --repo dilipna/AnyMCP` succeeds for all three (signer: release.yml at refs/tags/v0.1.0), and a copy with one byte appended is rejected. Before publishing, dry runs on the draft passed, and a deliberately altered asset was caught and nothing signed (runs 43830492552, 43830621081, 43926730886, 43931968843, 44007419692). The release ZIP, unzipped and loaded unpacked in Chromium, starts and renders the side panel with no page errors. |
| 12 | Static analysis | **Verified locally** | CodeQL (extended security queries) on every push, JavaScript/TypeScript and workflows. First run: 0 alerts in the extension or bridge; 6 in tooling, 4 fixed (evaluation reader's entity decoding and tag removal, CI token permissions), 2 open for the owner to decide (intended report writes in two developer scripts). |

| 13 | **0.2.0 Instant mode** (any website, one click, in the person's tab) | **Verified end to end** (synthetic site, 8 public practice pages, Claude Code over HTTP and stdio; Chromium, Chrome 158, Edge 158, Brave) / **Prepared but untested** (the real toolbar click) | `e2e/instant.spec.ts` 7/7, `e2e/instant-webapps.spec.ts` 4/4 (in the 92/92 browser suite, Chromium 158, 2026-11-28); `npm run eval:instant -- --with-claude`: 18/18 checks equal to independent readings, Claude Code exact titles (`eval/results/instant-sites-2026-11-28T09-55-24`); `npm test` 245/245; package reproducible, packed bridge serves the Instant tools over stdio. **Owner:** the real click on the toolbar icon and the page menu item (`activeTab`) cannot be automated: `docs/manual-release-test.md` Part 1b. Decision record: `docs/decisions.md` D17. |

## Verified commands (2026-11-14 unless a row says otherwise)

| Check | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | clean |
| Unit + integration, incl. property-based tests (2026-11-16) | `npm test` | 160/160 (fuzz suites at 400 cases per property; 25,000-case protocol runs with three seeds and 2,000-request network runs with nine seeds also passed) |
| Browser suite, Playwright Chromium 158 | `npm run test:e2e` | 67/67 |
| **0.1.3 candidate in Google Chrome 158.0.8127.37 + Claude Code 2.1.207**, fifteen practice pages, adding the typed hockey search (2026-11-27, code of a42b4bd, not published; source tree 989f8f24…) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:public -- --chrome --with-claude` | 81/81; 34/34 runs, both slow-page checks, revocation 15/15; Claude Code HTTP ✓ and stdio ✓ (`eval/results/public-sites-2026-11-27T23-51-11`) |
| **0.1.3 candidate** with dropdown, label and recording fixes: fourteen practice pages, adding the quotes search form (2026-11-27, commit cea701f, not published; source tree d692426f…) | `npm test` / `npm run test:e2e` / `npm run package -- --verify` / `npm run eval` / `npm run eval:public` | 212/212 / 81/81 / byte-identical (zip af64e3b4…; bridge bc0406e3… and permissions unchanged) / 170/170, 0 false success, 0 unapproved (`eval/results/fixture-chromium-2026-11-27T18-49-51`) / 32/32 runs, both slow-page checks, revocation 14/14 (`public-sites-2026-11-27T19-03-42`) |
| Thirteen practice pages, adding the AJAX test shop (2026-11-27, code of e373de1: source tree 72b00260…) | `npm run eval:public` | 29/29 runs, both slow-page checks, revocation 13/13 (`eval/results/public-sites-2026-11-27T18-26-33`). The same shop with the new-content rule switched off for one run: pages 3 and 5 returned page 1's cards with status success (`public-sites-2026-11-27T18-22-08`) |
| **0.1.3 release candidate, with the panel fixes** (2026-11-27, commit 7fcab30, not published; source tree 87f90163…) | same commands | 212/212 / 79/79 / byte-identical (zip 9fbd254c…, bridge bc0406e3… unchanged, permissions summary unchanged) / 3/3 / PASS / 170/170, 0 false success, 0 unapproved (`eval/results/fixture-chromium-2026-11-27T17-17-18`) / 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-27T17-28-21`) |
| **0.1.3 release candidate** (2026-11-25, commit 5a48c16, not published; source tree ed873e65…) | `npm test` / `npm run test:e2e` / `npm run package -- --verify` / `npm run package:check` / `npm run smoke:stdio` / `npm run eval` / `npm run eval:public` | 209/209 / 79/79 / byte-identical (zip ed72216b…, bridge bc0406e3…, npm 4758a284…; permissions summary unchanged from 0.1.2) / 3/3 / PASS / 170/170, 0 false success, 0 unapproved (`eval/results/fixture-chromium-2026-11-25T19-16-29`) / 25/25, both slow-page checks, revocation 12/12 (`public-sites-2026-11-25T19-27-23`) |
| Browser suite and twelve practice pages in Google Chrome 158.0.8127.37 + Claude Code 2.1.207 (2026-11-25, code of 23981ab) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e`; `npm run eval:public -- --chrome --with-claude` | 79/79; 25/25 runs, both slow-page checks, revocation 12/12; Claude Code HTTP ✓ and stdio ✓ (`eval/results/public-sites-2026-11-25T10-04-22`) |
| Browser suite, Google Chrome 157.0.8103.79 (2026-11-23, at a1c4d85) | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e` | 71/71 |
| Nine practice pages in Google Chrome 157.0.8103.79 + Claude Code 2.1.207 (2026-11-23, at a1c4d85, clean tree) | `npm run eval:public -- --chrome --with-claude` | 20/20 runs, slow-page check, revocation 9/9; Claude Code HTTP ✓ and stdio ✓ (`eval/results/public-sites-2026-11-23T22-07-25`) |
| Browser suite, Google Chrome 157.0.8103.52 | `ANYMCP_E2E_BROWSER=chrome npm run test:e2e` | 67/67 |
| Browser suite, Microsoft Edge 157.0.4341.60 (2026-11-16) | `ANYMCP_E2E_BROWSER=msedge npm run test:e2e` | 67/67 |
| Browser suite, Brave 1.99.57 / Chromium 157.0.8103.79 (2026-11-16) | `ANYMCP_E2E_BROWSER=brave npm run test:e2e` | 67/67 |
| Public sandboxes in Edge and Brave (2026-11-16) | `ANYMCP_E2E_BROWSER=msedge\|brave npm run eval:public` | 7/7 and revocation 3/3 in each |
| Fixture evaluation (protocol v2) | `npm run eval` | 170/170 correct |
| Public sandboxes + Claude Code | `npm run eval:public -- --with-claude` | 7/7 SDK runs equal an independent reading; revocation 3/3; Claude Code HTTP ✓, stdio ✓ |
| Public sandboxes in branded Chrome | `npm run eval:public -- --chrome` | 7/7, revocation 3/3 |
| Twelve practice pages and the fixture, new content = the value's own elements changed (2026-11-25, code of 23981ab: source tree 3a706f6a…) | `npm run eval:public` / `npm run eval` / `npm test` / `npm run test:e2e` / `npm run package -- --verify` | 25/25 runs, both slow-page checks, revocation 12/12 (`eval/results/public-sites-2026-11-25T09-55-48`) / 170/170, 0 false success, 0 unapproved (`fixture-chromium-2026-11-25T09-44-55`) / 209/209 / 79/79 / byte-identical |
| Twelve practice pages and the fixture, new-content rule limited to values recorded as changed (2026-11-25, code of 1943928: source tree f23d077b…) | `npm run eval:public` / `npm run eval` / `npm test` / `npm run test:e2e` / `npm run package -- --verify` | 25/25 runs, both slow-page checks, revocation 12/12 (`eval/results/public-sites-2026-11-25T09-35-46`) / 170/170, 0 false success, 0 unapproved (`fixture-chromium-2026-11-25T09-24-50`) / 208/208 / 79/79 / byte-identical |
| Twelve practice pages and the fixture after the hidden-text, number and new-content fixes (2026-11-25, code of 17967c9: source tree 136d6916…) | `npm run eval:public` / `npm run eval` | 25/25 runs, both slow-page checks, revocation 12/12 (`eval/results/public-sites-2026-11-25T09-15-36`) / 170/170, 0 false success, 0 unapproved (`fixture-chromium-2026-11-25T09-02-24`) |
| Twelve practice pages, again after the merged-cell and number fixes (2026-11-25, code of b55f22c: source tree 95dc02d7…) | `npm run eval:public` / `npm run eval` | 25/25 runs, both slow-page checks, revocation 12/12 (`eval/results/public-sites-2026-11-25T08-42-14`) / 170/170, 0 false success, 0 unapproved (`fixture-chromium-2026-11-25T08-30-53`) |
| Twelve practice pages on five public practice sites, two with clicks, one a 180 KB page with a 50 x 50 table, Playwright Chromium (2026-11-25) | `npm run eval:public` | 25/25 runs equal an independent reading or stop safely; both slow-page checks; revocation 12/12 (`eval/results/public-sites-2026-11-25T06-19-46`, code of 39f4141: source tree 087ca478…). Same day, the code before 39f4141: the large table returned one column of 50 with status success (`public-sites-2026-11-25T06-03-17`) |
| Eleven practice pages on five public practice sites, two with clicks, Playwright Chromium (2026-11-25) | `npm run eval:public` | 24/24 runs equal an independent reading or stop safely; both slow-page checks; revocation 11/11 (`eval/results/public-sites-2026-11-25T01-50-00`, code of 8cceee9: source tree 99e53c98…) |
| Nine practice pages on five public practice sites, Playwright Chromium (2026-11-23, after the fixes in CHANGELOG "Unreleased") | `npm run eval:public` | 20/20 runs equal an independent reading or stop safely; slow page stops safely at the default timeout and passes after raising it; revocation 9/9 (`eval/results/public-sites-2026-11-23T20-51-52`, clean tree at 05adf6f) |
| Five practice pages on four public sandbox sites, Playwright Chromium (2026-11-18; again 2026-11-23 with 0.1.2 at c16b201) | `npm run eval:public` | 11/11 runs equal an independent reading or stop safely; revocation 5/5 (`eval/results/public-sites-2026-11-18T22-32-10`, `public-sites-2026-11-23T06-47-50`) |
| Reproducible package | `npm run package -- --verify` | byte-identical |
| npm tarball outside the checkout | `npm run package:check` | 7/7 checks |
| Packaged bridge over stdio | `npm run smoke:stdio` | PASS |
| Clean checkout | `node scripts/clean-install-check.mjs` | PASSED |
| CI, 2026-11-16: macOS 26.7 arm64, Ubuntu 26.04 (Node 24.22, 22.23.4 and 20.19.6), Windows Server 2025 | `.github/workflows/ci.yml` ([run 43929412593](https://github.com/dilipna/AnyMCP/actions/runs/43929412593)) | all green: 160/160 unit, 67/67 browser (Chrome for Testing 158), reproducible package, npm tarball 7/7; the three artifacts byte-identical on all five jobs and locally |
| CI, 2026-11-23 at 6d0b101 (the v0.1.2 commit): macOS, Ubuntu (Node 24, 22, 20.19), Windows | `.github/workflows/ci.yml` ([run 45128313242](https://github.com/dilipna/AnyMCP/actions/runs/45128313242)) | all green: 169/169 unit, 67/67 browser, reproducible package, npm tarball 7/7; the three artifacts byte-identical on all five jobs and locally |
| Local checks, Windows 11 (2026-11-23, 0.1.2) | `npm test` / `npm run test:e2e` / `node scripts/clean-install-check.mjs` | 169/169 / 67/67 / PASSED (Windows 11) |
| Local checks, Windows 11 (2026-11-25, code of 17967c9) | `npm run typecheck` / `npm test` / `npm run test:e2e` | clean / 208/208 / 78/78 |
| Local checks, Windows 11 (2026-11-25, code of 39f4141) | `npm run typecheck` / `npm test` / `npm run test:e2e` / `npm run eval` | clean (after a type fix in one new test) / 172/172 / 74/74 / 170/170, 0 false success, 0 unapproved (`eval/results/fixture-chromium-2026-11-25T06-08-45`) |

## Not verified (honest list)

* macOS and Linux by hand (CI runs the automated suites there, not the public sites or a real AI app), Node 21 and
  23 (odd-numbered lines), Chromium browsers other than Chrome, Edge and Brave.
* Claude Desktop, Cursor and other MCP clients.
* **0.2.0:** the real toolbar click that gives Instant mode Chrome's `activeTab` grant, and the page's right-click item (manual release test, Part 1b); real screenshots of Instant mode for the store.
* Chrome's "allow this site" prompt and the docked side panel in a real window. A person runs `docs/manual-release-test.md` (40 minutes) before each store submission to cover them.
* Any signed-in website, any write on a real website, any site beyond the five practice sites (fifteen pages).
* Long-running stability, many tools, very large pages; screen readers; non-English UI.
* Security: no external review or penetration test. In-house property-based fuzzing (protocol code and both bridge
  network endpoints) and automated CodeQL analysis only.

## Owner actions (shortest first)

1. ~~Naming decision~~ **decided 2026-11-14: keep "AnyMCP"** (publish the bridge as `@dilipna/anymcp-bridge`; an
   unrelated npm package `anymcp` exists; a trademark search is still advisable, see `docs/naming-check.md`).
2. ~~Security contact~~ **done 2026-11-15:** GitHub private vulnerability reporting enabled; `SECURITY.md` links it.
3. ~~Push~~ **done 2026-11-15** (history first stripped of pre-rename panel images); CI green on macOS, Ubuntu and
   Windows after three fixes it found (lockfile entries newer npm requires; macOS dropdown keys in three tests; a
   test locator that could click the header's "Running" pill instead of a run).
4. **Run the first-time-user test** with 3–5 people; try Claude Desktop or Cursor with the manual test in the sheet.
5. ~~Host the privacy policy~~ **done 2026-11-15** (GitHub Pages). Still open: a lawyer's review of it, and real
   docked-panel screenshots (list in `docs/quick-start.md`) to supplement the labelled renders.
6. ~~Publish the GitHub release~~ **done 2026-11-16** as a pre-release (owner's decision). ~~Publish to npm~~
   **dropped 2026-11-22** (owner's decision): the bridge is installed from the release address
   (`npx --package=<address> anymcp-bridge`; see `docs/compatibility.md`, "Installing the bridge"). Still open: submit
   the extension (developer account).
7. **CodeQL alerts 5 and 6** (`js/http-to-file-access` in `packages/eval/src/external.ts` and
   `scripts/verify-npm-package.mjs`): both scripts write their own reports, which is their purpose; dismiss them as
   "won't fix" if you agree (Security tab → Code scanning).

## Not done on purpose

Pushing, publishing, deploying, buying anything, contacting anyone, uploading private data, signing in to sites,
submitting forms, sending messages, importing tools from outside the extension, autonomous repair.
