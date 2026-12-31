# Known limitations

Prototype limitations, listed plainly. None of these is described as an "urgent defect"; they are the
boundaries of what was built and verified.

## Reliability and side effects

1. **Exactly-once is not possible and not promised.** While building the fixture, a server that reset a reused
   keep-alive connection caused Chromium to **re-send the same POST three times** — with one AnyMCP click.
   AnyMCP never replays a click or re-submits a form, and verifies by reading the page, but a site without
   idempotency can still record duplicates caused by the browser or network.
2. **`unknown_outcome` needs a person.** When AnyMCP cannot confirm a write it says so and stops. It will not
   guess. The tool's precondition ("this draft is not already there") makes a *later, deliberate* retry safe
   for the fixture; other tools must define their own.
3. **Reads interrupted by a service-worker restart are reported as `interrupted`**, not resumed. The assistant
   can retry (reads are safe). Resuming mid-run would need to keep argument values across the restart.
4. **One run at a time.** A second concurrent call is refused with `bridge_busy` (retry-safe).
5. **Slow failure detection.** A missing element, value, list or table is only declared missing after the step
   timeout (default 5 s), and a read tool tries twice, so a page that really lacks it takes about 10 s to stop.
6. **Approval is not a server-side guarantee.** The binding is checked in the page immediately before the click.

## Compatibility

7. Pages must be built from standard, visible, top-document controls (see supported-capabilities.md).
8. Locators can break when a site is redesigned. AnyMCP then stops with `locator_missing` / `locator_ambiguous`;
   it never rewrites an enabled tool. Fixing means editing/re-recording → a **new version** that must be tested again.
9. DOM events, not OS input. Some sites ignore untrusted events.
10. **A dropdown or checkbox may save on change.** Some sites save a setting the moment it changes, with no Save
    button. AnyMCP cannot detect this by itself. The review screen warns on every dropdown, checkbox and option
    step; the person must mark such a step **"Saves by itself"**, which makes it the tool's one data-changing step
    (approval every run). An unmarked step on such a site would change data without approval.
11. **Enter key.** Enter in a form that has a submit button is recorded as clicking that button. Elsewhere it is
    recorded as an Enter press, even if the page ignored it (uncheck the step if so). Enter in a `<textarea>` is
    never recorded (it means "new line"); in a rich text box it is, as changing data (see 19).
12. **Custom dropdowns** are two clicks (open, then the option). The option can be made an input in review; its
    allowed values are the choices that were visible when you clicked. Choices that load later are not known.
    The same holds for a standard dropdown whose choices depend on an earlier one (cities after a region, tags after
    an author): it is recorded with the choices shown that time, so use **Accept any text instead** on it in review;
    a value the page then does not offer stops the run ("not in that dropdown"). A dropdown or button that submits
    its form (the page reloads) is followed: the next step waits for the new page (checked on
    quotes.toscrape.com/search.aspx and a synthetic copy). A page load that starts more than 0.4 s after the
    action is not noticed, and the next step may then run in the old page and stop.
13. **Pages that draw content late** (single-page apps, timers, late requests). Start checks, the success check and
    each reading wait up to one step timeout (default 5 s) for what they need; pages slower than that stop with
    `precondition_failed` and return nothing. Raise **Per-step timeout** in the tool editor for such sites (a new
    version, tested before use; checked on a page drawn 10 s after loading). Tools recorded before 2026-11-23 keep a
    fixed 5-second wait for their success check, so a success check that itself appears late needs re-recording.
    Reading stops waiting as soon as what it reads is there: a list that a page draws a few items at a time can be
    read before it is complete. Marking a success check that appears only when the page has finished avoids that.
    After a click, Enter or typing that stays on the page, a value the recorder saw change after that action is read
    only once its text changed or its own elements were replaced, and the part of the page around it has been quiet
    for 0.3 s (checked on a synthetic filter page with a "Loading…" line, and a cookie-banner page). So a choice whose result the site does not draw again (it already shows
    exactly that, and the site leaves the page untouched) stops after the step timeout instead of returning; a site
    that draws the new results in two steps more than 0.3 s apart can still be read after the first; and a value that
    did not change while recording (the filter you clicked happened to show the same items) is not protected.
    Changes inside shadow roots are seen only when the text itself changes. Tools recorded before 2026-11-25 are not
    protected: re-record them.
14. **Lists are read in page order and bounded** (`maxItems`). Blank items are skipped. If the site paginates, only
    the current page is read (backlog #17). Tables, too, are read from the current page only; there is no "next page"
    loop (by design: tools have no loops). Columns are found by their heading text, so a tool stops if a heading is
    renamed. Repeated headings are told apart by order ("Score", "Score (2)"), so a column added before them shifts
    which one is "(2)". Merged cells are read where they appear on screen (checked on synthetic tables only); a row
    inside the body that is itself a heading (a section title across the table) is returned as a row. Table tools
    recorded before 2026-11-25 can return wrong values under some headings: those whose headings are numbers ("2023",
    "1") return only one such column, and on tables with merged cells values after a merged cell sat under the next
    heading. Re-record them (CHANGELOG, Unreleased).
15. Branded Chrome 137+ cannot load an unpacked extension from the command line; automated tests there use the
    DevTools protocol (`--enable-unsafe-extension-debugging`). Manual *Load unpacked* is unaffected.
16. **Many real sites offer no semantic handles.** On all fifteen public practice pages tested (five sites), the recorder had to use CSS
    selectors for the results (flagged "may break if the site changes"). Such tools stop when the markup changes.
    Ids and class names that look made up (three digits in a row, or a UUID shape) are never used; names a site's
    build tools generate without such digits (for example `sc-bdVaJa`) cannot be told apart from real ones, are used,
    and change when the site is rebuilt.
17. **Some sites refuse automated browsing.** Wikipedia answered HTTP 429 and its robots.txt disallows `/w/`. AnyMCP
    runs in your browser but in a tab it opens itself; respect each site's terms and robots rules.
18. **Link addresses are returned as found** on the page (absolute, http/https only), with user info and
    credential-looking query parameters (session ids, tokens, keys) removed. Other tracking parameters are kept.
19. **Rich text boxes.** Text is entered as plain text (no formatting) and replaces what was there. AnyMCP offers it to
    the site's editor first (`beforeinput`); an editor that ignores that event, accepts only real (trusted) key events,
    or handles the event without cancelling it (which could insert the text twice) is not supported. Enter in a rich
    text box is recorded as **changing data** (it often sends a message), so it needs approval until you mark it as
    "Searches or moves on".

## Product

20. **Side panel opens from the toolbar icon.** Chrome's docked side panel cannot be driven by automation, so
    UI tests render the same panel page in a tab; store screenshots are renders of that page, not captures of
    the docked panel.
21. **Chrome's permission prompt cannot be automated.** Tests use a build with loopback host permissions; the
    real "Allow this site" prompt is on the owner's manual checklist.
22. **No tool import/export or sharing**, no cloud, no accounts, no sync.
23. **English only.**
24. **Windows file permissions** for `~/.anymcp/state.json` rely on the user-profile ACL (no `chmod`).

## Evidence

25. **Fixture-only evaluation.** One synthetic site written by the same author as the tool definitions. It is a
    development suite, not a held-out set. Small run counts demonstrate that guards work; they do not estimate
    failure *rates*.
26. **One intermittent test failure was observed** (1 of 2 full runs on real Chrome; `failures.spec`, the
    "identical write whose draft already exists" case) and did not reproduce in 6 further runs of that file.
    Diagnostics were added to the assertion. A related stale-approval-prompt race after a worker restart was
    found and fixed (the panel now drops approvals when the worker connection drops). The root cause of the
    one failure is **not proven**.
27. No security audit or penetration test (in-house property-based fuzzing only; see `docs/threat-model.md`), no
    load testing, no multi-user testing, no accessibility testing with assistive technology (automated axe-core
    checks only — they find a minority of issues).
28. Only the official SDK client (over HTTP and over stdio) and (see demo) Claude Code were used as MCP clients.
    Claude Desktop, Cursor and other stdio apps were not tested with the real apps.

## Naming and publication

29. The name "AnyMCP" has a live conflict: an unrelated npm package `anymcp` does something similar. The owner kept
    the name; the bridge package is `@dilipna/anymcp-bridge` (see naming-check.md). It is attached to each GitHub release
    and **not published to the npm registry**, so `npx @dilipna/anymcp-bridge` does not work: install it from its
    release address (`npx --package=<address> anymcp-bridge`, or `npm install -g <address>`). Started through npx,
    it may need a connection to GitHub each time (whether npm's cache alone is enough offline was not tested); an
    installed copy (`npm install -g`) does not.

## Recording

30. **"Find the others like it" is a guess; check the count before saving.** When the items have no class names or
    test ids, the recorder falls back to a tag pattern and can take in neighbouring elements that share the tag (on a
    table used for layout: rows of tags, side cells). It narrows the pattern only when an attribute of the clicked
    item removes exactly the items built differently from it (checked on quotes.toscrape.com/tableful and a synthetic
    copy). Otherwise the list may still hold extra items. Then the recording screen says how many of the matched items
    look different from the one clicked, and the review shows a warning before saving. It compares how items are built
    (their child elements), so it also warns about genuine items that differ, for example one with a "new" badge.
    A tool saved despite the warning can return the extra items as results.
31. **Numbers are read as in English where a format is ambiguous.** An output marked as a number reads the first
    number in the text. "12,50", "1.234,56", "1 234" and "12,34,567" are read as a person would, but "1,250" is read as
    1250 and "1.234" as 1.234, so on a site that writes 1,250 for one and a quarter (or 1.234 for one thousand two
    hundred and thirty-four) the number is wrong; keep such values as text. "3–5 days" gives 3; "1.5k" gives 1.5 (the
    suffix is not applied). Text it cannot read unambiguously ("1,2,3") stops the tool with "could not read a
    number" (`packages/extension/test/number.test.ts`).
32. **Recording resumes on each new page once it can be used.** After a link, a form or a dropdown loads a new page,
    the recorder is back (the "AnyMCP is recording" banner returns) once the page can be used, usually well under a
    second, without waiting for slow images (checked with an image that takes 4 s). What you do before the banner
    returns is not recorded; wait for it after each new page.

## Instant mode (0.2.0)

33. **How the toolbar click is tested, and what is not.** Instant mode relies on Chrome's `activeTab` grant from a
    click on the AnyMCP icon (or its right-click item). Playwright cannot click Chrome's toolbar, so the browser suites
    and the public-site evaluation use a test build with host access pre-granted. The grant itself is checked
    separately (`npm run eval:click`): the **production release ZIP** (no host permissions), in installed Google Chrome,
    with the toolbar action fired by Chrome's own DevTools command `Extensions.triggerAction`: hidden and refused before,
    visible and usable after with no prompt, kept across navigation within the site, dropped when the tab moves to
    another site (2026-11-29, 14/14, `eval/results/instant-click-2026-11-29T20-37-27`; Verified end to end through the DevTools command). **Not
    covered by that command:** the page's right-click item. It is checked separately on Windows (`npm run eval:menu`):
    a right-click on the page opens Chrome's own menu, and AnyMCP's item in it is chosen through Windows UI Automation
    (the accessibility interface screen readers use); Instant turns on at once with no prompt, and Stop on the banner
    ends it (2026-11-30, 14/14, `eval/results/instant-menu-2026-11-30T19-57-42`; Verified end to end through UI Automation). **Still not covered:** the
    right-click item on macOS and Linux, and a person's own click and look at the docked panel; they are on the manual
    release checklist (Part 1b).
34. **"Asks first" is a heuristic.** Approval is asked for clicks on controls whose name looks like buying, paying,
    sending, posting, deleting, saving, submitting, signing up or out (English words), for submit buttons of forms that
    send data (method other than GET), and for Enter in a text area or rich text box. Anything else runs without
    asking, including a setting that saves the moment it changes (verified: `instant-webapps.spec`), a button with an
    unusual or icon-only name, and a link that deletes something. It can also ask needlessly ("Remove filter").
    Since the per-site levels (unreleased; decision D18), the person can close this gap for a site by choosing **Ask
    before every action** (every action waits for approval) or **Read only** (no actions at all); the default level
    still relies on the heuristic.
35. **Page text reaches the model.** A page can contain text written to steer an AI model (prompt injection). AnyMCP
    marks page text untrusted and keeps the one-site boundary and the approvals, but cannot stop a model from being
    misled into an action the heuristic does not catch (limitation 34), unless the site is set to **Ask before every
    action** or **Read only**.
36. **Simulated input.** Clicks, typing and keys are DOM events (`isTrusted` is false). Enter does what the browser
    would (default button or one-field form submit); Tab moves focus to the next focusable element; Escape and the
    arrow keys are only dispatched to the page. Sites that ignore simulated events do not respond.
37. **What a read can see.** The page is read top to bottom as text with control references, including open shadow
    roots, closed roots of custom elements, slotted text, and same-site frames (frames: handled in code, not verified).
    Frames from other websites are named but not read; canvas and WebGL drawings are invisible; images appear only by
    their alt text. Very large pages are read up to about 40,000 elements; the text is returned in parts of about
    15,000 characters (`part`). Elements hidden with `display: none`, `hidden`, `aria-hidden` or `visibility: hidden`
    are left out, so a menu shown only on hover stays out of the reading until it is opened.
38. **Timing.** After an action, AnyMCP waits for the page to stop changing (0.4 s of quiet, at most 2.5 s; a page that
    starts loading within 0.6 s is waited for, up to 30 s) and then reads it. Apps that draw content later than that
    (or right after the tab opens) can be read as "Loading…": the AI app should call `site_wait_for` or read again. A
    navigation that starts more than 0.6 s after a click is not noticed by that call.
39. **One call at a time,** across all sites and recorded tools (`bridge_busy` otherwise).
40. **Sessions are short-lived by design.** Instant ends when the tab moves to another website (Chrome withdraws the
    grant), when the tab closes, on Stop, when the extension is reloaded or updated, and when Chrome restarts. Turning
    it on again takes another click.
41. **Version pairing.** A bridge older than 0.2.0 does not list the Instant tools (the panel says so); an extension
    older than 0.2.0 answers Instant calls with a clear refusal. The Instant tools are listed in every connected AI app
    even when no site is on (they then explain how to turn one on).
42. **Run history for Instant calls** keeps only the tool, site and outcome unless "Keep results in run history" is on;
    the panel's "last action" note (which can contain a control's name and the text the AI app typed) lives in session
    storage until Chrome closes. The bridge's own record of each call on disk keeps the same: tool, site and outcome only.
43. **A page's own script can move the tab to another site.** Links and forms that lead elsewhere are refused, but a
    click a page handles in its own code (for example by setting `location`) is not known in advance. When the tab ends
    up on another site, Instant ends for it (Chrome withdraws access there) and the AI app is told the outcome is
    unknown, with what was done.
