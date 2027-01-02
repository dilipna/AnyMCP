# AnyMCP — Privacy Policy

**Effective date:** 28 November 2026 (version 0.2.0: Instant mode) · **Publisher:** dilipna ([GitHub](https://github.com/dilipna)) ·
**Applies to:** the AnyMCP Extension for Chrome and the AnyMCP bridge (`@dilipna/anymcp-bridge`)

**Contact:** questions about this policy: [open an issue](https://github.com/dilipna/AnyMCP/issues). To report a
privacy or security problem privately: [private report form](https://github.com/dilipna/AnyMCP/security/advisories/new)
(only the maintainer can see it).

## Summary

AnyMCP is a Chrome extension plus a small program (the "bridge") that runs on your computer. Together they give an AI
app you choose (an MCP client) tools to read and use the websites you turn on (**Instant mode**), and to run website
tasks you taught and approved (recorded tools).

* **The AnyMCP developer receives none of your data.** Neither the extension nor the bridge sends anything to a
  server run by the developer. There is no analytics, telemetry or advertising, and no remotely hosted code.
* **Data does leave your computer through the AI app you connect.** In Instant mode, the text of the page in a tab
  you turned on (and of the pages the AI app opens on that site) is given to that app each time it reads or acts; for
  recorded tools, the values a tool reads. AI apps normally send what they receive to their model provider. That part
  is governed by your AI app's and its provider's policies, not by this one. The side panel says this before you turn
  Instant on, where you connect an AI app, and next to the switch that enables each recorded tool.

## Where data goes, step by step

| Step | What | Where it goes | Stored? |
|---|---|---|---|
| **1. In your browser** (extension) | The page content of a **tab you turned Instant on for** (only while your AI app reads or acts there), and of sites **you allowed**, read only while a recorded tool runs or while you record. Your normal sign-ins and cookies are used by the browser as on any visit. | Nowhere by itself. | Tool definitions, allowed sites, settings and run history are kept in Chrome's local extension storage on your computer (from the version after 0.3.0, also the Instant levels you chose for sites). |
| **2. Extension → bridge** (your computer only) | Tool manifests (name, description, input and output format: no steps, no page content) and, for each run, its result: status, the values read (for Instant mode, the page as text, without password, payment or private fields), and the page's origin and path. | A WebSocket to `127.0.0.1`, authenticated with a secret set up by pairing. | The bridge keeps run records **without the values read** (`~/.anymcp/state.json`, which also holds the pairing secret and the client token). While no browser is paired it also keeps the current one-time pairing code in `~/.anymcp/pairing.json`. |
| **3. Bridge → your AI app** (MCP client) | The list of tools (the Instant tools and those you enabled), and each run's result, including the page text or values read and, for links, their addresses (with session or token parameters removed). | Your AI app, over `127.0.0.1` (HTTP with a token) or through a program the app starts (stdio). | Not by AnyMCP. Your AI app may keep it in its conversation history. |
| **4. Your AI app → its model provider** | Whatever your AI app sends, usually including tool results. | Decided by your AI app (for example, Claude Code sends conversations to Anthropic). | Under that provider's policy. AnyMCP cannot see or control this. |
| **Websites** | Ordinary page requests from your browser, including those caused by the clicks and typing your AI app asks for in Instant mode. | The website you turned on or allowed. | The website may log visits as usual. |
| **Getting the bridge** | A download request for the bridge package: by you, or by `npx` when you or an app that starts AnyMCP (stdio) uses the `npx --package=<release address>` command the bridge prints. It contains nothing about your tools, sites or results. | GitHub, which hosts AnyMCP's releases. | GitHub may log it like any download, under [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). npm keeps a copy in its cache on your computer. |

**Never collected or forwarded:** passwords, payment-card details (number, expiry, security code), one-time and
verification codes and similar fields (ignored when recording, refused when running; recognised by field type, by
any autocomplete hint, and by words in the field's name, id or label), fields a site marks private
(`data-anymcp-ignore`), and your cookies or tokens (they stay in the browser; they are never sent to the bridge or
the AI app).

## Instant mode

You turn Instant on tab by tab (each tab only for its own site), by clicking the AnyMCP icon and **Turn on Instant MCP**, or the page's
right-click item. From then until you press **Stop** (on the page banner or in the panel), close the tab, the tab moves
to another website, or Chrome closes, your AI app can ask AnyMCP to read that page as text and to click, type, choose
options, press keys, scroll or open addresses **on that same site**, in that tab, with your sign-ins. AnyMCP asks you
first, every time, before an action that looks like buying, paying, sending, posting, deleting, saving or submitting.
Which tabs are on, and a short note of the last action in each (it can include text the AI app typed), are kept in
Chrome's memory-only session storage and are gone when Chrome closes. *From the version after 0.3.0:* if you choose
**Read only** or **Ask before every action** for a site, that site's address and the level are kept in Chrome's local
extension storage on your computer, so Instant starts at that level next time; choosing the default again, or
**Forget** in Settings, deletes the entry. Password, payment and similar fields are never read (only their label is shown, marked
off-limits) and never filled, and parts of a page marked private are left out.

## Recording a task

While you record, your clicks and what you type on the allowed site are held in Chrome's **memory-only** session
storage so you can review them. Typed values are used only to recognise them in the recording; they are not saved
unless you deliberately make one a fixed value in the tool. Start-page settings that look like sign-in or security
values (session ids, tokens, keys) are always removed and never held. Closing the browser clears unsaved recordings.

## Run history and diagnostics

Run history (tool, status, timing, step-by-step log) is kept on your computer **without** the values read and without
page paths, unless you turn on **Keep results in run history** (off by default). For Instant calls the stored entry
(in the extension and in the bridge's `state.json`) says only which tool ran and how it ended, not what the page said
or what was typed. Optional developer diagnostics (off
by default) keep a short outline of control names on a failed page, with numbers masked and no field values. You can
delete history at any time in Settings.

## Permissions

The extension has no website access at install. **Instant mode** uses Chrome's `activeTab` permission: clicking the
AnyMCP icon or its right-click item on a tab lets AnyMCP use that one tab while it stays on that site; Chrome withdraws
it when the tab moves to another site. **Recorded tools** need a permanent permission for **one website at a time**,
asked for through Chrome's prompt when you choose to allow a site. AnyMCP cannot see your other tabs or your browsing
history. Each permission is explained in the
[store listing notes](https://github.com/dilipna/AnyMCP/blob/main/store/listing.md#permission-justifications-dashboard-privacy-practices-tab).

## Your controls

* **Stop Instant** for a tab: Stop on the page banner, Turn off in the panel, or close the tab.
* **Remove a site** (Settings → Allowed sites): its tools are disabled at once, and Instant ends on its tabs.
* **Disconnect the AI client** (Settings): replaces the bridge's client token. Apps that start AnyMCP themselves
  (stdio) are disconnected by removing AnyMCP from that app's settings.
* **Revoke all access** (Settings): Instant off everywhere, all tools off, all sites removed, bridge unpaired, token replaced.
* **Delete run history**, **disable or delete any tool**, **forget a remembered Instant level** (Settings; from the
  version after 0.3.0).
* **Uninstall:** removing the extension deletes its stored data. Delete the `~/.anymcp` folder to remove the bridge's.

## Children, sale of data, advertising

AnyMCP is not directed at children. The developer does not sell or transfer your data and does not use it for
advertising, creditworthiness or lending. **AnyMCP's use of information it accesses through Chrome's extension APIs
adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements:** it is used only to provide
the feature described above, and no person at the developer can read it, because none of it reaches the developer.

## Security

Data on your computer is protected by your operating-system account; anything that can read your browser profile or
`~/.anymcp` can read the stored secrets. The bridge listens on 127.0.0.1 only and requires a token or a paired
extension. AnyMCP has not had an independent security review; see the [threat model](threat-model.md). Report
vulnerabilities as described in the [security policy](https://github.com/dilipna/AnyMCP/blob/main/SECURITY.md).

## Changes

This policy lives in AnyMCP's public repository, so every change to it is a visible commit:
[history of this page](https://github.com/dilipna/AnyMCP/commits/main/docs/privacy-policy.md). When a change affects
what data is handled or where it goes, the effective date above is updated and the change is described in the release
notes of the first version that includes it. The policy is written from what the code does; if the two ever
disagree, please report it.
