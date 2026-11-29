// Instant mode, in the page: read ANY page as text with numbered element references, and act on a reference.
//
// Hard rules, enforced here whatever the AI app asks:
//  - password, payment and other secret fields are never read (their value is not shown) and never filled;
//  - parts of a page marked private (data-anymcp-ignore) are left out entirely;
//  - links and forms that lead to another website are not followed (Instant is on for ONE site);
//  - a reference is only valid while its element is still in this document (no silent re-finding);
//  - an action the service worker had approved runs only if the element still has the fingerprint shown to the person.

import { isCredentialQueryKey, isSensitiveField } from "anymcp-protocol/light";
import type { InstantKey } from "anymcp-protocol";
import { defaultButton, fieldDescriptor, fillElement, isChecked, isDisabled, optionLabel, pressEnter, sameOriginHref, toggleKind } from "./engine";
import { PRIVATE_AREA, accessibleName, composedClosest, computeRole, fingerprintElement, isEditableRoot, norm, shadowRootOf, visibleText } from "./locator";

// ---------------------------------------------------------------- references
const refs = new Map<string, WeakRef<Element>>();
const refOf = new WeakMap<Element, string>();
let nextRef = 1;

function refFor(el: Element): string {
  let r = refOf.get(el);
  if (!r) {
    r = `e${nextRef++}`;
    refOf.set(el, r);
    refs.set(r, new WeakRef(el));
  }
  return r;
}

export function elementFor(ref: string): Element | null {
  const el = refs.get(ref)?.deref();
  return el && el.isConnected ? el : null;
}

// ---------------------------------------------------------------- what counts as a control
const ROLE_CONTROLS = new Set([
  "button", "link", "textbox", "searchbox", "combobox", "checkbox", "radio", "switch", "tab", "option",
  "menuitem", "menuitemcheckbox", "menuitemradio", "slider", "spinbutton", "treeitem",
]);
const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel", "number", "", "date", "time", "datetime-local", "month", "week"]);
const CLICKABLE_GENERIC = new Set(["DIV", "SPAN", "LI", "TD", "IMG", "I", "P", "SVG", "svg", "ARTICLE", "SECTION"]);

/** The kind of control an element is, as shown to the AI app, or null for plain content. */
export function controlKind(el: Element, parentClickable: boolean): string | null {
  const tag = el.tagName;
  if (tag === "A" && el.hasAttribute("href")) return "link";
  if (tag === "BUTTON" || tag === "SUMMARY") return "button";
  if (tag === "SELECT") return (el as HTMLSelectElement).multiple ? "list" : "dropdown";
  if (tag === "TEXTAREA") return "textbox";
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    if (type === "hidden") return null;
    if (type === "checkbox" || type === "radio") return type;
    if (["submit", "button", "reset", "image"].includes(type)) return "button";
    if (type === "file") return "file-upload";
    if (type === "range") return "slider";
    if (type === "color") return "color-picker";
    return "textbox";
  }
  if (isEditableRoot(el)) return "textbox";
  const role = norm(el.getAttribute("role")).split(" ")[0] ?? "";
  if (ROLE_CONTROLS.has(role)) return role;
  // generic elements a site made clickable (cards, icons): a focusable one, or the outermost with a pointer cursor
  if (CLICKABLE_GENERIC.has(tag)) {
    const ti = el.getAttribute("tabindex");
    if (ti !== null && Number(ti) >= 0) return "clickable";
    if (!parentClickable && getComputedStyle(el).cursor === "pointer") return "clickable";
  }
  return null;
}

function isSecret(el: Element): boolean {
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || isEditableRoot(el);
  return field && isSensitiveField(fieldDescriptor(el));
}

/** An address as it may leave the page: http(s) only, no user info, no credential-looking query parameters. */
export function cleanUrl(href: string, base = location.href): URL | null {
  let u: URL;
  try {
    u = new URL(href, base);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  u.username = "";
  u.password = "";
  for (const key of [...new Set(u.searchParams.keys())]) if (isCredentialQueryKey(key)) u.searchParams.delete(key);
  return u;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const q = (s: string) => `"${clip(s, 100).replace(/"/g, "'")}"`;

function nameOf(el: Element): string {
  let n = "";
  try {
    n = accessibleName(el, computeRole(el));
  } catch {
    /* fall through */
  }
  if (!n) n = visibleText(el);
  if (!n && el instanceof HTMLInputElement) n = el.value || el.name || el.type;
  return norm(n);
}

/** One control as the AI app sees it, e.g. [e12 button "Search"]. */
function token(el: Element, kind: string, origin: string): string {
  if (isSecret(el)) return `[${kind} ${q(nameOf(el) || "secret field")}: a password, payment or secret field, off-limits to AnyMCP]`;
  const r = refFor(el);
  const parts = [`${r} ${kind}`];
  const name = nameOf(el);
  if (name) parts.push(q(name));
  if (kind === "link") {
    const u = cleanUrl(el.getAttribute("href") ?? "");
    if (u) parts.push(u.origin === origin ? `→ ${clip(u.pathname + u.search + u.hash, 120)}` : `→ ${clip(u.href, 120)} (another website)`);
  } else if (kind === "textbox") {
    const v = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : isEditableRoot(el) ? norm(el.innerText) : "";
    if (v) parts.push(`value=${q(v)}`);
  } else if (kind === "dropdown" && el instanceof HTMLSelectElement) {
    const sel = el.selectedOptions[0];
    if (sel) parts.push(`selected=${q(optionLabel(sel))}`);
    const opts = [...el.options].map(optionLabel).filter(Boolean);
    parts.push(`options: ${opts.slice(0, 25).map((o) => clip(o, 40)).join(" | ")}${opts.length > 25 ? ` | … (${opts.length} in all)` : ""}`);
  } else if (toggleKind(el)) {
    parts.push(isChecked(el) ? "checked" : "not checked");
  } else if (el.getAttribute("aria-expanded")) {
    parts.push(el.getAttribute("aria-expanded") === "true" ? "expanded" : "collapsed");
  }
  if (el.getAttribute("aria-selected") === "true") parts.push("selected");
  if (isDisabled(el)) parts.push("disabled");
  return `[${parts.join(" ")}]`;
}

// ---------------------------------------------------------------- page → text
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "META", "LINK", "OBJECT", "EMBED", "CANVAS"]);
const BLOCK = new Set([
  "P", "DIV", "LI", "UL", "OL", "TR", "TABLE", "THEAD", "TBODY", "TFOOT", "SECTION", "ARTICLE", "HEADER", "FOOTER",
  "NAV", "MAIN", "ASIDE", "H1", "H2", "H3", "H4", "H5", "H6", "FORM", "FIELDSET", "LEGEND", "DL", "DT", "DD",
  "BLOCKQUOTE", "PRE", "FIGURE", "FIGCAPTION", "DETAILS", "DIALOG", "HR", "ADDRESS", "CAPTION",
]);
const MAX_NODES = 40_000;
const MAX_TEXT = 600_000;

interface Walk {
  lines: string[];
  cur: string;
  nodes: number;
  size: number;
  origin: string;
  inRow: boolean;
  cellIndex: number;
}

function flush(w: Walk) {
  const line = w.cur.replace(/[ \t]+/g, " ").trim();
  if (line && line !== "|") {
    w.lines.push(line);
    w.size += line.length + 1;
  }
  w.cur = "";
}
const emit = (w: Walk, s: string) => {
  if (!s) return;
  w.cur += (w.cur && !/\s$/.test(w.cur) && !/^\s/.test(s) ? " " : "") + s;
};

function hiddenSubtree(el: Element): boolean {
  if ((el as HTMLElement).hidden || el.getAttribute("aria-hidden") === "true") return true;
  if (el.hasAttribute("data-anymcp-banner")) return true; // AnyMCP's own indicator
  if (el.matches(PRIVATE_AREA)) return true;
  if (el instanceof HTMLElement || el instanceof SVGElement) {
    const cv = (el as HTMLElement).checkVisibility?.({ visibilityProperty: true });
    if (cv === false && getComputedStyle(el).display !== "contents") return true;
  }
  return false;
}

function walkNode(node: Node, w: Walk, parentClickable: boolean, depth: number): void {
  if (w.nodes++ > MAX_NODES || w.size > MAX_TEXT || depth > 200) return;
  if (node.nodeType === Node.TEXT_NODE) {
    emit(w, norm(node.nodeValue));
    return;
  }
  if (node instanceof ShadowRoot) {
    for (const c of node.childNodes) walkNode(c, w, parentClickable, depth + 1);
    return;
  }
  if (!(node instanceof Element)) return;
  const el = node;
  const tag = el.tagName;
  if (SKIP.has(tag) || hiddenSubtree(el)) return;

  if (tag === "IFRAME" || tag === "FRAME") {
    let doc: Document | null = null;
    try {
      doc = (el as HTMLIFrameElement).contentDocument;
    } catch {
      doc = null;
    }
    flush(w);
    if (doc?.body) {
      walkNode(doc.body, w, false, depth + 1);
      flush(w);
    } else {
      const src = cleanUrl((el as HTMLIFrameElement).src || "");
      w.lines.push(`[embedded frame${src ? ` from ${src.host}` : ""}: AnyMCP cannot see inside it]`);
    }
    return;
  }

  const kind = controlKind(el, parentClickable);
  if (kind) {
    emit(w, token(el, kind, w.origin));
    // containers of options keep their options visible; anything else is described by its token
    if (kind !== "clickable") return;
  }
  if (tag === "BR") return flush(w);
  if (tag === "IMG") {
    const alt = norm(el.getAttribute("alt"));
    if (alt && !kind) emit(w, `[image: ${clip(alt, 100)}]`);
    return;
  }
  if (el instanceof HTMLSlotElement) {
    const assigned = el.assignedNodes({ flatten: true });
    if (assigned.length) {
      for (const c of assigned) walkNode(c, w, parentClickable || kind === "clickable", depth + 1);
      return;
    }
  }

  const block = BLOCK.has(tag);
  if (block) flush(w);
  if (/^H[1-6]$/.test(tag)) emit(w, `${"#".repeat(Number(tag[1]))} `);
  else if (tag === "LI") emit(w, "- ");
  else if (tag === "TR") {
    emit(w, "|");
    w.inRow = true;
  } else if ((tag === "TD" || tag === "TH") && w.cur && !w.cur.endsWith("|")) emit(w, "|");

  const sr = shadowRootOf(el);
  const children: Iterable<Node> = sr ? [sr] : el.childNodes;
  for (const c of children) walkNode(c, w, parentClickable || kind === "clickable", depth + 1);

  if (tag === "TD" || tag === "TH") emit(w, "|");
  if (block) flush(w);
}

export const PART_CHARS = 15_000;

export interface PageSnapshot {
  site: string;
  url: string;
  title: string;
  did: string;
  content: string;
  truncated: boolean;
  part: number;
  parts: number;
}

/** The whole page as lines of text with control tokens, then the requested part of it. */
export function snapshot(origin: string, opts: { find?: string; part?: number; did?: string } = {}): PageSnapshot {
  const w: Walk = { lines: [], cur: "", nodes: 0, size: 0, origin, inRow: false, cellIndex: 0 };
  if (document.body) walkNode(document.body, w, false, 0);
  flush(w);
  let lines = w.lines;
  const notes: string[] = [];
  if (w.nodes > MAX_NODES || w.size > MAX_TEXT) notes.push("(AnyMCP read the first part of a very large page only.)");
  if (opts.find) {
    const words = norm(opts.find).toLowerCase().split(" ").filter(Boolean);
    lines = lines.filter((l) => {
      const low = l.toLowerCase();
      return words.every((x) => low.includes(x));
    });
    notes.unshift(lines.length ? `(Only the ${lines.length} line(s) containing “${clip(norm(opts.find), 60)}”.)` : `(No line contains “${clip(norm(opts.find), 60)}”.)`);
  }
  // split into parts at line boundaries
  const parts: string[] = [];
  let buf = "";
  for (const l of lines) {
    const piece = l.length > PART_CHARS ? `${l.slice(0, PART_CHARS - 1)}…` : l;
    if (buf && buf.length + piece.length + 1 > PART_CHARS) {
      parts.push(buf);
      buf = "";
    }
    buf += (buf ? "\n" : "") + piece;
  }
  if (buf || !parts.length) parts.push(buf);
  const part = Math.min(Math.max(1, opts.part ?? 1), parts.length);
  let content = parts[part - 1]!;
  if (!content.trim()) content = "(The page shows no text or controls AnyMCP can read. It may still be loading, be drawn on a canvas, or live in a frame from another website.)";
  if (parts.length > part) notes.push(`(Part ${part} of ${parts.length}: call site_read with part=${part + 1} for more.)`);
  if (notes.length) content = `${notes.join(" ")}\n${content}`;
  const u = cleanUrl(location.href);
  return {
    site: origin,
    url: u ? u.href : location.origin,
    title: clip(norm(document.title), 200),
    did: opts.did ?? "Read the page.",
    content,
    truncated: parts.length > part,
    part,
    parts: parts.length,
  };
}

// ---------------------------------------------------------------- waiting for the page to settle
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resolve when the page has had no DOM changes for `quietMs`, or after `maxMs`. */
export async function settle(maxMs = 3000, quietMs = 400): Promise<void> {
  const start = Date.now();
  while (document.readyState === "loading" && Date.now() - start < maxMs) await sleep(50);
  let last = Date.now();
  const obs = new MutationObserver(() => (last = Date.now()));
  obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  try {
    while (Date.now() - start < maxMs && Date.now() - last < quietMs) await sleep(50);
  } finally {
    obs.disconnect();
  }
}

// ---------------------------------------------------------------- does this action look like it changes data?
// Owner decision (2026-11-28): turning Instant on for a site is consent to act there; actions that look like buying,
// sending, deleting or submitting still ask every time. This is a HEURISTIC (docs/known-limitations.md says so).
const RISKY_CONTROL =
  /\b(buy|purchase|place (my |your )?order|order now|complete (the )?order|submit order|confirm order|check ?out|pay|payment|donate|subscribe|unsubscribe|submit|send|post|publish|tweet|delete|remove|erase|destroy|discard|cancel (my |your |the )?(order|subscription|booking|account|membership|plan|reservation)|confirm|transfer|withdraw|book now|reserve|apply|register|sign ?up|sign ?out|log ?out|create (an )?account|close (my |your )?account|save|upload|add to (cart|basket|bag|order|trolley))\b/i;
const RISKY_LINK = /\b(delete|remove|unsubscribe|sign ?out|log ?out|cancel (my |your |the )?(order|subscription|booking|account|membership|plan))\b/i;

function formSendsData(form: HTMLFormElement | null): boolean {
  if (!form) return false;
  const method = (form.getAttribute("method") ?? "get").toLowerCase();
  return method !== "get" && method !== "dialog";
}

/** The submit control a click on `el` would trigger, if any. */
function submitterForm(el: Element): HTMLFormElement | null {
  if (el instanceof HTMLButtonElement && el.type === "submit") return el.form;
  if (el instanceof HTMLInputElement && (el.type === "submit" || el.type === "image")) return el.form;
  return null;
}

export type InstantAction =
  | { action: "click"; ref: string }
  | { action: "type"; ref: string; text: string; pressEnter: boolean }
  | { action: "select"; ref: string; value: string }
  | { action: "press"; ref?: string; key: InstantKey };

/** Why the person should approve this action first, or null when it may run straight away. */
export function riskOf(el: Element, a: InstantAction): string | null {
  const name = nameOf(el);
  const valueText = el instanceof HTMLInputElement && ["submit", "button"].includes(el.type) ? el.value : "";
  const words = `${name} ${valueText}`;
  if (a.action === "click") {
    if (el.tagName === "A") return RISKY_LINK.test(words) ? `the link is named “${clip(name, 60)}”` : null;
    if (formSendsData(submitterForm(el))) return "it submits a form that sends data to the website";
    if (RISKY_CONTROL.test(words)) return `it is named “${clip(name, 60)}”`;
    return null;
  }
  const entersAfter = a.action === "press" ? a.key === "Enter" : a.action === "type" && a.pressEnter;
  if (!entersAfter) return null;
  if (isEditableRoot(el) || el instanceof HTMLTextAreaElement) return "pressing Enter in this box often sends a message";
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    const form = el.form;
    if (formSendsData(form)) return "pressing Enter submits a form that sends data to the website";
    const def = form ? defaultButton(form) : null;
    if (def && RISKY_CONTROL.test(nameOf(def))) return `pressing Enter clicks “${clip(nameOf(def), 60)}”`;
  }
  return null;
}

/** The kind of control in words a person uses (tokens for the AI app keep the short names). */
const FRIENDLY: Record<string, string> = { textbox: "text box", searchbox: "search box", combobox: "dropdown", menuitem: "menu item", menuitemcheckbox: "menu item", menuitemradio: "menu item", radio: "option button", clickable: "element", "file-upload": "file upload", "color-picker": "colour picker", spinbutton: "number box", treeitem: "item" };
const friendlyKind = (k: string | null) => (k ? (FRIENDLY[k] ?? k) : "element");

/** How the action reads to a person, e.g. Click the button “Place order”. */
export function describeAction(el: Element | null, a: InstantAction): string {
  const what = el ? `${friendlyKind(controlKind(el, false))} “${clip(nameOf(el) || "(no name)", 80)}”` : "the focused element";
  switch (a.action) {
    case "click":
      return `Click the ${what}`;
    case "type":
      return `Type “${clip(a.text, 120)}” into the ${what}${a.pressEnter ? ", then press Enter" : ""}`;
    case "select":
      return `Set the ${what} to “${clip(a.value, 80)}”`;
    case "press":
      return `Press ${a.key} in the ${what}`;
  }
}

// ---------------------------------------------------------------- acting
export type ActResult = { ok: true; did: string } | { ok: false; code: string; detail: string; acted?: boolean };
export type CheckResult = { ok: true; risk: string | null; actionText: string; fingerprint: string } | { ok: false; code: string; detail: string };

function target(a: InstantAction): { el: Element } | { fail: { ok: false; code: string; detail: string } } {
  if (a.action === "press" && !a.ref) {
    const el = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    return { el };
  }
  const el = elementFor(a.ref!);
  if (!el) return { fail: { ok: false, code: "stale_element", detail: `${a.ref} is not on the page any more (the page changed). Call site_read for fresh references.` } };
  return { el };
}

/** Refusals that hold whatever the person approves. */
function refusal(el: Element, a: InstantAction, origin: string): { code: string; detail: string } | null {
  if (composedClosest(el, PRIVATE_AREA)) return { code: "sensitive_field", detail: "That part of the page is marked as private, so AnyMCP will not use it." };
  if (isSecret(el)) return { code: "sensitive_field", detail: "That looks like a password, payment or secret field. AnyMCP never reads or fills those: ask the user to do it." };
  if (a.action === "click") {
    const a_ = el.closest("a[href]") as HTMLAnchorElement | null;
    if (a_ && !sameOriginHref(a_.href, [origin])) {
      const u = cleanUrl(a_.href);
      return { code: "wrong_origin", detail: `That link leads to ${u?.host ?? "another website"}. Instant is on for ${origin} only; the user can turn it on for that site too.` };
    }
    const form = submitterForm(el);
    if (form && form.getAttribute("action") && !sameOriginHref(form.action, [origin])) return { code: "wrong_origin", detail: "That form would send data to a different website." };
    if (el instanceof HTMLInputElement && el.type === "file") return { code: "precondition_unmet", detail: "File uploads are not supported." };
  }
  if (a.action === "type") {
    const textual = isEditableRoot(el) || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(el.type));
    if (!textual) return { code: "precondition_unmet", detail: el instanceof HTMLSelectElement || toggleKind(el) ? "That is a dropdown or checkbox: use site_select." : "That element is not a text box." };
  }
  if (a.action === "select" && !(el instanceof HTMLSelectElement) && !toggleKind(el)) {
    return { code: "precondition_unmet", detail: "site_select works on real dropdowns, checkboxes, switches and option buttons. For a custom dropdown, click it, then click the option." };
  }
  if ((a.action === "type" && a.pressEnter) || (a.action === "press" && a.key === "Enter")) {
    const form = (el as HTMLInputElement).form;
    if (form) {
      const def = defaultButton(form);
      const goesTo = def && submitterForm(def) && form.getAttribute("action") ? form.action : form.getAttribute("action") ? form.action : null;
      if (goesTo && !sameOriginHref(goesTo, [origin])) return { code: "wrong_origin", detail: "Pressing Enter would send that form to a different website." };
    }
  }
  return null;
}

export function check(a: InstantAction, origin: string): CheckResult {
  const t = target(a);
  if ("fail" in t) return t.fail;
  const r = refusal(t.el, a, origin);
  if (r) return { ok: false, ...r };
  return { ok: true, risk: riskOf(t.el, a), actionText: describeAction(t.el, a), fingerprint: fingerprintElement(t.el) };
}

const KEY_CODES: Record<InstantKey, number> = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38 };

function focusables(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("a[href],button,input:not([type=hidden]),select,textarea,[tabindex],[contenteditable=true]")].filter(
    (e) => e.tabIndex >= 0 && !isDisabled(e) && e.checkVisibility?.({ visibilityProperty: true }) !== false,
  );
}

function pressKey(el: Element, key: InstantKey): void {
  const init = { key, code: key, keyCode: KEY_CODES[key], which: KEY_CODES[key], bubbles: true, cancelable: true, composed: true } as KeyboardEventInit;
  const proceed = el.dispatchEvent(new KeyboardEvent("keydown", init));
  if (proceed && key === "Tab") {
    // a simulated Tab does not move focus by itself: do what the browser would
    const list = focusables();
    const next = list[(list.indexOf(el as HTMLElement) + 1) % Math.max(1, list.length)];
    next?.focus();
  }
  el.dispatchEvent(new KeyboardEvent("keyup", init));
}

/**
 * Perform the action. `expected` is the fingerprint the person approved (null when no approval was needed); if the
 * element no longer matches it, nothing is done.
 */
export async function act(a: InstantAction, origin: string, expected: string | null): Promise<ActResult> {
  const t = target(a);
  if ("fail" in t) return t.fail;
  const el = t.el;
  const r = refusal(el, a, origin);
  if (r) return { ok: false, ...r };
  if (expected !== null && fingerprintElement(el) !== expected) {
    return { ok: false, code: "approval_binding_changed", detail: "The element changed after the user approved, so AnyMCP did nothing." };
  }
  const desc = describeAction(el, a);
  switch (a.action) {
    case "click": {
      if (isDisabled(el)) return { ok: false, code: "precondition_unmet", detail: "That control is disabled." };
      (el as HTMLElement).scrollIntoView?.({ block: "center" });
      if (el instanceof HTMLElement) el.click();
      else el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
      return { ok: true, did: `${desc}.` };
    }
    case "type": {
      const filled = await fillElement(el, a.text);
      if (!filled.ok) return { ok: false, code: filled.code, detail: filled.detail, acted: filled.acted };
      if (a.pressEnter) pressEnter(el as HTMLElement);
      return { ok: true, did: `${desc}.` };
    }
    case "select": {
      const filled = await fillElement(el, a.value);
      if (!filled.ok) return { ok: false, code: filled.code, detail: filled.detail, acted: filled.acted };
      return { ok: true, did: `${desc}.` };
    }
    case "press": {
      if (a.key === "Enter" && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || isEditableRoot(el))) pressEnter(el as HTMLElement);
      else pressKey(el, a.key);
      return { ok: true, did: `${desc}.` };
    }
  }
}

export async function scroll(direction: "down" | "up" | "top" | "bottom"): Promise<string> {
  const se = document.scrollingElement ?? document.documentElement;
  // pages that scroll an inner box instead of the window: use the biggest scrollable box
  let box: Element = se;
  if (se.scrollHeight <= innerHeight + 2) {
    let best = 0;
    for (const el of document.querySelectorAll("main,div,section,article,ul")) {
      if (el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.clientHeight * el.clientWidth > best) {
        best = el.clientHeight * el.clientWidth;
        box = el;
      }
    }
  }
  const page = box === se ? innerHeight : box.clientHeight;
  const before = box.scrollTop;
  if (direction === "down") box.scrollBy({ top: page * 0.9 });
  else if (direction === "up") box.scrollBy({ top: -page * 0.9 });
  else if (direction === "top") box.scrollTo({ top: 0 });
  else box.scrollTo({ top: box.scrollHeight });
  await settle(2500, 500);
  const moved = Math.round(box.scrollTop - before);
  return moved === 0 ? `Scrolled ${direction}: the page did not move (already at the ${direction === "up" || direction === "top" ? "top" : "bottom"}).` : `Scrolled ${direction}.`;
}

export async function waitForText(text: string, timeoutMs: number): Promise<boolean> {
  const want = norm(text).toLowerCase();
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (norm(document.body?.innerText).toLowerCase().includes(want)) return true;
    if (Date.now() >= deadline) return false;
    await sleep(200);
  }
}
