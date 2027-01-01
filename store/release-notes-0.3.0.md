**Developer beta. AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you are on.** Not production software and not independently security-reviewed. See [compatibility](https://github.com/dilipna/AnyMCP/blob/main/docs/compatibility.md) and [known limitations](https://github.com/dilipna/AnyMCP/blob/main/docs/known-limitations.md).

AnyMCP is on the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi). This version also includes everything in 0.2.1.

## What is new in 0.3.0

* **You choose what your AI app may do on each site** ([decision D18](https://github.com/dilipna/AnyMCP/blob/main/docs/decisions.md)). When Instant MCP is on, the side panel asks "What your AI app may do on (site)":
  * **Read only:** it can read and scroll the page. Clicks, typing, choices, keys and opening pages are refused before the page is touched, and the AI app is told to ask you. The banner on the page says "read only".
  * **Ask before risky actions** (the default, as before): anything that looks like buying, sending, deleting or saving asks you first.
  * **Ask before every action:** every click, typing, choice, key press and page change waits for your approval, so nothing depends on the "looks risky" check.
* **New look:** the side panel takes the icon's colours: a violet header with the logo and a gold line, pill-shaped tabs, rounded cards, and a highlighted card for the site Instant is on for. Light and dark themes; every text colour still meets WCAG AA contrast.
* **Security (bridge):** `ws` 8.23.4, fixing four denial-of-service advisories ([GHSA-rx28-c24h-x234](https://github.com/advisories/GHSA-rx28-c24h-x234), [GHSA-w7p6-25gg-jppr](https://github.com/advisories/GHSA-w7p6-25gg-jppr), [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w), [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)). The bridge only listens on your own computer (127.0.0.1), but a local program could reach it before pairing. Restart your bridge from this release.
* **From 0.2.1** (if you use the store version, this is your first update): the new pointer-and-bolt icon, and the extension checks each Instant call's arguments itself.

No change to permissions, to the MCP protocol, or to what data goes where.

## Install from this release

1. **Extension:** install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi) (it updates itself once the store has reviewed this version), or download `anymcp-extension-0.3.0.zip`, unzip it, and in `chrome://extensions` turn on **Developer mode** → **Load unpacked**.
2. **Bridge** (the MCP server, Node.js 20.19 or newer): in a terminal (on Windows, Command Prompt), type `y` if npm asks to install:
   ```
   npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge
   ```
   Or download `anymcp-bridge-0.3.0.mjs` and run `node anymcp-bridge-0.3.0.mjs`.
3. Enter the pairing code in the AnyMCP side panel, connect your AI app (Settings → Show the client command), then open any website and turn Instant on. Step by step: [quick start](https://github.com/dilipna/AnyMCP/blob/main/docs/quick-start.md).

**Already on 0.2.x?** Restart the bridge with the command above, and change the version in your AI app's MCP settings if they name the address. A 0.2.x bridge keeps working with this extension, and the per-site levels work with it too (they live in the extension).

## Verify what you downloaded

`SHA256SUMS.txt` lists the SHA-256 of every file. From this tag, `npm ci && npm run package -- --verify` produces byte-identical files. On publication GitHub Actions rebuilds the release from the tag, confirms the files are identical, and signs build-provenance attestations:

```
gh attestation verify anymcp-extension-0.3.0.zip --repo dilipna/AnyMCP
```

## Evidence

254 unit and integration tests and 96 browser tests (real Chromium, the built extension, the real bridge, the official MCP client; 4 new ones for the per-site levels) pass locally on Windows and in CI on macOS, Linux and Windows. Automated accessibility scans (axe, WCAG 2.1 A/AA) pass in light and dark. The release ZIP passes 16/16 checks in installed Google Chrome, including Read only on a public site (`npm run eval:click`). `npm audit`: 0 vulnerabilities. Real Claude agents on AnyMCP: [Agent Bench](https://github.com/dilipna/AnyMCP/blob/main/docs/agent-bench.md). [Privacy policy](https://dilipna.github.io/AnyMCP/privacy-policy) · [security policy](https://github.com/dilipna/AnyMCP/blob/main/SECURITY.md) · [changelog](https://github.com/dilipna/AnyMCP/blob/main/CHANGELOG.md).
