# Engineering decisions (and how to defend them)

Each entry: the decision, the alternatives rejected, the reason, and the cost.

### D1. Workflows are a closed, declarative vocabulary — not scripts
* **Rejected:** generated JavaScript; a small DSL with expressions/loops/branches; "just let the model drive the browser".
* **Why:** (a) the thing a person reviews must be the thing that runs — a closed set of seven operations can be
  summarised exhaustively and enforced; (b) the Chrome Web Store forbids remotely hosted code and says
  building "an interpreter to run complex commands fetched from a remote source, even as data" is a violation,
  so execution paths must be predetermined in the extension package; (c) no `eval`/`new Function` is possible
  under the MV3 CSP anyway.
* **Cost:** fewer sites are supported (no branching, no loops). Branching is handled narrowly by
  *site-declared terminal states* (`emptyWhen`, `failureWhen`, `sessionExpiredWhen`) checked while waiting.

### D2. The extension is the source of truth; the bridge only gets manifests
* **Rejected:** storing tools in the bridge; letting the assistant create or edit tools.
* **Why:** definitions are created and stored only where the user reviews them. The bridge never receives
  steps, so a compromised bridge or assistant cannot push a new workflow into the browser. Both sides still
  enforce independently (args, enabled, origin, approval) — defence in depth.
* **Cost:** the bridge cannot run anything while the browser is closed.

### D3. Two separate transports: MCP over HTTP, and an authenticated WebSocket to the extension
* **Rejected:** stdio MCP *as the only transport* (each app spawns its own process, which cannot all hold the
  browser's one long-lived socket); one shared endpoint.
* **Why:** one long-lived loopback process serves both; compromising one credential does not grant the other.
  MCP side: loopback bind, Host/Origin validation (DNS-rebinding defence), bearer token (constant-time compare),
  no CORS headers. Extension side: Origin must be `chrome-extension://<id>` **and** equal the id the extension
  claims; first contact needs a one-time pairing code (single-use, expiring, attempt-limited); later contact
  proves possession of the pairing secret with an HMAC over a fresh nonce (the secret is never re-sent).
* **Cost:** the user runs a local process. **Update:** `anymcp-bridge --stdio` now lets apps that start MCP servers
  themselves launch it. It becomes the one bridge if none is running, otherwise forwards to the running one over
  the same authenticated HTTP endpoint, and takes over if that one stops. So there is still exactly one owner of
  the browser socket, and every tool is served by the same handler. A forwarded call is retried only when it
  certainly did not run (connection refused, or 401 after a token change).

### D4. Approval is bound, single-use, and re-checked at the last moment
* **Why:** "approve once" is meaningless if the page can change underneath it. The binding hash covers the
  execution id, tool id + version + definition hash, origin, the element that will be clicked, the arguments
  and the page values the user was shown. The page is polled while the prompt is open; the content script
  re-computes the binding **immediately before the click** and refuses on any mismatch. Only the side panel
  (verified by sender origin — a content script's sender is the web page and is refused) can decide.
* **Verified by:** unit tests on the approval center and sender check; e2e tests that change a shown value,
  rename the target button, and race the approval against a page change.

### D5. Write-ahead intent, and "unknown" is a first-class result
* **Rejected:** retrying a write "because it probably failed"; reporting failure when unsure.
* **Why:** after the click, the only honest answers are *verified success*, *site-reported rejection* or
  *unknown*. See architecture.md.
* **Evidence:** during development the Chromium network stack **re-sent a POST three times** when the server
  reset a reused connection. AnyMCP clicked once. This is why "exactly once" is never promised and why results
  are verified by reading the page, not inferred from the click.

### D6. Mandatory preconditions and postconditions
* **Why:** a tool without an observable postcondition cannot distinguish "worked" from "clicked". The policy
  rejects it. Read tools must also prove the page they read is the page they were asked about (e.g. the
  order id on the page equals the requested id).

### D7. Own tiny schema validator, not Ajv
* **Why:** Ajv compiles schemas with `new Function`, which the extension CSP forbids. The subset used
  (string/number/integer/boolean/array/object, enum, pattern, length, range) is valid JSON Schema, so the same
  schemas are advertised over MCP unchanged. Patterns with catastrophic-backtracking shapes are refused.

### D8. Content script injected on demand, with optional per-site host permissions
* **Rejected:** declared content scripts on `<all_urls>`.
* **Why:** smaller permission surface and faster store review; the user grants one site at a time with
  Chrome's own prompt (`chrome.permissions.request`, from a click). Revoking a site disables its tools.

### D9. AnyMCP works in a tab it owns
* **Why:** it never navigates or acts in a tab the user is working in. The in-page banner and the toolbar
  badge show when it is running; Stop works from the panel and from the page.

### D10. Stored history never contains outputs or URL paths unless opted in
* **Why:** a path like `/orders/A-1012` embeds a value the caller supplied. A privacy test caught this during
  development (the first version stored it); `redactEnvelopeForStorage` is the single rule used by both the
  extension and the bridge.

### D11. Official MCP SDK v2, stateless Streamable HTTP
* v2 (`@modelcontextprotocol/server`) is the current stable line. The handler serves both 2025-era clients
  (what Claude Code 2.1.207 speaks) and the 2026-07-28 revision. Stateless means cancellation cannot rely on
  sessions, so the HTTP layer maps `notifications/cancelled` (and a dropped connection) to the in-flight call.

### D12. Evaluation protocol frozen before results
* See [evaluation-protocol.md](evaluation-protocol.md): scenario catalogue hashed, runner refuses a changed
  catalogue, oracle is the fixture's own log, fixture and external results are kept apart.

### D13. Defaults that favour doing less
* One run at a time; busy ⇒ refuse. Reads may retry (declared, bounded, pre-commit); writes never.
  Tools disabled on any edit until re-tested. Unknown things are reported as unknown.

### D14. A site is allowed from an address the person types, not from tab access
* **Rejected:** the `tabs` permission (Chrome warns "read your browsing history"); `activeTab` (its grant when the
  side panel opens from the toolbar could not be verified in automation); declared content scripts on all sites.
* **Why:** Chrome hides a tab's address from an extension without host access, so the production build could not
  offer "sites you have open" at all (this was a real defect, masked in tests by pre-granted localhost). Naming the
  site explicitly is the smallest permission, and it is the person's clear choice of one exact origin.
* **Cost:** one extra step (paste the address, confirm Chrome's prompt). The "This site" card explains which tabs
  AnyMCP cannot see and why.

### D15. Results carry their source; read-only page tools are allowed
* **Why:** a tool's output is only useful to an AI app if it can be checked. Every envelope has the page's origin and
  path; list and value results can also carry each item's link (`{ text, url }`), with user info and
  credential-looking query parameters removed. A tool may have no recorded action and only read the page it opens
  (a search address with the query in it): these were the most reliable tools on real sites.
* **Cost:** link URLs keep other query parameters (tracking ones included), as found on the page.

### D16. stdio is a forwarder onto the one HTTP bridge
* **Why:** apps that launch MCP servers each start their own process, but only one process can own the browser
  connection. `--stdio` becomes the bridge, forwards to the running one, or takes over when it stops, and only
  retries a call that certainly did not run. Every tool is served by the same HTTP handler.
* **Cost:** a second process hop for stdio apps; a stdio app reads the token from `~/.anymcp` (same trust boundary as
  any program of the user).

### D17. Instant mode: general tools the AI app drives, in the person's own tab (2026-11-28, owner decision)
* **The decision:** the product's headline is now "AnyMCP is a Chrome extension that gives your AI app an instant MCP
  for any website, then and there, in the tab you are on." One click on any page turns on a fixed set of general MCP
  tools for that tab (`site_list`, `site_read`, `site_click`, `site_type`, `site_select`, `site_press_key`,
  `site_go_to`, `site_scroll`, `site_wait_for`). Recorded tools stay, as the way to make a repeatable, reviewed tool.
* **What it reverses, and what it keeps:**
  * **D1** rejected "just let the model drive the browser". For Instant mode the model does choose what to click.
    What D1 protected is kept where it still applies: the vocabulary is closed (nine tools, each performed by bundled
    code; nothing the AI app sends is evaluated), recorded tools are unchanged, and the store's remote-code rule is
    met because every execution path is in the package.
  * **D9** said AnyMCP never acts in a tab the person is working in. Instant mode acts in exactly the tab the person
    turned it on for ("then and there"); recorded tools still use their own tab.
  * **D14** chose a typed address over `activeTab`. Instant mode adds `activeTab` (and `contextMenus` for the page
    menu item): the toolbar icon is now handled in `action.onClicked` (instead of Chrome opening the panel by itself),
    so a real click grants access to that one tab. Chrome keeps the grant across same-site navigation and drops it when
    the tab moves to another site, which is exactly when an Instant session ends. Neither permission shows an install
    warning. Recorded tools still need a permanent, typed per-site permission.
* **Consent model (owner's choice of three):** turning Instant on for a tab is the consent; reading never asks; actions
  that look like buying, paying, sending, posting, deleting, saving, submitting, signing up or out, a button that
  submits a form that sends data (method other than GET), and Enter in a text area or rich text box ask in the panel
  **every time**, bound to the element's fingerprint (the same binding rule as D4). Rejected: approving every action
  (safest, but not "instant"); never asking.
* **Why a fixed tool list, not per-site tools:** MCP clients read the list once when they connect and a stateless HTTP
  server cannot tell them it changed, so per-site tools would appear only after the client reconnects. The bridge
  therefore always lists the Instant tools and the extension decides at call time whether the site is on (D2 still
  holds: the bridge cannot turn anything on).
* **Honest outcomes carry over (D5):** an Instant action, once dispatched, is `unknown_outcome` if the browser goes
  silent; it is never deduplicated by the bridge (two clicks on "Next" are two requests) and never retried by AnyMCP.
* **Cost / residual risk:** the data-changing check is a word-and-form heuristic: an action it does not recognise runs
  without asking (a setting that saves on change, a button with an unusual name). Page text reaches the model, so a
  page can try to steer it (prompt injection); AnyMCP marks the text untrusted and keeps approvals and the one-site
  boundary, but cannot stop a model from being misled. Both are in the known limitations and the threat model.

### D18. The person chooses what the AI app may do on each Instant site (2026-12-31)
* **The decision:** each Instant site gets one of three levels, chosen in the panel's "This site" card: **Read only**
  (`site_read`, `site_scroll`, `site_wait_for` and `site_list` work; `site_click`, `site_type`, `site_select`,
  `site_press_key` and `site_go_to` are refused with `denied` / `tool_disabled`, before the page is touched),
  **Ask before risky actions** (the D17 consent model, unchanged and still the default) and **Ask before every
  action** (every click, typing, choice, key and same-site page change asks in the panel, bound like any other
  approval: to the element's fingerprint, or for `site_go_to` to the exact address, withdrawn if the tab leaves the
  site).
* **Why:** D17's heuristic is the documented gap (known limitation 34): an action it does not recognise runs without
  asking, and prompt injection can aim at exactly those actions (limitation 35). The Agent Bench ablation showed that
  the approval sheet is what stops a hijacked agent. This lets a person put every action behind that sheet, or allow no
  actions, on the sites where it matters, without making the default slower.
* **What it keeps:** D17's default and its rejection of "approve every action" *as the default*; the one-site rule
  (other websites stay refused at every level, without asking); the closed vocabulary; no protocol change (the
  existing `tool_disabled` reason already tells the AI app to ask the person to review permissions). The level lives in
  the session (session storage, gone when Chrome restarts) and starts at the default each time Instant is turned on.
* **Amended 2027-01-02 (after 0.3.0): the level is remembered per site.** Starting at the default every time made the
  person re-choose a stricter level on each visit, and a forgotten re-choice silently loosened the site. A level other
  than the default is now kept in local storage (site address and level only) and Instant starts at it; choosing the
  default again deletes the entry, so the default is never stored. A change applies to every tab Instant is on for on
  that site. Settings lists the remembered sites with **Forget**, which does not loosen a tab that is on right now
  (only the next start). A damaged stored value is ignored (the site starts at the default). Privacy policy and
  CHANGELOG updated (**Data**). Evidence: `e2e/instant-modes.spec.ts` (7 tests), unit tests for the storage rules,
  axe scans of the picker and the Settings list.
* **Evidence:** `e2e/instant-modes.spec.ts` (real Chromium, real bridge, official MCP client; the choices are clicks in
  the real panel; "nothing changed" checked in the page).
