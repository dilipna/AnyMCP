# Chrome Web Store listing — LIVE since 2026-12-08 (first store version: the earlier release, check-mark icon)

> The owner reported submitting the first store version for review on 2026-12-05 and that it is live on the store as of 2026-12-08: https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi The package uploaded is the release ZIP (earlier check-mark
> icon inside); which store icon image was uploaded is not recorded. The owner decided to keep the name "AnyMCP" although an
> unrelated npm package called `anymcp` exists (`docs/naming-check.md`). Items in [BRACKETS] are owner tasks.

## Item

* **Name:** AnyMCP Extension (the manifest name)
* **Summary (≤ 132 characters, equals the manifest `description`, 127 characters):**
  `An instant MCP for any website, right there in your Chrome. Your AI app reads and uses the page. Needs the local AnyMCP bridge.`
* **Category:** Developer Tools
* **Language:** English
* **Visibility:** [OWNER: Unlisted for the first submission is recommended]

## Detailed description

> **AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you are on.**
>
> AnyMCP is for people who use AI apps that support the Model Context Protocol (MCP), such as Claude Code. Open any
> website, click the AnyMCP icon and choose Turn on Instant MCP (or right-click the page). Your AI app can at once read
> that page and click, type, choose options and move around the site, in that same tab, with your own sign-ins.
> Nothing to record or set up per site.
>
> **Requires the AnyMCP bridge**, a small free program you run on your computer (Node.js 20.19 or newer). The bridge
> is the MCP server your AI app connects to; the extension does nothing useful without it. Setup is once: start the
> bridge with one command from the project's GitHub releases page, pair it with a one-time code, and add it to your AI
> app's settings.
>
> **How it works**
> 1. Start the bridge and pair it with the extension (once).
> 2. On any website, click the AnyMCP icon and choose Turn on Instant MCP.
> 3. Ask your AI app to use the site. It sees the page as text with numbered controls and uses tools such as
>    site_read, site_click and site_type.
> 4. For a task you repeat, you can also teach it once: it becomes its own reviewed, tested tool.
>
> **You stay in control**
> * Instant is turned on tab by tab, and each tab only for its own site. It ends when you press Stop, close the tab or leave the site.
> * Anything that looks like buying, paying, sending, posting, deleting, saving or submitting asks for your approval in
>   the browser every time, showing the exact action.
> * For each site you choose what your AI app may do: read only, ask before risky actions (the default), or ask before
>   every action.
> * A visible banner with a Stop button is shown on the page while your AI app may use it.
> * Password and payment fields are never read or filled. Your sign-ins stay in your browser.
> * If AnyMCP cannot confirm a result it says so ("unknown outcome") and never repeats an action by itself.
>
> **Good to know**
> * AnyMCP calls no AI model and has no account. Page content goes to the AI app you connect, which may send it to its
>   model provider under its own policy. Websites can contain text written to mislead AI models: AnyMCP marks page text
>   as untrusted, but your AI app decides what to do with it.
> * It works on ordinary web pages: text, links, buttons, text boxes, dropdowns, checkboxes, lists, tables, and pages
>   drawn by JavaScript. Chrome does not let any extension use browser pages or the Chrome Web Store, and AnyMCP cannot
>   see inside frames from other websites, canvas drawings, file uploads or CAPTCHAs. Some sites ignore simulated
>   clicks and keys.
> * Developer beta: not audited, not production software.
>
> AnyMCP is independent, open-source software (MIT) and is not affiliated with Google or Anthropic.

## Single purpose

"Give the user's own MCP-compatible AI app tools to read and use the websites the user chooses, in the user's browser."

## Permission justifications (dashboard "Privacy practices" tab)

| Permission | Justification |
|---|---|
| `storage` | Saves your settings, the bridge pairing, the tools you teach, your allowed-site list and run history on your computer; remembers which tabs you turned Instant on for until Chrome closes. |
| `sidePanel` | The whole interface (Instant MCP for this site, approval prompt, run history, teaching, settings) is the side panel. |
| `activeTab` | When you click the AnyMCP icon or its page menu item on a tab, AnyMCP may use that one tab while it stays on that site, so you can turn Instant MCP on for it. No access to other tabs, and none at all until you click. |
| `contextMenus` | Adds one item to the page's right-click menu: "AnyMCP: give my AI app this page (Instant MCP)". |
| `scripting` | Injects the content script that reads the page and performs the requested click or typing, only into a tab you turned Instant on for (or a site you allowed for taught tools). No content script is declared for all sites. |
| `alarms` | Wakes the extension regularly (every 30 seconds on current Chrome) so it can reconnect to the bridge on your computer after Chrome suspends it. |
| Optional host permissions `http://*/*`, `https://*/*` | **None granted at install.** Requested for **one exact site at a time**, only if the user chooses "Allow this site permanently" for taught tools, through Chrome's prompt. Instant mode does not need it. |
| Host permissions (required) | **None.** |
| Remote code | **No.** All code is bundled in the extension. The AI app can only ask for a fixed set of actions (read the page, click, type, choose, press a key, scroll, open an address on the same site), each performed by bundled code; taught tools are data interpreted by seven bundled operations. Nothing is downloaded or evaluated. |

**Data usage (dashboard):** *Website content*: handled only in tabs the user turned Instant on for and on sites the
user allowed, to provide the feature; passed to the bridge on the same computer and to the AI app the user connected;
not collected by the publisher. *User activity*: while the user records a task, their trusted clicks and typed values
on the allowed site are held in Chrome's memory-only session storage for review; typed values are not saved unless the
user makes one a fixed value; never sent to the publisher. *Web history*: the address of a page is seen only in a tab
the user turned Instant on for, or on a site the user allowed; each run passes the page's origin and path to the bridge,
and link addresses to the AI app; browsing history is not read. Both are ticked because Google's user-data FAQ (Q3)
requires disclosure "even when data is processed or stored locally on a user's device". *Authentication information,
personally identifiable information, health, financial, location, personal communications*: not collected as
categories (password and payment fields are never read; other personal details reach the AI app only as part of a page
the user chose to turn on, disclosed as website content). Not sold, not used for unrelated purposes, not used for
creditworthiness. [OWNER: confirm each answer against the dashboard's own descriptions of the categories.]

**In-product disclosure and consent** (Disclosure Requirements policy). Before the user connects an AI app (the
Connect step on first run, and Settings) the side panel states what that app will receive and that it may pass it to
its model provider, with a link to the privacy policy. The Turn on Instant MCP card says, before the click, that the AI
app can then read the page and act in that tab, and what asks first; turning it on is the user's affirmative choice, per
tab. Next to each taught tool's Enable button it says the same for that tool.

**Limited Use.** The privacy policy carries the affirmative Limited Use statement (section "Children, sale of data,
advertising"); tick the Limited Use certification in the dashboard's Privacy practices tab.

**Local companion.** The extension connects to a program the user runs on the same computer (`ws://127.0.0.1`).
Stated in the description and in the privacy policy.

**Why `activeTab` and not `tabs` or all-sites access:** `activeTab` gives access to one tab only after the user clicks
AnyMCP on it, and Chrome drops it when the tab moves to another site. The extension still cannot see browsing history.

## Assets

| Asset | Status |
|---|---|
| Icon 128×128 | `store/icon-128.png` (source `store/icon.svg`). In the ZIP from the second store version on; the first store version still had the earlier check mark |
| Screenshots 1280×800 | 5 images, `store/screenshots/01-…05-*.png`: renders of the real extension's side-panel page with synthetic data, each labelled as a render (`scripts/store-assets.ts`). 01 shows Instant MCP turned on, 02 an Instant approval, 05 the per-site levels. Real screenshots of the docked panel in a Chrome window are still recommended (automation cannot capture it; shot list in `docs/quick-start.md`) |
| Small promo tile 440×280 | `store/screenshots/promo-small-440x280.png` |
| Privacy policy URL | https://dilipna.github.io/AnyMCP/privacy-policy (GitHub Pages from `docs/privacy-policy.md`; not reviewed by a lawyer) |
| Homepage URL | https://github.com/dilipna/AnyMCP |
| Support URL | https://github.com/dilipna/AnyMCP/issues (security reports: private form linked from `SECURITY.md`) |
| Developer contact email | Set and verified in the developer account, not here. Google requires a verified contact email before publishing |
| Upload | `release/anymcp-extension-<version>.zip` from `npm run package` (includes LICENSE and third-party notices) |
| Dashboard copy | `store/dashboard-copy.txt`: every field above as plain text to paste, in dashboard order; a unit test keeps its version, bridge address and wording equal to this file |

## Test instructions (dashboard "Test instructions" tab)

No account or credentials are needed; everything below uses a public practice site.

> AnyMCP needs its local companion program (the "bridge") to do anything. To test:
> 1. Install Node.js 20.19 or newer. In a terminal (on Windows, Command Prompt) run:
>    `npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge`
>    and type `y` if asked. It prints an 8-digit pairing code. Leave it running.
> 2. Click the AnyMCP toolbar icon to open the side panel. In Getting started, enter the code and press Pair. The
>    header shows "Bridge connected".
> 3. Open `https://books.toscrape.com` in a tab, click the AnyMCP toolbar icon, and press Turn on Instant MCP. A purple
>    banner appears on the page.
> 4. Connect an MCP client (for example Claude Code, with the command shown in Settings → Show the client command) and
>    ask it: "Use site_read and site_click to open the Poetry category and list the first five titles."
>    No MCP client or account? Use the MCP project's free Inspector in a second terminal instead. Windows:
>    `npx -y @modelcontextprotocol/inspector --cli --connect-timeout 120000 cmd /c npx -y --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge --stdio --method tools/call --tool-name site_read`
>    macOS or Linux:
>    `npx -y @modelcontextprotocol/inspector --cli --connect-timeout 120000 npx -y --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge --stdio --method tools/call --tool-name site_read`
>    It prints the page as text, each control numbered like `[e25 link "Poetry"]`. Run the same command again with
>    `--tool-name site_click --tool-arg ref=e25` at the end in place of `--tool-name site_read` (use the number shown for
>    Poetry): the tab moves to the Poetry page and its titles are printed.
> 5. Press Stop on the banner (or Turn off in the panel): the client is told Instant is off.
> Settings → Revoke all access undoes everything. Source and documentation: https://github.com/dilipna/AnyMCP

## Likely reviewer questions

Draft answers, for replies to a reviewer or an appeal. Facts checked 2026-11-30 against the first store version's ZIP (SHA-256
4045e5f0…) and Google's pages (developer.chrome.com/docs/webstore: cws-dashboard-privacy, program-policies/user-data-faq,
troubleshooting).

1. **Why `activeTab`, `scripting` and `contextMenus`?** AnyMCP has no website access until the user clicks its icon or
   its page menu item on a tab. Chrome then grants that one tab and withdraws it when the tab moves to another site.
   The content script is injected only into that tab; a banner with a Stop button is shown on the page. No `tabs`
   permission, no host permissions at install, no content script declared for all sites.
2. **Why the broad *optional* host patterns?** None are granted at install. For taught tools only, Chrome's own prompt
   asks for one exact site at a time; Chrome requires the pattern to be declared before any site can be requested at
   run time. Instant mode does not use them.
3. **The AI app sends commands: is that remote code?** No. It can only call nine fixed `site_*` tools, each with a fixed
   input format. The local bridge checks every call against that format before anything reaches the browser
   (`packages/bridge/src/runs.ts`; test: `packages/bridge/test/instant.integration.test.ts`), the extension refuses any
   other tool name (`packages/extension/src/background/instant.ts`), and every action is performed by bundled code. Taught tools are data interpreted by seven bundled
   operations. The built ZIP contains no `eval`, no `Function(` constructor and no remote imports, and its content
   security policy is `script-src 'self'`.
4. **User data travels over plain `ws://`.** Only to `127.0.0.1`: a program the user runs on the same computer,
   authenticated with a pairing secret. The user-data FAQ (Q16) says the secure-transmission requirement "does not apply
   to transmissions between a Chrome extension or app and a native program on the same computer."
5. **Where does page content go?** To the bridge on the user's computer, then to the AI app the user connected. The
   publisher receives nothing (no server, analytics or account). The side panel says this before the user connects an
   AI app and before Instant is turned on (see "In-product disclosure and consent" above).
6. **"It does not work."** The extension needs the bridge (Node.js 20.19+) and an MCP client; see the test
   instructions. A reviewer without an MCP client or account can use the MCP Inspector commands given there (checked
   on Windows with the release ZIP and the release bridge package: tools listed, page read 20/20 titles, Poetry link
   clicked and read 19/19, `eval/results/instant-inspector-2026-11-30T20-15-04`; the macOS/Linux form has not been run). [OWNER: an unlisted screencast of the Instant flow, linked in the test instructions, lowers this risk.]
