**Developer beta. AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you are on.** Not production software and not independently security-reviewed. "Any website" means ordinary web pages; see [compatibility](https://github.com/dilipna/AnyMCP/blob/main/docs/compatibility.md) and [known limitations](https://github.com/dilipna/AnyMCP/blob/main/docs/known-limitations.md) for the exceptions.

## What is new: Instant MCP

Open any website, click the AnyMCP icon and press **Turn on Instant MCP** (or right-click the page → *AnyMCP: give my AI app this page*). Your AI app can at once use that tab's site with nine general tools: `site_list`, `site_read` (the page as text, every control numbered like `[e12 button "Search"]`), `site_click`, `site_type`, `site_select`, `site_press_key`, `site_go_to`, `site_scroll` and `site_wait_for`. Nothing to record or set up per site; it acts in that same tab, with your own sign-ins.

* **Turning it on is your consent** for that one tab and site. A purple banner with **Stop** stays on the page; Instant ends on Stop, when the tab closes or moves to another site, or when Chrome restarts.
* **Asks you first, every time,** before clicks that look like buying, paying, sending, posting, deleting, saving, submitting or signing up/out, before submitting a form that sends data, and before Enter in a message box. This is a heuristic: an action it does not recognise runs without asking (known limitation 34).
* **Never:** reading or filling password, payment or other secret fields; following links or forms to another website; repeating an action by itself. (If a page's own script moves the tab to another site, Instant ends there and the AI app is told the outcome is unknown.)
* Page text is marked untrusted, but a page can still contain text written to steer an AI model. Keep an eye on what your AI app does.

Recorded tools ("teach a task once, review it, run it") are still there, as the way to make a repeatable, reviewed tool.

## Install from this release

1. **Extension:** download `anymcp-extension-0.2.0.zip` and unzip it. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the unzipped folder. (Not on the Chrome Web Store yet.)
2. **Bridge** (the MCP server, Node.js 20.19 or newer): run this in a terminal (on Windows, Command Prompt); type `y` if npm asks to install:
   ```
   npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.2.0/dilipna-anymcp-bridge-0.2.0.tgz anymcp-bridge
   ```
   It prints a pairing code and the command to connect your AI app. Or download `anymcp-bridge-0.2.0.mjs` and run `node anymcp-bridge-0.2.0.mjs`.
3. Enter the code in the AnyMCP side panel, connect your AI app (Settings → Show the client command), then open any website and turn Instant on. Step by step: [quick start](https://github.com/dilipna/AnyMCP/blob/main/docs/quick-start.md).

The bridge is **not on the npm registry**: install it from this release's address as above. **Both the extension and the bridge must be 0.2.0** for Instant mode; the panel says so if the bridge is older.

## Verify what you downloaded

`SHA256SUMS.txt` lists the SHA-256 of every file. The build is reproducible: from this tag, `npm ci && npm run package -- --verify` produces byte-identical files. When this release is published, GitHub Actions rebuilds it from the tag, confirms the attached files are identical, and signs build-provenance attestations. Check one with the GitHub CLI:

```
gh attestation verify anymcp-extension-0.2.0.zip --repo dilipna/AnyMCP
```

## Data, permissions and security

AnyMCP calls no AI model and sends nothing to its developer. **New in 0.2.0:** in Instant mode the text of the page in a tab you turned on is given to the AI app you connect each time it reads or acts there, and that app may send it to its model provider. New permissions: `activeTab` (a click on the AnyMCP icon or its menu item lets AnyMCP use that one tab while it stays on its site) and `contextMenus` (the menu item); neither shows an install warning. [Privacy policy](https://dilipna.github.io/AnyMCP/privacy-policy) · [security policy](https://github.com/dilipna/AnyMCP/blob/main/SECURITY.md) · [threat model](https://github.com/dilipna/AnyMCP/blob/main/docs/threat-model.md).

## Evidence

246 unit and integration tests and 92 browser tests (real Chromium, the built extension, the real bridge, the official MCP client), 11 of them for Instant mode: turning it on, reading, searching, links, a single-page app, a shadow-DOM button, rich text editors, long pages in parts, scrolling, approvals declined and approved (the site's own log is the judge), secret fields, other websites, Stop. Instant mode on 8 pages of 5 public practice sites with nothing set up per site: 18 of 18 checks passed (9 of them compare what the AI client received with a separately fetched reading of the same page; the other 9 check that a control was found, an action succeeded, text appeared, the page state changed, or a refusal happened); and Claude Code, given only the Instant tools, returned exactly the titles the page shows, over HTTP and over stdio. Also run in installed Google Chrome 158 (full browser suite and public sites), and the Instant browser tests in Microsoft Edge and Brave. Recorded tools: 170 synthetic-site runs with 0 false successes and 0 actions without approval. The toolbar action was checked on this release's ZIP in installed Chrome with Chrome's own DevTools command (no site permission; access kept within the site and dropped on another site), and CI passed on macOS, Linux and Windows. **Not verified by automation:** the page's right-click item, which is on the manual release checklist.

0.1.3 was a release candidate that was never published; all its fixes (honest results on more kinds of page, see the changelog) are part of 0.2.0. Full history: [CHANGELOG.md](https://github.com/dilipna/AnyMCP/blob/main/CHANGELOG.md).

MIT licence for the original code; each artifact includes LICENSE and the notices for the third-party code it bundles.
