// What the AI app may do on an Instant site, chosen by the person in the panel (0.3.0): "Read only", "Ask before
// risky actions" (the default) and "Ask before every action". REAL Chromium + the built extension + the real bridge +
// the official MCP SDK client; the person's choices are clicks in the real side panel, and "nothing changed" is checked
// in the page itself.

import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Client } from "@modelcontextprotocol/client";
import type { ResultEnvelope } from "anymcp-protocol";
import { startStack, waitForState, type Stack } from "./harness";

test.describe.configure({ mode: "serial" }); // one story in one tab

let s: Stack;
let client: Client;
let site: Page;
let card: Locator;

const content = (env: ResultEnvelope) => (env.output as { content: string }).content;
function ref(text: string, kindAndName: string): string {
  const esc = kindAndName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\[(e\\d+) ${esc}`).exec(text);
  if (!m) throw new Error(`no control ${kindAndName} in:\n${text}`);
  return m[1]!;
}
const run = (name: string, args: Record<string, unknown> = {}) => s.run(client, name, args);
const mode = async () => (await s.state()).instant.sessions[0]?.mode;

test.beforeAll(async () => {
  s = await startStack();
  client = await s.mcp();
});
test.afterAll(async () => {
  await s?.close();
});

test("the default asks only before risky actions, and the panel shows the three choices", async () => {
  await s.chaos({ reset: true });
  site = await s.context.newPage();
  await site.goto(`${s.fixture.origin}/orders`);
  await site.bringToFront();
  const host = s.fixture.origin.replace(/^https?:\/\//, "");
  card = s.panel.getByRole("region", { name: `This site: ${host}` });
  await card.getByRole("button", { name: "Turn on Instant MCP" }).click();
  await waitForState(s, (x) => x.instant.sessions.length === 1);

  expect(await mode()).toBe("ask_risky");
  const group = card.getByRole("group", { name: `What your AI app may do on ${host}` });
  await expect(group.getByRole("radio")).toHaveCount(3);
  await expect(group.getByRole("radio", { name: /Ask before risky actions/ })).toBeChecked();
  const list = await run("site_list");
  expect(list.message).toContain("asks before risky actions");
});

test("read only: reading and scrolling work; typing, clicking, keys and opening pages are refused and nothing changes", async () => {
  await card.getByRole("radio", { name: /Read only/ }).click();
  await waitForState(s, (x) => x.instant.sessions[0]?.mode === "read");
  await expect(card).toContainText("Instant MCP is on, read only");
  expect((await run("site_list")).message).toContain("read only");

  const r = await run("site_read");
  expect(r.status, r.message).toBe("success");
  const box = ref(content(r), 'textbox "Order ID"');
  const search = ref(content(r), 'button "Search"');
  const refused: [string, Record<string, unknown>][] = [
    ["site_type", { ref: box, text: "A-1001", press_enter: true }],
    ["site_click", { ref: search }],
    ["site_select", { ref: box, value: "x" }],
    ["site_press_key", { key: "Enter" }],
    ["site_go_to", { url: "/orders/A-1001" }],
  ];
  for (const [name, args] of refused) {
    const x = await run(name, args);
    expect(x.status, `${name}: ${x.message}`).toBe("denied");
    expect(x.reasonCode).toBe("tool_disabled");
    expect(x.actionMayHaveOccurred).toBe(false);
    expect(x.message).toContain("read-only");
  }
  expect((await s.state()).approval).toBeFalsy(); // refused outright, no approval sheet
  expect(site.url()).toBe(`${s.fixture.origin}/orders`);
  await expect(site.locator("#q")).toHaveValue("");

  const sc = await run("site_scroll", { direction: "down" });
  expect(sc.status, sc.message).toBe("success");
});

test("ask before every action: an ordinary search and opening a page ask first; decline does nothing, approve does it once", async () => {
  await card.getByRole("radio", { name: /Ask before every action/ }).click();
  await waitForState(s, (x) => x.instant.sessions[0]?.mode === "ask_all");
  await expect(card).toContainText("every click, typing, choice and page change");

  const box = ref(content(await run("site_read")), 'textbox "Order ID"');
  // typing into a search box runs at once by default; here it asks
  let pending = run("site_type", { ref: box, text: "A-1012", press_enter: true });
  let st = await waitForState(s, (x) => !!x.approval);
  expect(st.approval?.instant?.reason).toContain("Ask before every action");
  await expect(s.panel.getByRole("alertdialog")).toContainText("A-1012");
  await s.decline();
  const declined = await pending;
  expect(declined.status).toBe("rejected");
  expect(declined.actionMayHaveOccurred).toBe(false);
  await expect(site.locator("#q")).toHaveValue("");

  pending = run("site_type", { ref: box, text: "A-1012", press_enter: true });
  await waitForState(s, (x) => !!x.approval);
  await s.approve();
  const typed = await pending;
  expect(typed.status, typed.message).toBe("success");
  expect(content(typed)).toContain("A-1012");

  // opening a page on the same site asks too, showing the address
  pending = run("site_go_to", { url: "/orders/A-1003" });
  st = await waitForState(s, (x) => !!x.approval);
  expect(st.approval?.actionText).toContain("Open /orders/A-1003");
  await s.decline();
  expect((await pending).status).toBe("rejected");
  expect(site.url()).not.toContain("/orders/A-1003");

  pending = run("site_go_to", { url: "/orders/A-1003" });
  await waitForState(s, (x) => !!x.approval);
  await s.approve();
  const opened = await pending;
  expect(opened.status, opened.message).toBe("success");
  expect(site.url()).toBe(`${s.fixture.origin}/orders/A-1003`);
  // other websites stay refused, without asking
  const away = await run("site_go_to", { url: "https://example.com/" });
  expect(away.status).toBe("denied");
  expect(away.reasonCode).toBe("wrong_origin");
});

test("back to the default: an ordinary action runs without asking again", async () => {
  await card.getByRole("radio", { name: /Ask before risky actions/ }).click();
  await waitForState(s, (x) => x.instant.sessions[0]?.mode === "ask_risky");
  const go = await run("site_go_to", { url: "/orders" });
  expect(go.status, go.message).toBe("success");
  expect((await s.state()).approval).toBeFalsy();
  expect(s.fixture.state.writeLog).toHaveLength(0); // nothing in this story wrote data
});
