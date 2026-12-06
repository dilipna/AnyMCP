> Never published (superseded by 0.2.0): the download addresses below do not exist.

**Developer beta.** Teach a website task once in your own Chrome, review it, and let your AI app run it as an MCP tool. Not production software, not independently security-reviewed, and it does not work on every website: see [compatibility](https://github.com/dilipna/AnyMCP/blob/main/docs/compatibility.md) and [known limitations](https://github.com/dilipna/AnyMCP/blob/main/docs/known-limitations.md).

## Install from this release

1. **Extension:** download `anymcp-extension-0.1.3.zip` and unzip it. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the unzipped folder. (Not on the Chrome Web Store yet.)
2. **Bridge** (the MCP server, Node.js 20.19 or newer): run this in a terminal (on Windows, Command Prompt). npm fetches the bridge package attached to this release; type `y` if it asks to install:
   ```
   npx --package=https://github.com/dilipna/AnyMCP/releases/download/v0.1.3/dilipna-anymcp-bridge-0.1.3.tgz anymcp-bridge
   ```
   It prints a pairing code and the command to connect your AI app. Or download `anymcp-bridge-0.1.3.mjs` and run `node anymcp-bridge-0.1.3.mjs`. The side panel shows the same command.
3. Continue with the [quick start](https://github.com/dilipna/AnyMCP/blob/main/docs/quick-start.md#3-start-the-bridge-and-pair), step 3 onwards: enter the code in the AnyMCP side panel, connect your AI app, allow a site, teach and enable a tool.

The bridge is **not on the npm registry**: install it from this release's address as above, not by package name.

## Verify what you downloaded

`SHA256SUMS.txt` lists the SHA-256 of every file. The build is reproducible: from this tag, `npm ci && npm run package -- --verify` produces byte-identical files (checked on macOS, Linux and Windows in CI). When this release is published, GitHub Actions rebuilds it from the tag, confirms the attached files are identical to that clean build, and signs build-provenance attestations for the extension ZIP, the bridge file and the bridge package. Check one with the GitHub CLI:

```
gh attestation verify anymcp-extension-0.1.3.zip --repo dilipna/AnyMCP
```

## Data and security

AnyMCP calls no AI model and sends nothing to its developer; results go only to the AI app you connect. [Privacy policy](https://dilipna.github.io/AnyMCP/privacy-policy) · [security policy and private vulnerability reporting](https://github.com/dilipna/AnyMCP/blob/main/SECURITY.md) · [threat model](https://github.com/dilipna/AnyMCP/blob/main/docs/threat-model.md).

## What changed since 0.1.2

This release is about honest results: every fix below was found on a real practice website or a reproduction of one, and each had a test that failed before the fix.

**A tool could report success with wrong data. Fixed:**
* After a click that stays on the page (filters, tabs, page buttons, searches in web apps), the results shown *before* the click could be returned as the new ones. Values the recorder sees change after your click now wait for the page to show the new result; if it never does, the tool stops instead.
* Tables with merged cells put values under the wrong heading; tables whose headings are numbers (years, 1 to 50) returned one column; hidden sort keys inside cells were read as part of the value.
* Numbers were misread: "12,50 €" became 1250, "−5" lost its sign, "10 20" became 1020. European, Swiss and Indian formats are now read as written, and an unclear format stops the tool instead of guessing.
* A picked value could be found by its own text, or by an id the page makes up on every load, so it only ever returned the recorded value or stopped.

**Recording and replay on more kinds of pages:**
* A dropdown that submits its form when changed (common on older sites) is followed to the page it loads.
* A field written inside its label (`<label>Region <select>…</select></label>`) is named by the label's words, not by every option.
* Recording resumes on each new page as soon as it can be used, not after its last image has loaded.
* Content drawn after the page loads is waited for, up to the per-step timeout you can raise in the tool editor.

**First run:** the side panel now gives this release's one-line bridge command (it said `npm run bridge`, which only works in a copy of the source code), mentions Node.js and Command Prompt, and Settings links to what AnyMCP supports and its known limitations.

**Evidence:** 212 unit tests and 81 browser tests; 170 synthetic-site scenarios with 0 false successes and 0 actions without approval; 15 pages on 5 public practice sites, each run compared with an independent reading of the same page. Details in the [public-site report](https://github.com/dilipna/AnyMCP/blob/main/docs/public-site-report.md).

Extension and bridge 0.1.2 and 0.1.3 work together; the bridge's code is unchanged. Tools recorded with 0.1.3 may carry a new optional mark that 0.1.2 extensions do not accept (definitions never leave the extension). Full history: [CHANGELOG.md](https://github.com/dilipna/AnyMCP/blob/main/CHANGELOG.md).

MIT licence for the original code; each artifact includes LICENSE and the notices for the third-party code it bundles.
