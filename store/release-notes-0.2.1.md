**Developer beta. AnyMCP is a Chrome extension that gives your AI app an instant MCP for any website, then and there, in the tab you are on.** Not production software and not independently security-reviewed. See [compatibility](https://github.com/dilipna/AnyMCP/blob/main/docs/compatibility.md) and [known limitations](https://github.com/dilipna/AnyMCP/blob/main/docs/known-limitations.md).

AnyMCP is now on the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi). This is a small update to 0.2.0.

## What is new in 0.2.1

* **New icon:** a pointer with a lightning bolt replaces the check mark.
* **Fix:** the extension now checks each Instant call's arguments itself before touching the tab. Before, only the bridge checked them, so a malformed request from a paired program could reach the page (a wrong type waited 10 seconds for a timeout; an address over 2000 characters was attempted and reported as an unknown outcome).
* **Security (bridge):** `ws` 8.23.1 ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr): memory exhaustion through unbounded automatic pong replies). The bridge only listens on your own computer (127.0.0.1), but a local program could reach it before pairing.

No change to permissions or to what data goes where.

## Install from this release

1. **Extension:** install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/anymcp-extension/noogpeicdphiglmgfmhhoegdoekecmpi) (it updates itself), or download `anymcp-extension-0.2.1.zip`, unzip it, and in `chrome://extensions` turn on **Developer mode** → **Load unpacked**.
2. **Bridge** (the MCP server, Node.js 20.19 or newer): in a terminal (on Windows, Command Prompt), type `y` if npm asks to install:
   ```
   npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.2.1/dilipna-anymcp-bridge-0.2.1.tgz anymcp-bridge
   ```
   Or download `anymcp-bridge-0.2.1.mjs` and run `node anymcp-bridge-0.2.1.mjs`.
3. Enter the pairing code in the AnyMCP side panel, connect your AI app (Settings → Show the client command), then open any website and turn Instant on. Step by step: [quick start](https://github.com/dilipna/AnyMCP/blob/main/docs/quick-start.md).

**Already on 0.2.0?** Restart the bridge with the command above, and change `0.2.0` to `0.2.1` in your AI app's MCP settings if they name the address. A 0.2.0 bridge keeps working with this extension.

## Verify what you downloaded

`SHA256SUMS.txt` lists the SHA-256 of every file. From this tag, `npm ci && npm run package -- --verify` produces byte-identical files. On publication GitHub Actions rebuilds the release from the tag, confirms the files are identical, and signs build-provenance attestations:

```
gh attestation verify anymcp-extension-0.2.1.zip --repo dilipna/AnyMCP
```

## Evidence

251 unit and integration tests and 92 browser tests (real Chromium, the built extension, the real bridge, the official MCP client) pass locally on Windows and in CI on macOS, Linux and Windows. `npm audit`: 0 vulnerabilities. [Privacy policy](https://dilipna.github.io/AnyMCP/privacy-policy) · [security policy](https://github.com/dilipna/AnyMCP/blob/main/SECURITY.md) · [changelog](https://github.com/dilipna/AnyMCP/blob/main/CHANGELOG.md).
