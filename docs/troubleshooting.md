# Troubleshooting

## The bridge command does not start

* **Windows PowerShell says "npx.ps1 cannot be loaded because running scripts is disabled on this system".**
  PowerShell's default policy blocks npm's PowerShell scripts. Run the same command in **Command Prompt** instead, or
  type `npx.cmd` instead of `npx`.
* **"404 Not Found" for `@dilipna/anymcp-bridge`.** That command uses a package name; the bridge is not on the npm
  registry. Use the command with the release address from the quick start (`npx --package=https://github.com/…`).
* **"npx: command not found" / "'npx' is not recognized".** Node.js is not installed or not on the PATH: install
  Node.js 20.19 or newer from nodejs.org and open a new terminal.

## The side panel says "Bridge offline" / "Not connected to the bridge"

1. Is the bridge running? Start it with the `npx --package=<release address> anymcp-bridge` command from the quick start (or `anymcp-bridge` if you installed it, or `npm run bridge` in the AnyMCP folder). It must stay open.
2. Did it print *"An AnyMCP bridge is already running on this computer"*? Then one is already there, often started
   by an app such as Claude Desktop (`--stdio`). You do not need a second one; the message shows the pairing code
   and the setup commands for it. If something else uses 47820/47821, choose other ports:
   `npm run bridge -- --mcp-port=48820 --ext-port=48821`, then in the panel *Settings → Connection → advanced*
   use `ws://127.0.0.1:48821/ext` when pairing.
3. Did it print *"The system does not allow listening on port …"* (`EACCES`)? The port is reserved. On Windows,
   Hyper-V, WSL or Docker reserve port ranges, and the ranges can change after a reboot; list them with
   `netsh interface ipv4 show excludedportrange protocol=tcp`. Start the bridge on two free ports
   (`--mcp-port=… --ext-port=…`) and, when pairing, enter `ws://127.0.0.1:<ext-port>/ext` under *Show advanced*.
4. Click **Reconnect now**. AnyMCP also retries by itself (1 s, 2 s, 4 s … up to 15 s).
5. If Chrome asks about **local network access**, choose **Allow**. (Chrome 147+ can gate loopback access; on
   Chrome 157 with default settings we measured no prompt — see `scripts/lna-spike.ts`.) An enterprise policy
   (`LocalNetworkAccessBlockedForUrls`) can block it; ask your administrator.

## "Teach" lists no tabs / I cannot find my site

Chrome only tells AnyMCP the address of a tab on a site you have allowed, so a site you have not allowed yet never
appears in the list. Use **Teach → Allow a website**: paste the site's address (for example
`https://books.toscrape.com`), press **Allow this site**, confirm Chrome's prompt, then open or reload the site in a
tab. Plain `http://` is accepted only for `localhost` / `127.0.0.1`. Tabs that AnyMCP itself uses to run tools are not
offered for recording.

## Instant: "Chrome has not let AnyMCP see this tab" / no Turn on button

Chrome shows AnyMCP a tab only after you click the AnyMCP icon (or its right-click item) **on that tab**. If the panel
was already open when you switched tabs, click the icon again while the tab you want is in front. Browser pages
(`chrome://`), the Chrome Web Store and the PDF viewer can never be used by any extension.

## Instant turned itself off

By design it ends when you press Stop, close the tab, the tab moves to another website (Chrome withdraws its
permission then), the extension is reloaded or updated, or Chrome restarts. Click the icon and turn it on again.

## My AI app has no site_* tools, or they say the extension is too old

The Instant tools need a bridge **and** an extension of version 0.2.0 or newer. The panel warns when the bridge is older; restart the
bridge from the latest release and reconnect your AI app (most apps read the tool list when they connect).

## An Instant action asked for approval that I did not expect (or did not ask when I expected)

The check is a heuristic on the control's name and its form (known limitation 34): "Remove filter" can ask; an
icon-only button or a setting that saves the moment it changes does not.

## Pairing fails

* *"That pairing code is not correct."* Enter the 8 digits exactly as the bridge printed them (spaces are fine).
* *"…expired" / "Too many wrong attempts."* The bridge issued a **new** code. Its terminal shows it; if an app
  started the bridge in the background, run `anymcp-bridge` (or `npm run bridge`) in a terminal to see it.
* *"The bridge no longer recognises this browser."* The bridge's state was reset or you ran *Revoke*. Pair again.
* To pair a different browser profile, stop the bridge and delete its state folder (`%USERPROFILE%\.anymcp` on
  Windows, `~/.anymcp` elsewhere), then start it again.

## My assistant can't see the tools

* Tools appear only after you **enable** them (*Tools → open a tool → Enable*), which requires a successful test.
* The assistant must be connected with the bridge's current token. After *Disconnect the AI client* or
  *Revoke everything* the token changes — run the client command again (*Settings → Show the client command*).
* Claude Code: `claude mcp list` should show `anymcp` as connected. Remove and re-add if the token changed:
  `claude mcp remove anymcp` then the new `claude mcp add …`.
* Apps that start AnyMCP themselves (`--stdio`) need no token. Ask the assistant to call **`anymcp_status`**: it says
  whether the browser is paired and connected and how many tools are enabled. The app's MCP log shows the bridge's
  messages (they go to stderr). To disconnect such an app, remove `anymcp` from its MCP settings: *Disconnect the AI
  client* rotates the HTTP token, which these apps do not use.

## A tool worked once, then stops with "page does not match"

Look at the tool's **How success is verified** section. A check that contains a number (a result count such as
"21 items", a date, a price) only matches when that number is the same; the review screen warns about this. Re-record
and mark a part of the page without numbers. Tools that find elements by layout (CSS, flagged "may break if the site
changes") stop when the site's markup changes; re-record them.

## A run says "Stopped safely" / `precondition_failed`

Read the message: it names what did not match.
* **"expired session"** — sign in to the website in Chrome, then ask again. AnyMCP never signs in for you.
* **"could not find / matches more than one"** — the page changed or the locator is too loose. Open the tool →
  *Test it*. If it fails, *Edit…* (creates a new version) or re-record. AnyMCP never rewrites an enabled tool.
* **"wrong site"** — the page redirected to a different website; AnyMCP stopped on purpose.
* **"The requested choice is not in that dropdown"** — the value the assistant asked for is not offered on the page
  now. For a dropdown whose choices depend on an earlier one (cities after a region), that is the honest answer for
  that combination; if the tool refuses values that do exist, use **Accept any text instead** on that input when
  reviewing (a new version).
* **"The page still showed what it showed before the last action"** — after a click or a choice on the page, the
  result you marked never changed within the per-step timeout. The site may be slow (raise **Per-step timeout** in the
  tool editor), or it showed the same result as before without drawing it again.

## "Unknown outcome"

The action was started but AnyMCP could not confirm it. **Open the website and check.** AnyMCP will not repeat
it. If the change is not there and you still want it, ask your assistant again (for tools with the
"this draft is not already there" precondition, a repeat is safe).

## Recording does not capture something I typed

Password, payment (card number, expiry, security code), token and one-time-code or verification-code fields — and
anything marked `data-anymcp-ignore` — are skipped on purpose (the panel counts them). AnyMCP recognises them by
field type, by any `autocomplete` hint (for example `billing cc-exp`), and by words in the field's name, id or label. Everything else is recorded only while the tab is on the approved site.

After a link, a form or a dropdown opens a new page, wait until the red "AnyMCP is recording" banner is back
(usually well under a second): what you do before it returns is not recorded. Values filled in by the page's own
scripts are not recorded either, only what you type, choose or click yourself.

## "Allow this site" does nothing

Chrome shows its own permission prompt near the address bar; it needs a click inside the side panel. If you
dismissed it, click **Allow this site** again.

## Extension won't load

* Choose `packages/extension/dist/prod` (the folder with `manifest.json`), after `npm run build`.
* Chrome must be 116 or newer (side panel + WebSocket keep-alive).
* Branded Chrome 137+ ignores `--load-extension` on the command line; use *Load unpacked* in `chrome://extensions`.

## Windows notes

* Use PowerShell or Git Bash. Paths with spaces are fine; keep the repository out of OneDrive-synced folders if
  `npm ci` is slow or hits locked files (`node_modules` is large).
* Bridge state: `%USERPROFILE%\.anymcp\state.json` (the user-profile ACL protects it; there is no `chmod`).

## Collecting diagnostics for a bug report

*Settings → Privacy → Capture developer diagnostics on failures* (off by default) stores a short outline of
visible control names (digits masked, no field values, no passwords). Run details also show *Developer
details* with step ids and reason codes. Never paste your bridge token into a bug report.
