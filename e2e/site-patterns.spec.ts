// Structures that real practice sites exposed on 2026-11-23 (eval/results/public-sites-2026-11-23T19-55-49), rebuilt in
// the synthetic fixture so the browser suite keeps covering them. Each tool is recorded through the REAL recorder.
//  - shelf: a value picked on a page where its style is unique must still be the item's own value on pages that
//    repeat the style in a "You may also like" strip (books.toscrape.com: `p.price_color` was ambiguous there).
//  - layout table: quotes in a table used for layout, with no class names (quotes.toscrape.com/tableful). The list
//    guess must not take in the tags rows and the side cell, and a page without quotes must not "succeed".
//  - slow lists: content drawn by a timer after the page has loaded. Reading must wait for it (up to the step
//    timeout), and the tool editor's per-step timeout must be what decides how long (quotes.toscrape.com/js-delayed).

import { expect, test, type Page } from "@playwright/test";
import { DIRECTORY, FILTER_DELAY_MS, SLOW_IMAGE_MS, GROUPED, MARKET, PAYMENTS, SCORES, SHELF, SLOWER_LIST_DELAY_MS, layoutQuotesFor, slowListItems } from "anymcp-fixture";
import type { ResultEnvelope, ToolDefinition } from "anymcp-protocol";
import { PATH_PART_PATTERN, buildDraft, type DraftSpec } from "../packages/extension/src/shared/draft";
import type { TabCandidate } from "../packages/extension/src/shared/panel-api";
import { startStack, waitForState, sleep, type Stack } from "./harness";

let s: Stack;
test.beforeAll(async () => {
  s = await startStack({ tools: [] });
});
test.afterAll(async () => {
  await s?.close();
});

const pathPart = (name: string, example: string) => ({ name, description: name, type: "string" as const, example, maxLength: 100, pattern: PATH_PART_PATTERN, fromPath: true });

/** Opens `path`, waits for `ready`, records one pick (`mode` on `pickSelector`) and a success check, returns the spec. */
async function record(path: string, ready: string, mode: "text" | "list" | "table", pickSelector: string, successSelector: string, actions?: (page: Page) => Promise<void>): Promise<DraftSpec> {
  const page: Page = await s.context.newPage();
  try {
    await page.goto(`${s.fixture.origin}${path}`);
    await page.locator(ready).first().waitFor();
    const r = await s.call<TabCandidate[]>({ type: "tabs.candidates" });
    const tab = (r.ok ? (r.data ?? []) : []).find((t) => t.url === page.url());
    if (!tab) throw new Error("tab not found among candidates");
    expect((await s.call({ type: "record.start", tabId: tab.tabId })).ok).toBe(true);
    await page.locator("[data-anymcp-banner]").waitFor({ state: "attached" });
    if (actions) await actions(page);
    await s.call({ type: "record.pick", mode });
    await waitForState(s, (x) => x.recording?.pick === mode);
    await page.locator(pickSelector).first().click();
    await waitForState(s, (x) => (x.recording?.outputs.length ?? 0) === 1);
    await s.call({ type: "record.pick", mode: "success" });
    await waitForState(s, (x) => x.recording?.pick === "success");
    await page.locator(successSelector).first().click();
    await waitForState(s, (x) => (x.recording?.signals.length ?? 0) === 1);
    await s.call({ type: "record.stop" });
    return ((await s.call<DraftSpec>({ type: "record.spec" })) as { data: DraftSpec }).data;
  } finally {
    await s.call({ type: "record.discard" });
    await page.close();
  }
}

async function saveAndTest(def: ToolDefinition, args: Record<string, unknown>, source: "recorded" | "edited" = "recorded"): Promise<ResultEnvelope> {
  expect((await s.call({ type: "tool.save", definition: def, source })).ok).toBe(true);
  const t = (await s.call<{ envelope: ResultEnvelope }>({ type: "tool.test", id: def.id, version: def.version, args })) as { data: { envelope: ResultEnvelope } };
  return t.data.envelope;
}

async function enable(def: ToolDefinition): Promise<void> {
  expect((await s.call({ type: "tool.enable", id: def.id, version: def.version })).ok).toBe(true);
  const deadline = Date.now() + 5000;
  while (!s.bridge.hub.getTool(def.id) && Date.now() < deadline) await sleep(50);
}

test("shelf: a price picked where its style is unique stays the item's own price on pages with a related strip", async () => {
  const spec = await record("/shelf/quiet-harbour", ".product_main", "text", ".product_main .price_color", "h1");
  spec.id = "shelf_price";
  spec.title = "Shelf price";
  spec.description = "Price of one synthetic shelf item.";
  spec.outputs[0]!.name = "price";
  spec.params.push(pathPart("item", "quiet-harbour"));
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const def = built.definition!;
  const tested = await saveAndTest(def, { item: "quiet-harbour" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ price: "£12.40" });
  await enable(def);

  const client = await s.mcp();
  for (const item of ["north-light", "paper-moons"]) {
    const env = await s.run(client, def.id, { item });
    expect(env.status, `${item}: ${env.message}`).toBe("success");
    expect(env.output).toEqual({ price: SHELF.find((x) => x.slug === item)!.price });
  }
  const miss = await s.run(client, def.id, { item: "no-such-item" });
  expect(miss.status).toBe("precondition_failed");
  expect(miss.actionMayHaveOccurred).toBe(false);
  await client.close();
});

test("a value shown in a heading is read from its place, not found by its own text", async () => {
  // 2026-11-25: the recorder found a picked heading by its own text ("the heading named Quiet Harbour"), so on another
  // item's page the tool looked for that same name: it could only ever return the recorded value, or stop
  const spec = await record("/shelf/quiet-harbour", ".product_main", "text", ".product_main h2", "h1");
  spec.id = "shelf_name";
  spec.title = "Shelf item name";
  spec.description = "Name of one synthetic shelf item.";
  spec.outputs[0]!.name = "name";
  spec.params.push(pathPart("item", "quiet-harbour"));
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  expect(JSON.stringify(built.definition)).not.toContain("Quiet Harbour");
  const def = built.definition!;
  const tested = await saveAndTest(def, { item: "quiet-harbour" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ name: "Quiet Harbour" });
  await enable(def);
  const client = await s.mcp();
  const env = await s.run(client, def.id, { item: "north-light" });
  expect(env.status, env.message).toBe("success");
  expect(env.output).toEqual({ name: "North Light" });
  await client.close();
});

test("ids a page makes up on every load are never used to find a value", async () => {
  // 2026-11-25: the recorder used a picked element's own id whatever it looked like, so a value whose id the page
  // regenerates on each load (the-internet.herokuapp.com/challenging_dom: UUIDs; frameworks: "ember1234") was found
  // by an id that no longer exists on the next visit
  for (const [pick, output, id] of [
    [".product_main .price_color", "price", "made_id_price"],
    [".product_main h2", "name", "made_id_name"],
  ] as const) {
    const spec = await record("/made-ids/quiet-harbour", ".product_main", "text", pick, "h1");
    spec.id = id;
    spec.title = `Shelf ${output} (made-up ids)`;
    spec.description = `The ${output} of one synthetic shelf item on a page with made-up ids.`;
    spec.outputs[0]!.name = output;
    spec.params.push(pathPart("item", "quiet-harbour"));
    const built = buildDraft(spec, 1);
    expect(built.errors).toEqual([]);
    expect(JSON.stringify(built.definition), "a made-up id is in the definition").not.toMatch(/#(ember\d|e[0-9a-f]{7}-)/);
    const def = built.definition!;
    const tested = await saveAndTest(def, { item: "quiet-harbour" }); // a fresh load: every id has changed
    expect(tested.status, tested.message).toBe("success");
    await enable(def);
    const client = await s.mcp();
    const item = SHELF.find((x) => x.slug === "north-light")!;
    const env = await s.run(client, def.id, { item: item.slug });
    expect(env.status, env.message).toBe("success");
    expect(env.output).toEqual({ [output]: output === "price" ? item.price : item.name });
    await client.close();
  }
});

test("a heading over two columns: every value stays under its own heading, and both columns can be kept", async () => {
  // 2026-11-25: cells were matched to headings by position in the heading row, so after "Score" (two columns wide)
  // "Rank" read the second-round score: wrong data, reported as success
  const spec = await record("/score-table", "table.scores", "table", "table.scores td", "h1");
  spec.id = "scores";
  spec.title = "Scores";
  spec.description = "Rows of the synthetic scores table.";
  spec.outputs[0]!.name = "rows";
  expect(Object.keys(spec.outputs[0]!.columns ?? {})).toEqual(["Player", "Score", "Score (2)", "Rank"]);
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const tested = await saveAndTest(built.definition!, {});
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ rows: SCORES.map((r) => ({ player: r.player, score: r.first, score_2: r.second, rank: r.rank })) });
});

test("two heading rows, a cell over two rows and a totals row: rows are read as the page shows them", async () => {
  const spec = await record("/grouped-table", "table.towns", "table", "table.towns td", "h1");
  spec.id = "towns";
  spec.title = "Towns";
  spec.description = "Rows of the synthetic towns table.";
  spec.outputs[0]!.name = "towns";
  expect(Object.keys(spec.outputs[0]!.columns ?? {})).toEqual(["Region", "Town", "Population 2020", "Population 2021", "Area"]);
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const tested = await saveAndTest(built.definition!, {});
  expect(tested.status, tested.message).toBe("success");
  // the region spans two rows, so both rows have it; the totals row in <tfoot> is not a town
  expect(tested.output).toEqual({ towns: GROUPED.map((r) => ({ region: r.region, town: r.town, population_2020: r.p2020, population_2021: r.p2021, area: r.area })) });
});

test("hidden text in a table cell (a sort key) is not read: cells give what the page shows", async () => {
  // 2026-11-25: cells were read with textContent, which includes display:none text, so a hidden sort key came first:
  // "2024011515 Jan 2024", and a column marked as a number read the hidden key instead of the amount shown
  const spec = await record("/sortable-table", "table.payments", "table", "table.payments td", "h1");
  spec.id = "payments";
  spec.title = "Payments";
  spec.description = "Rows of the synthetic payments table.";
  spec.outputs[0]!.name = "payments";
  spec.outputs[0]!.columns!.Amount!.as = "number";
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const tested = await saveAndTest(built.definition!, {});
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ payments: PAYMENTS.map((r) => ({ date: r.date, amount: Number(r.amount.replace(/[£,]/g, "")) })) });
});

test("a click that replaces a list in place: the list read is the new one, never the one shown before the click", async () => {
  // 2026-11-25: after a click that stays on the page, reading started at once; the old list was still there, so it
  // was returned (with the success check already met): every category gave the full list, as a success
  const spec = await record("/filter-list", "li.item", "list", "li.item", "h1", async (page) => {
    await page.getByRole("button", { name: "Fruit" }).click();
    await expect(page.locator("li.item")).toHaveCount(2);
  });
  expect(spec.outputs[0]!.fresh, "the list was redrawn by the click while recording").toBe(true);
  spec.id = "market";
  spec.title = "Market items";
  spec.description = "Items of one category on the synthetic market page.";
  spec.outputs[0]!.name = "items";
  const i = spec.steps.findIndex((x) => x.kind === "click" && x.label === "Fruit");
  expect(i, JSON.stringify(spec.steps.map((x) => `${x.kind}:${x.label}`))).toBeGreaterThanOrEqual(0);
  spec.params.push({ name: "kind", description: "Fruit, Veg, All or Stuck", type: "string", example: "Fruit", maxLength: 10 });
  spec.steps[i]!.asParam = "kind";
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const names = (k: string) => MARKET.filter((x) => x.kind === k).map((x) => x.name);
  const tested = await saveAndTest(built.definition!, { kind: "Fruit" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ items: names("Fruit") });
  await enable(built.definition!);
  const client = await s.mcp();
  const veg = await s.run(client, "market", { kind: "Veg" });
  expect(veg.status, veg.message).toBe("success");
  expect(veg.output).toEqual({ items: names("Veg") });
  // the same items as before the click, but drawn again by the site: that is the new result
  const all = await s.run(client, "market", { kind: "All" });
  expect(all.status, all.message).toBe("success");
  expect(all.output).toEqual({ items: MARKET.map((x) => x.name) });
  // the site never answers: the old list must not be returned
  const started = Date.now();
  const stuck = await s.run(client, "market", { kind: "Stuck" });
  expect(stuck.status, JSON.stringify(stuck.output)).toBe("precondition_failed");
  expect(stuck.output ?? {}).toEqual({});
  expect(stuck.actionMayHaveOccurred).toBe(false);
  expect(Date.now() - started).toBeGreaterThan(FILTER_DELAY_MS);
  await client.close();
});

test("a click that changes nothing the tool reads (closing a cookie banner): the value is read at once", async () => {
  // the new-content rule applies only to what the recorder saw change after the action; a price the click did not
  // touch never changes, so waiting for it to change would stop every run
  const spec = await record("/banner-price", ".product .price", "text", ".product .price", "h1", async (page) => {
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.locator("#cookie-banner")).toHaveCount(0);
  });
  expect(spec.outputs[0]!.fresh ?? false).toBe(false);
  expect(spec.steps.some((x) => x.kind === "click" && x.label === "Close")).toBe(true);
  spec.id = "lamp_price";
  spec.title = "Lamp price";
  spec.description = "Price on the synthetic lamp page, after closing its cookie banner.";
  spec.outputs[0]!.name = "price";
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const started = Date.now();
  const tested = await saveAndTest(built.definition!, {});
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ price: "£4.20" });
  expect(Date.now() - started).toBeLessThan(built.definition!.limits.stepTimeoutMs);
});

test("a dropdown that submits its form: replay waits for the page it loads before the next dropdown", async () => {
  // 2026-11-27, quotes.toscrape.com/search.aspx: choosing the author posts the form and the page comes back with that
  // author's tags. Replay went on to the tag dropdown in the old page at once and stopped: "the requested choice is
  // not in that dropdown"
  const banner = async (page: Page) => {
    for (let i = 0; i < 40 && !(await page.locator("[data-anymcp-banner]").count()); i++) await sleep(100); // recording resumed
  };
  const spec = await record("/autopost", "select[name=region]", "list", "li.resident", "h1", async (page) => {
    await page.locator("select[name=region]").focus();
    await Promise.all([page.waitForLoadState("load"), page.waitForURL(/autopost/), page.keyboard.press("n")]); // North: the form is posted
    await page.locator("select[name=city] option", { hasText: "Birch" }).waitFor({ state: "attached" });
    await banner(page);
    await page.locator("select[name=city]").focus();
    await page.keyboard.press("b"); // Birch
    await page.keyboard.press("Tab");
    await page.getByRole("button", { name: "Search" }).click();
    await page.locator("li.resident").first().waitFor();
    await banner(page);
  });
  expect(spec.steps.map((x) => `${x.kind}:${x.label}`)).toEqual(["input:Region", "input:City", "click:Search"]);
  // the cities depend on the region, so the review's "Accept any text instead" is used on the city (recorded with
  // North's cities only); the region keeps its fixed choices
  const cityParam = spec.params.find((p) => p.name === "city");
  expect(cityParam?.options).toEqual(["--", "Alder", "Birch"]);
  delete cityParam!.options;
  spec.id = "directory";
  spec.title = "Residents of a city";
  spec.description = "Residents of one city in the synthetic directory, chosen with two dropdowns.";
  spec.outputs[0]!.name = "residents";
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const tested = await saveAndTest(built.definition!, { region: "North", city: "Birch" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ residents: DIRECTORY.North!.Birch });
  await enable(built.definition!);
  const client = await s.mcp();
  const alder = await s.run(client, "directory", { region: "North", city: "Alder" });
  expect(alder.status, alder.message).toBe("success");
  expect(alder.output).toEqual({ residents: DIRECTORY.North!.Alder });
  const cedar = await s.run(client, "directory", { region: "South", city: "Cedar" });
  expect(cedar.status, cedar.message).toBe("success");
  expect(cedar.output).toEqual({ residents: DIRECTORY.South!.Cedar });
  // a city the chosen region does not offer: the dropdown has no such choice, so the run stops without guessing
  const wrong = await s.run(client, "directory", { region: "North", city: "Cedar" });
  expect(wrong.status).toBe("precondition_failed");
  expect(wrong.message).toMatch(/not in that dropdown/);
  expect(wrong.actionMayHaveOccurred).toBe(false);
  // the region keeps its recorded choices: anything else is refused before the browser is touched
  const badRegion = await client.callTool({ name: "directory", arguments: { region: "West", city: "Alder" } }).catch((e: unknown) => ({ isError: true, e }));
  expect((badRegion as { isError?: boolean }).isError).toBe(true);
  await client.close();
});

test("recording resumes on a new page as soon as it can be used, not when its last image has loaded", async () => {
  // 2026-11-27: recording resumed only when the tab reported "complete" (every image loaded). On a heavy page what a
  // person did before that was not recorded, without any message
  const page: Page = await s.context.newPage();
  try {
    await page.goto(`${s.fixture.origin}/orders`);
    const r = await s.call<TabCandidate[]>({ type: "tabs.candidates" });
    const tab = (r.ok ? (r.data ?? []) : []).find((t) => t.url === page.url());
    expect((await s.call({ type: "record.start", tabId: tab!.tabId })).ok).toBe(true);
    await page.locator("[data-anymcp-banner]").waitFor({ state: "attached" });
    const started = Date.now();
    await page.goto(`${s.fixture.origin}/heavy-page`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-anymcp-banner]").waitFor({ state: "attached", timeout: SLOW_IMAGE_MS });
    expect(Date.now() - started, "recording resumed before the slow image arrived").toBeLessThan(SLOW_IMAGE_MS - 500);
    await page.getByLabel("Note").fill("");
    await page.getByLabel("Note").pressSequentially("hello");
    await page.keyboard.press("Tab");
    await waitForState(s, (x) => (x.recording?.steps ?? []).some((st) => st.kind === "input" && st.example === "hello"));
  } finally {
    await s.call({ type: "record.discard" });
    await page.close();
  }
});

test("layout table without classes: the list holds only the quotes, and a page without quotes stops", async () => {
  const spec = await record("/layout-quotes/light", 'td[style="padding-top: 2em;"]', "list", 'td[style="padding-top: 2em;"]', "h1");
  spec.id = "layout_quotes";
  spec.title = "Quotes with a tag";
  spec.description = "Quotes with one tag on the synthetic layout-table page.";
  spec.outputs[0]!.name = "quotes";
  spec.params.push(pathPart("tag", "light"));
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  expect(built.warnings.join(" ")).not.toMatch(/look different/); // narrowed: every item is a quote
  const def = built.definition!;
  const tested = await saveAndTest(def, { tag: "light" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ quotes: layoutQuotesFor("light") });
  await enable(def);

  const client = await s.mcp();
  const sea = await s.run(client, def.id, { tag: "sea" });
  expect(sea.status, sea.message).toBe("success");
  expect(sea.output).toEqual({ quotes: layoutQuotesFor("sea") });
  // no quotes for this tag: the page still has a table, a side cell and an empty quote cell, none of them a quote
  const none = await s.run(client, def.id, { tag: "nothing" });
  expect(none.status, JSON.stringify(none.output)).not.toBe("success");
  expect(none.actionMayHaveOccurred).toBe(false);
  await client.close();
});

test("layout table with nothing to tell cells apart: the review warns that items look different", async () => {
  // no attribute narrows this pattern, so the person must be told before saving, not left to notice the count
  const spec = await record("/plain-quotes/light", "td", "list", 'td:has-text("Author:")', "h1");
  expect(spec.outputs[0]!.unlike).toBeGreaterThan(0);
  spec.id = "plain_quotes";
  spec.title = "Plain quotes";
  spec.description = "Quotes on the synthetic page whose cells have no attributes.";
  spec.outputs[0]!.name = "quotes";
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  expect(built.warnings.join(" ")).toMatch(/“quotes”: \d+ of the items it matched look different from the one you clicked/);
});

test("a list drawn 1.5 s after load: reading waits for it instead of stopping at once", async () => {
  const spec = await record("/slow-list/1", "li.slow-item", "list", "li.slow-item", "h1");
  spec.id = "slow_list";
  spec.title = "Slow list";
  spec.description = "Items on a synthetic page that draws its list after a delay.";
  spec.outputs[0]!.name = "items";
  spec.params.push(pathPart("page", "1"));
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const def = built.definition!;
  const tested = await saveAndTest(def, { page: "1" });
  expect(tested.status, tested.message).toBe("success");
  expect(tested.output).toEqual({ items: slowListItems("1") });
  await enable(def);
  const client = await s.mcp();
  const env = await s.run(client, def.id, { page: "2" });
  expect(env.status, env.message).toBe("success");
  expect(env.output).toEqual({ items: slowListItems("2") });
  await client.close();
});

test("a list drawn 6.5 s after load: stops honestly at the default step timeout; the editor's per-step timeout fixes it", async () => {
  test.setTimeout(120_000);
  const spec = await record("/slower-list/1", "li.slow-item", "list", "li.slow-item", "h1");
  spec.id = "slower_list";
  spec.title = "Slower list";
  spec.description = "Items on a synthetic page that draws its list after a long delay.";
  spec.outputs[0]!.name = "items";
  spec.params.push(pathPart("page", "1"));
  const built = buildDraft(spec, 1);
  expect(built.errors).toEqual([]);
  const v1 = built.definition!;
  expect(v1.limits.stepTimeoutMs).toBeLessThan(SLOWER_LIST_DELAY_MS);
  const first = await saveAndTest(v1, { page: "1" });
  expect(first.status).toBe("precondition_failed");
  expect(first.output ?? {}).toEqual({});
  expect(first.actionMayHaveOccurred).toBe(false);

  // what the tool editor's "Per-step timeout (ms)" does: a new version with the larger timeout, tested before use
  const v2: ToolDefinition = { ...v1, version: 2, limits: { ...v1.limits, stepTimeoutMs: 10_000 } };
  const second = await saveAndTest(v2, { page: "1" }, "edited");
  expect(second.status, second.message).toBe("success");
  expect(second.output).toEqual({ items: slowListItems("1") });
});
