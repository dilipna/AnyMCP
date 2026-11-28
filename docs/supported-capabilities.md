# Supported capabilities (precise list)

AnyMCP works on ordinary web pages in two ways: **Instant mode** (any site you turn on, no setup) and **recorded tools** (a task taught once). Neither claims to work on every website. This is what is implemented and tested, and what is not.

## Instant mode (0.2.0): any website, no recording

Turned on by the person for one tab (toolbar icon → Turn on Instant MCP, or the page's right-click item). The AI app
then uses nine general tools on that tab's site. Evidence labels as in [compatibility.md](compatibility.md).

| capability | supported | evidence |
|---|---|---|
| Read a page | text with headings, list items, table rows (`\| a \| b \|`), image alt text, and every control as `[e12 kind "name" state]` (links with their address, text boxes with their value, dropdowns with their choices, checkboxes with their state); `find` filters lines; parts of ~15,000 characters | Verified end to end (synthetic site, 8 public practice pages, Claude Code) |
| Click | any visible element by reference: buttons, links, tabs, options, custom (ARIA) dropdown openers and choices, generic elements a site made clickable; waits for the page or the new page | Verified end to end |
| Type | text inputs, text areas, rich text boxes (including editors that keep their own model); optional Enter | Verified end to end |
| Choose | `<select>` by visible option text; checkbox, switch, option button to `true`/`false` (never a blind toggle) | Verified end to end |
| Keys | Enter (as the browser would), Escape, Tab, ArrowDown, ArrowUp | Enter verified; others mock-level (dispatched only) |
| Open an address | same site only; other sites refused | Verified end to end |
| Scroll, wait for text | window or the largest scrolling box; wait up to 60 s | Verified end to end (scroll: synthetic long page, the tab really moves; wait: public pages) |
| Pages drawn by JavaScript, single-page apps, shadow DOM | read and used | Verified end to end (synthetic SPA and web component; quotes.toscrape.com/js, AJAX table) |
| Same-site frames | read and used | Prepared but untested |
| Approval before data-changing actions | heuristic: see known-limitations 34 | Verified end to end (save button, chat Enter; decline and approve) |
| Password / payment / private fields | never read or filled; no reference given | Verified end to end |

Not available in Instant mode: other websites from the same session (turn Instant on there too), file uploads,
drag-and-drop, hover-only menus, canvas/WebGL interfaces, frames from other websites, CAPTCHAs, sign-in on your behalf.

## Recorded tools

### Tested

* **Where:** `http://127.0.0.1:<port>` — the synthetic *Acme Support Portal* fixture (this repository).
* **Browsers:** Playwright Chromium 158 and branded Google Chrome 157.0.8103.52 on Windows 11, via the DevTools
  protocol (Chrome 137+ ignores `--load-extension`; manual "Load unpacked" works).
* **MCP clients:** the official TypeScript SDK client over HTTP (tests/evaluation) and over **stdio**
  (`anymcp-bridge --stdio`, spawned as a separate process); Claude Code 2.1.207 — see
  [demo-script.md](demo-script.md) for what was and was not exercised. Claude Desktop and Cursor were **not** tested.
* **External sites:** read-only checks recorded in [public-site-report.md](public-site-report.md). Nothing else.

## What a tool can do

| capability | supported |
|---|---|
| Find an element | by role + accessible name, form label, `data-testid`, a label/value pair (`th`/`td`, `dt`/`dd`), exact/partial text, or (last resort, flagged fragile) a CSS selector; optionally inside one named container. Must match exactly one **visible** element. Searches inside **shadow DOM** (open roots, and closed roots of custom elements via `chrome.dom.openOrClosedShadowRoot`), including text passed through `<slot>`. |
| Fill | text `<input>` and `<textarea>` (sets the value, fires `input`/`change`, verifies it stuck); **`<select>`** (by the visible option text, falling back to the option value; refuses duplicate names, disabled options and multi-selects; a dropdown that submits its form on change is followed to the page it loads); **checkbox / switch / radio**, native or ARIA (`true`/`false`; sets the *state*: already correct is a no-op, never a blind toggle; verifies the state changed); **rich text boxes** (`contenteditable`): the text is offered to the site's editor first (a `beforeinput` event, which editors that keep their own model apply themselves), otherwise inserted with the browser's own editing command; replaced as plain text and verified by reading the box back |
| Click | `<button>`, `<a href>`, `<summary>`, `input[type=submit/button]`, role button/link/tab/option/menuitem, custom dropdown openers (`role=combobox`, `aria-haspopup`); same-origin only. A clicked item can be made an **input** ("which result/choice to click"); for options, its allowed values are the neighbouring choices |
| Press Enter | in a text box; does what the browser would (default button / one-field form submit) unless the page cancels the key; for search boxes in web apps that have no button |
| Changes that save by themselves | a dropdown, checkbox, switch, option or text field can be marked "saves by itself": it becomes the tool's one data-changing step, with approval every run; if it already has the requested value nothing is done (`no_change_needed`) |
| Wait | for an element to appear / disappear / have text / the URL path to match; also watches site-declared empty / error / expired states. Every reading also waits, up to the per-step timeout (default 5 s, editable), for what it reads, so content drawn after the page loads is read once it is there; after a click, Enter or typing that stays on the page, a value the recorder saw that action change is read only once it is new (its text changed or its own elements were replaced, then quiet for 0.3 s; a "Loading…" line beside it does not count), never the content from before the action; values the action did not touch are read at once |
| Extract | one element's text (string or number: a decimal comma, grouping by dots, commas, spaces or apostrophes, and Indian grouping are understood; an unclear format stops instead of guessing, see known limitation 31), a **list** (the text of every match, in page order, up to a bound, e.g. search results), a table (named columns, found by their heading; every column gets its own field, also when headings are numbers such as years or repeat; cells and headings are read as the page shows them (a hidden sort key is not part of the value), merged cells (`colspan`/`rowspan`) are read where they appear, a column under a wider heading is named with both ("Population 2020"), and `<tfoot>` totals are not rows; checked on a 50 x 50 table and synthetic tables with merged cells), or a count |
| Assert | exists / absent / text equals / text contains / count / URL path |
| Inputs | string (length, pattern, enum: a recorded dropdown becomes an enum of its choices), integer, number, boolean (a recorded checkbox) |
| Outputs | the same, plus arrays of strings/numbers (lists) and arrays of objects (tables) |
| Navigation | within the tool's origin, via link clicks (including single-page apps that change the address without reloading); start checks wait for pages that draw themselves after loading; the tool starts at a declared path **plus an optional query string** (each key is kept, turned into an input, or dropped; keys that look like credentials, such as `sid`, `token`, `api_key`, are refused by policy and their values are never held) |
| Writes | exactly one consequential click per tool, with per-run approval and read-back verification |
| Recording | clicks, text input, dropdown choices and checkbox/radio state on the approved site, including controls inside open shadow roots; picking a value, a **list** (click one item and AnyMCP finds the others like it, showing the match count before you save), a table, or a success message; no passwords etc. A picked value is never found by its own text (on another page that text differs), and never by an id or class name that looks made up (three digits in a row, a UUID shape: such ids often change on every load); one that only a CSS selector can find is anchored to its nearest container with an id or a stable class, so the same style elsewhere on other pages (a "you may also like" strip) does not make it ambiguous. A list of items with no class names is narrowed by an attribute of the clicked item only when that removes exactly the items built differently from it; if items that look different remain, the recording screen and the review say how many |

## Not supported (will not work, or is refused)

* **iframes**, **popups / new windows**, **file uploads/downloads**, **drag-and-drop**, **canvas/WebGL-only UIs**,
  **rich-text formatting** (bold, lists, links: text goes in as plain text), editors that only accept trusted
  (real) key events, **multi-select lists**, **hover-only menus**, **date/colour/range pickers**.
* **Recording inside CLOSED shadow roots is not verified.** Replay finds elements there, but whether the recorder sees
  typed text inside a closed root depends on how the component forwards events. Open roots are tested end to end.
* **Custom (non-native) dropdowns** are recorded as two clicks (open, then the option). The option can be made an
  input in review; choices that load later (search-as-you-type lists) are not known in advance.
* **CAPTCHAs, MFA prompts, sign-in.** AnyMCP never signs in for you and never handles passwords or payment fields.
* **Sites that require OS-level (trusted) input events.** AnyMCP dispatches DOM events (`isTrusted` is false).
* **Multiple tabs / multi-site workflows**, **wildcard origins**, **non-HTTP(S)** pages, **incognito** (extensions are off by default there).
* **Branching, loops, scripting.** By design.
* **Purchases, payments, deleting accounts, sending messages.** Out of scope for this release. The only write
  exercised is saving a *draft* note in the fixture.
* **Importing tools** from the assistant, the bridge or the web. Tools are created only by recording/review in the browser.
* **AI-drafted tools.** The extension point exists conceptually (a draft would still have to pass the same
  schema and policy checks and the same human review), but no model is called and nothing is implemented.

## Accessible-name differences from the ARIA spec

AnyMCP computes a simplified accessible name: `aria-labelledby`, `aria-label`, associated `<label>`, `placeholder`
(inputs only), `alt`, then visible text for roles whose name comes from content. It also treats `alert` and
`status` text as their name (ARIA does not), treats the root of a rich text box (`contenteditable`) as a `textbox`
even without a role, and uses its `aria-placeholder` / `data-placeholder` as a name. A locator that works in AnyMCP
may not match another tool's idea of the same role/name.
