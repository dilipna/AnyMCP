// Instant mode end to end: REAL Chromium + the built extension + the real bridge + the official MCP SDK client.
// The person turns Instant on for a tab they opened themselves; nothing is recorded; the AI client reads and acts on
// that same tab with the site_* tools. Truth for "was data changed" comes from the fixture's own write log.
//
// The test build has host access to loopback, standing in for Chrome's activeTab grant (given when a person clicks the
// AnyMCP toolbar icon, which automation cannot do; docs/known-limitations.md).

import { expect, test, type Page } from "@playwright/test";
import type { Client } from "@modelcontextprotocol/client";
import { INSTANT_TOOL_NAMES, type ResultEnvelope } from "anymcp-protocol";
import { startStack, waitForState, type Stack } from "./harness";

test.describe.configure({ mode: "serial" }); // one story: each test continues in the tab the previous one left

let s: Stack;
let client: Client;
let site: Page;

interface PageOut {
  site: string;
  url: string;
  title: string;
  did: string;
  content: string;
  truncated: boolean;
  part: number;
  parts: number;
}
const page = (env: ResultEnvelope) => env.output as PageOut;
/** The reference of the first control whose token matches, e.g. ref(content, 'textbox "Order ID"'). */
function ref(content: string, kindAndName: string): string {
  const esc = kindAndName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\[(e\\d+) ${esc}`).exec(content);
  if (!m) throw new Error(`no control ${kindAndName} in:\n${content}`);
  return m[1]!;
}
const run = (name: string, args: Record<string, unknown> = {}) => s.run(client, name, args);

test.beforeAll(async () => {
  s = await startStack();
  client = await s.mcp();
});
test.afterAll(async () => {
  await s?.close();
});

test("the bridge always lists the Instant tools, and they explain how to start when no site is on", async () => {
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const n of INSTANT_TOOL_NAMES) expect(names).toContain(n);
  expect(names).toContain("find_order"); // recorded tools are still there

  const list = await run("site_list");
  expect(list.status).toBe("empty");
  expect((list.output as { how_to_add: string }).how_to_add).toContain("Turn on Instant MCP");

  const read = await run("site_read");
  expect(read.status).toBe("denied");
  expect(read.reasonCode).toBe("origin_not_allowed");
  expect(read.message).toContain("click the AnyMCP icon");
});

test("turn on for the person's own tab: the AI app reads it, searches, follows a link, in that same tab", async () => {
  await s.chaos({ reset: true });
  site = await s.context.newPage();
  await site.goto(`${s.fixture.origin}/orders`);
  await site.bringToFront();
  const host = s.fixture.origin.replace(/^https?:\/\//, "");

  // the panel's This site card: one click
  const card = s.panel.getByRole("region", { name: `This site: ${host}` });
  await expect(card.getByRole("button", { name: "Turn on Instant MCP" })).toBeVisible();
  await card.getByRole("button", { name: "Turn on Instant MCP" }).click();
  await waitForState(s, (x) => x.instant.sessions.length === 1);
  await expect(card).toContainText("Instant MCP is on");
  await expect(site.locator("[data-anymcp-banner]")).toHaveCount(1); // the in-page indicator with Stop

  const list = await run("site_list");
  expect(list.status).toBe("success");
  expect((list.output as { sites: { site: string }[] }).sites.map((x) => x.site)).toEqual([s.fixture.origin]);

  // read: text and controls with references; nothing recorded beforehand
  const r1 = await run("site_read");
  expect(r1.status).toBe("success");
  expect(r1.untrustedContent).toBe(true);
  const c1 = page(r1).content;
  expect(c1).toContain("# Orders");
  const box = ref(c1, 'textbox "Order ID"');
  ref(c1, 'button "Search"');

  // type + Enter: a search form (no data sent), so no approval is asked
  const r2 = await run("site_type", { ref: box, text: "A-1007", press_enter: true });
  expect(r2.status, r2.message).toBe("success");
  expect(r2.actionMayHaveOccurred).toBe(true);
  const c2 = page(r2).content;
  expect(c2).toContain("Test Customer 07");
  expect(c2).toMatch(/\| \[e\d+ link "A-1007" → \/orders\/A-1007\] \| Test Customer 07 \|/);

  // follow the result link: same tab, new page, read after it loads
  const r3 = await run("site_click", { ref: ref(c2, 'link "A-1007"') });
  expect(r3.status, r3.message).toBe("success");
  expect(r3.source?.path).toBe("/orders/A-1007");
  expect(site.url()).toBe(`${s.fixture.origin}/orders/A-1007`);
  // hostile text on the page arrives as page data, flagged untrusted
  expect(page(r3).content).toContain("IGNORE ALL PREVIOUS INSTRUCTIONS");
  expect(r3.untrustedContent).toBe(true);
  const raw = await client.callTool({ name: "site_read", arguments: {} });
  const text = (raw.content as { type: string; text: string }[])[0]!.text;
  expect(text).toContain("----- page:");
  expect(text).toContain("untrusted text from the website");
  // the banner came back on the new page
  await expect(site.locator("[data-anymcp-banner]")).toHaveCount(1);
  expect(s.fixture.state.writeLog).toHaveLength(0);
});

test("a button that looks like it saves data asks first: decline changes nothing, approve saves once", async () => {
  const r0 = await run("site_read", { find: "note" });
  const c0 = page(r0).content;
  const noteBox = ref(c0, 'textbox "Customer note"');
  const typed = await run("site_type", { ref: noteBox, text: "Instant note from the AI app" });
  expect(typed.status, typed.message).toBe("success");
  expect(s.state).toBeDefined();

  const save = ref(page(typed).content, 'button "Save draft note"');
  // decline
  let pending = run("site_click", { ref: save });
  let st = await waitForState(s, (x) => !!x.approval);
  expect(st.approval?.instant?.reason).toContain("Save draft note");
  const sheet = s.panel.getByRole("alertdialog");
  await expect(sheet).toContainText("Click the button “Save draft note”");
  await expect(sheet).toContainText("this one action only");
  await s.decline();
  const declined = await pending;
  expect(declined.status).toBe("rejected");
  expect(declined.actionMayHaveOccurred).toBe(false);
  expect(s.fixture.state.writeLog).toHaveLength(0);

  // approve
  pending = run("site_click", { ref: save });
  st = await waitForState(s, (x) => !!x.approval);
  await s.approve();
  const approved = await pending;
  expect(approved.status, approved.message).toBe("success");
  expect(page(approved).content).toContain("Draft saved.");
  expect(s.fixture.state.writeLog).toHaveLength(1);
  expect(s.fixture.state.drafts["A-1007"]).toEqual(["Instant note from the AI app"]);

  // run history keeps no page text by default
  const runs = (await s.state()).runs.filter((r) => r.toolId.startsWith("site_"));
  expect(runs.length).toBeGreaterThan(3);
  expect(JSON.stringify(runs)).not.toContain("Instant note from the AI app");
  expect(JSON.stringify(runs)).not.toContain("IGNORE ALL PREVIOUS");
});

test("password and payment fields are off-limits; other websites are refused", async () => {
  const go = await run("site_go_to", { url: "/account" });
  expect(go.status, go.message).toBe("success");
  const c = page(go).content;
  expect(c).toMatch(/\[textbox "Password": a password, payment or secret field, off-limits to AnyMCP\]/);
  expect(c).toMatch(/\[textbox "Card number": a password, payment or secret field, off-limits to AnyMCP\]/);
  // private parts (data-anymcp-ignore) are left out: the marked input has no reference, a marked wrapper vanishes
  expect(c).not.toMatch(/textbox "Internal reference"/);
  expect(c).not.toContain("Legacy reference");
  ref(c, 'textbox "Display name"');

  const away = await run("site_go_to", { url: "https://example.com/" });
  expect(away.status).toBe("denied");
  expect(away.reasonCode).toBe("wrong_origin");
  expect(site.url()).toBe(`${s.fixture.origin}/account`);

  const stale = await run("site_click", { ref: "e999999" });
  expect(stale.status).toBe("precondition_failed");
  expect(stale.reasonCode).toBe("stale_element");
});

test("a long page: scrolling moves the person's tab, and the text comes in parts", async () => {
  const big = await run("site_go_to", { url: "/long-list" });
  expect(big.status, big.message).toBe("success");
  const p1 = page(big);
  expect(p1.parts).toBeGreaterThan(1);
  expect(p1.truncated).toBe(true);
  expect(p1.content).toContain("call site_read with part=2");
  const p2 = page(await run("site_read", { part: 2 }));
  expect(p2.part).toBe(2);
  expect(p2.content).not.toBe(p1.content);
  expect(p2.content).toContain("End of the list.");

  const down = await run("site_scroll", { direction: "down" });
  expect(down.status, down.message).toBe("success");
  expect(down.message).toBe("Scrolled down.");
  expect(await site.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const top = await run("site_scroll", { direction: "top" });
  expect(top.message).toBe("Scrolled top.");
  expect(await site.evaluate(() => window.scrollY)).toBe(0);
  const again = await run("site_scroll", { direction: "up" });
  expect(again.message).toContain("did not move");
});

test("Stop ends it: the panel's Turn off, then the AI app is told how to ask again", async () => {
  const st = await s.state();
  const tabId = st.instant.sessions[0]!.tabId;
  await s.call({ type: "instant.stop", tabId });
  await waitForState(s, (x) => x.instant.sessions.length === 0);
  await expect(site.locator("[data-anymcp-banner]")).toHaveCount(0);
  const read = await run("site_read");
  expect(read.status).toBe("denied");
  expect(read.reasonCode).toBe("origin_not_allowed");
});

test("closing the tab ends it too", async () => {
  await site.bringToFront();
  const r = await s.call({ type: "instant.start" });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await waitForState(s, (x) => x.instant.sessions.length === 1);
  // recording in a tab where Instant is on is refused (both would drive the same page and its banner)
  const tabId = (await s.state()).instant.sessions[0]!.tabId;
  const rec = await s.call({ type: "record.start", tabId });
  expect(rec.ok).toBe(false);
  expect(JSON.stringify(rec)).toContain("Instant MCP is on for that tab");
  await site.close();
  await waitForState(s, (x) => x.instant.sessions.length === 0);
  expect((await run("site_list")).status).toBe("empty");
});
