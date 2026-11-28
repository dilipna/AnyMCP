// Instant mode on the harder kinds of page, end to end (real Chromium, built extension, real bridge, official MCP SDK
// client): a single-page app (custom dropdown, Enter with no form, links that change the address without loading a
// page), a web component whose button lives in a shadow root, a rich text editor that keeps its own model, a chat box
// where Enter SENDS (must ask first), and a setting that saves itself (documented: runs without asking).
// Ground truth comes from the fixture: its product data and its own logs of what it received.

import { expect, test, type Page } from "@playwright/test";
import type { Client } from "@modelcontextprotocol/client";
import { searchProducts } from "anymcp-fixture";
import type { ResultEnvelope } from "anymcp-protocol";
import { startStack, waitForState, type Stack } from "./harness";

let s: Stack;
let client: Client;
let tab: Page | null = null;

const content = (env: ResultEnvelope) => (env.output as { content: string }).content;
function ref(text: string, kindAndName: string): string {
  const esc = kindAndName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\[(e\\d+) ${esc}`).exec(text);
  if (!m) throw new Error(`no control ${kindAndName} in:\n${text}`);
  return m[1]!;
}
const run = async (name: string, args: Record<string, unknown> = {}) => {
  const env = await s.run(client, name, args);
  return env;
};
const ok = (env: ResultEnvelope) => expect(env.status, `${env.reasonCode}: ${env.message}`).toBe("success");

/** Open a page in a tab of the person's own and turn Instant on for it, as the panel's button does. */
async function instantOn(path: string) {
  tab = await s.context.newPage();
  await tab.goto(`${s.fixture.origin}${path}`);
  await tab.bringToFront();
  const r = await s.call({ type: "instant.start" });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await waitForState(s, (x) => x.instant.sessions.length === 1);
}

test.beforeAll(async () => {
  s = await startStack({ tools: [] });
  client = await s.mcp();
});
test.afterAll(async () => {
  await s?.close();
});
test.beforeEach(async () => {
  await s.chaos({ reset: true });
});
test.afterEach(async () => {
  for (const x of (await s.state()).instant.sessions) await s.call({ type: "instant.stop", tabId: x.tabId });
  await tab?.close().catch(() => undefined);
  tab = null;
});

test("single-page app: custom dropdown, Enter with no form, a link that only changes the address", async () => {
  await instantOn("/app");
  // the app draws itself after load: wait for it the way an AI app would
  const w = await run("site_wait_for", { text: "Product finder", timeout_seconds: 10 });
  ok(w);
  const c0 = content(w);

  // custom (ARIA) dropdown: click the opener, then the option
  const opened = await run("site_click", { ref: ref(c0, 'combobox "Category"') });
  ok(opened);
  const lighting = await run("site_click", { ref: ref(content(opened), 'option "Lighting"') });
  ok(lighting);
  expect(content(lighting)).toMatch(/combobox "Category"/);

  // Enter in a search box the page listens to itself (no form, no button)
  const typed = await run("site_type", { ref: ref(content(lighting), 'textbox "Find a product"'), text: "lamp", press_enter: true });
  ok(typed);
  const want = searchProducts({ term: "lamp", category: "Lighting" }).map((p) => p.name);
  expect(want.length).toBeGreaterThan(1);
  for (const name of want) expect(content(typed)).toContain(`link "${name}"`);
  expect(content(typed)).not.toContain("Solar path lamp"); // a Garden lamp: the category choice took effect

  // a result link changes the address with pushState; the detail is drawn after a request
  const opened2 = await run("site_click", { ref: ref(content(typed), 'link "Brass desk lamp"') });
  ok(opened2);
  const detail = await run("site_wait_for", { text: "Back to finder", timeout_seconds: 10 });
  ok(detail);
  expect(content(detail)).toContain("$49.50");
  expect(detail.source?.path).toBe("/app/p/brass-desk-lamp");
  expect(tab!.url()).toBe(`${s.fixture.origin}/app/p/brass-desk-lamp`);
});

test("web component: the button inside a shadow root, after a dropdown, a checkbox and an option button", async () => {
  await instantOn("/catalog?lang=en");
  const r = await run("site_read");
  ok(r);
  const c = content(r);
  const find = ref(c, 'button "Find products"'); // rendered inside <acme-button>'s shadow root, label through a <slot>
  ok(await run("site_type", { ref: ref(c, 'textbox "Search products"'), text: "lamp" }));
  ok(await run("site_select", { ref: ref(c, 'dropdown "Category"'), value: "Lighting" }));
  ok(await run("site_select", { ref: ref(c, 'checkbox "In stock only"'), value: "true" }));
  ok(await run("site_select", { ref: ref(c, 'radio "Lowest price"'), value: "true" }));
  const res = await run("site_click", { ref: find });
  ok(res);
  const want = searchProducts({ term: "lamp", category: "Lighting", inStock: true, sort: "price" }).map((p) => p.name);
  const got = [...content(res).matchAll(/^- (.+?) — \$/gm)].map((m) => m[1]);
  expect(got).toEqual(want); // same products, same order (lowest price first)
});

test("rich text: an editor with its own model receives the text; Enter in a chat box asks before sending", async () => {
  await instantOn("/compose");
  const r = await run("site_read");
  ok(r);
  const c = content(r);

  // the reply editor applies only beforeinput events to its model; its preview shows what the model holds
  const reply = await run("site_type", { ref: ref(c, 'textbox "Reply"'), text: "Thanks for waiting, it ships today." });
  ok(reply);
  await expect(tab!.getByTestId("reply-preview")).toHaveText("Thanks for waiting, it ships today.");

  // Enter in the chat box sends a message: decline first (nothing sent), then approve (sent once)
  const chat = ref(c, 'textbox "Message #support"');
  let pending = run("site_type", { ref: chat, text: "Back in five minutes", press_enter: true });
  let st = await waitForState(s, (x) => !!x.approval);
  expect(st.approval?.instant?.reason).toContain("sends a message");
  await s.decline();
  const declined = await pending;
  expect(declined.status).toBe("rejected");
  expect(s.fixture.state.chatLog).toHaveLength(0);

  pending = run("site_type", { ref: chat, text: "Back in five minutes", press_enter: true });
  st = await waitForState(s, (x) => !!x.approval);
  await s.approve();
  const sent = await pending;
  ok(sent);
  expect(s.fixture.state.chatLog.map((m) => m.text)).toEqual(["Back in five minutes"]);
  expect(content(sent)).toContain("Sent to #support");
});

test("a setting that saves itself runs without asking (the documented limit of the heuristic)", async () => {
  await instantOn("/settings");
  const r = await run("site_read");
  ok(r);
  const sel = await run("site_select", { ref: ref(content(r), 'dropdown "Reminder frequency"'), value: "Weekly" });
  ok(sel);
  expect((await s.state()).approval).toBeNull();
  expect(s.fixture.state.settingsLog.at(-1)?.patch).toEqual({ frequency: "Weekly" });
  expect(content(sel)).toContain("Saved: reminders Weekly");
});
