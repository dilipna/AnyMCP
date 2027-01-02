import { describe, expect, it } from "vitest";
import { closedToExtensions, matchSite, modeOf, type InstantSession } from "../src/background/instant";
import { INSTANT_MODES } from "../src/shared/types";
import { levelFor, withLevel, type LevelTable } from "../src/background/storage";
import { INSTANT_TOOLS, isInstantToolName, isReservedToolId } from "anymcp-protocol";

const session = (origin: string, tabId = 1): InstantSession => ({ tabId, origin, title: origin, startedAt: "2026-11-28T00:00:00.000Z", lastAction: null });

describe("matching the AI app's `site` argument to a tab the person turned on", () => {
  const list = [session("https://books.toscrape.com", 1), session("http://127.0.0.1:4173", 2), session("https://www.scrapethissite.com", 3)];
  it.each([
    ["https://books.toscrape.com", 1],
    ["books.toscrape.com", 1],
    ["BOOKS.toscrape.com/", 1],
    ["https://books.toscrape.com/catalogue/page-2.html", 1],
    ["127.0.0.1:4173", 2],
    ["http://127.0.0.1:4173/orders", 2],
    ["scrapethissite.com", 3], // without www
    ["www.scrapethissite.com", 3],
    ["127.0.0.1", 2], // the host name alone: only one tab on it
  ])("%s → tab %i", (site, tab) => {
    expect(matchSite(list, site)?.tabId).toBe(tab);
  });
  it.each(["https://evil.example", "toscrape.com", "http://books.toscrape.com", ""])("%s matches nothing", (site) => {
    expect(matchSite(list, site)).toBeUndefined();
  });
});

it("a host name shared by two tabs (different ports) is never guessed", () => {
  const two = [session("http://127.0.0.1:4173", 1), session("http://127.0.0.1:5000", 2)];
  expect(matchSite(two, "127.0.0.1")).toBeUndefined();
  expect(matchSite(two, "127.0.0.1:5000")?.tabId).toBe(2);
});

describe("pages no extension may use are refused up front", () => {
  it.each(["chrome://extensions/", "chrome-extension://abc/x.html", "file:///C:/x.pdf", "https://chromewebstore.google.com/detail/x", "https://chrome.google.com/webstore/detail/x"])("%s", (u) => {
    expect(closedToExtensions(new URL(u))).toBeTruthy();
  });
  it.each(["https://books.toscrape.com/", "http://127.0.0.1:4173/orders", "https://chrome.google.com/search"])("%s is fine", (u) => {
    expect(closedToExtensions(new URL(u))).toBeNull();
  });
});

describe("Instant tool names", () => {
  it("are reserved: recorded tools cannot take them", () => {
    for (const t of INSTANT_TOOLS) {
      expect(isInstantToolName(t.name)).toBe(true);
      expect(isReservedToolId(t.name)).toBe(true);
    }
    expect(isReservedToolId("anymcp_status")).toBe(true);
    expect(isReservedToolId("books_in_category")).toBe(false);
    expect(isInstantToolName("find_order")).toBe(false);
  });
  it("every description tells the AI app what to do, and page tools warn that page text is untrusted", () => {
    for (const t of INSTANT_TOOLS) {
      expect(t.description.length).toBeGreaterThan(60);
      if (t.name !== "site_list") expect(t.description).toContain("untrusted");
    }
  });
});

describe("what the AI app may do on a site (the person's choice in the panel)", () => {
  it("a session saved by 0.2.x, with no choice stored, keeps the 0.2 behaviour: ask before risky actions", () => {
    expect(modeOf(session("https://books.toscrape.com"))).toBe("ask_risky");
  });
  it("a stored choice is kept as it is", () => {
    for (const mode of INSTANT_MODES) expect(modeOf({ ...session("https://books.toscrape.com"), mode })).toBe(mode);
  });
  it("offers exactly three choices, the default among them", () => {
    expect([...INSTANT_MODES]).toEqual(["read", "ask_risky", "ask_all"]);
  });
});

describe("the level is remembered per site (local storage)", () => {
  const A = "https://books.toscrape.com";
  const B = "https://quotes.toscrape.com";
  const at = "2027-01-02T00:00:00.000Z";
  it("a site with nothing remembered starts at the default", () => {
    expect(levelFor({}, A)).toBe("ask_risky");
  });
  it("Read only and Ask before every action are remembered for that site only", () => {
    const t = withLevel(withLevel({}, A, "read", at), B, "ask_all", at);
    expect(levelFor(t, A)).toBe("read");
    expect(levelFor(t, B)).toBe("ask_all");
    expect(levelFor(t, "https://toscrape.com")).toBe("ask_risky"); // another origin, even a parent domain, is not matched
  });
  it("choosing the default again removes the entry instead of storing it", () => {
    const t = withLevel(withLevel({}, A, "read", at), A, "ask_risky", at);
    expect(t).toEqual({});
  });
  it("does not change the table it was given", () => {
    const t: LevelTable = {};
    withLevel(t, A, "read", at);
    expect(t).toEqual({});
  });
  it("a damaged or unknown stored value is ignored: the site starts at the default", () => {
    expect(levelFor({ [A]: { mode: "bogus" as never, setAt: at } }, A)).toBe("ask_risky");
    expect(levelFor({ [A]: null as never }, A)).toBe("ask_risky");
  });
});
