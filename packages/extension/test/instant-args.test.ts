// The extension checks every Instant call's arguments against that tool's fixed input schema itself, before it touches
// the tab, as it does for recorded tools (orchestrator.ts). The bridge checks them too (packages/bridge/src/runs.ts);
// this is the second check, so a malformed request from a paired program never reaches the page.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { INSTANT_DEFINITION_HASH, INSTANT_TOOL_VERSION } from "anymcp-protocol";

const calls: string[] = [];
const area = (m: Map<string, unknown>) => ({
  get: async (k?: string | string[] | Record<string, unknown> | null) => {
    if (k == null) return Object.fromEntries(m);
    const keys = Array.isArray(k) ? k : typeof k === "string" ? [k] : Object.keys(k);
    return Object.fromEntries(keys.filter((x) => m.has(x)).map((x) => [x, m.get(x)]));
  },
  set: async (o: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(o)) m.set(k, v);
  },
  remove: async (k: string | string[]) => {
    for (const x of Array.isArray(k) ? k : [k]) m.delete(x);
  },
});
const session = new Map<string, unknown>();
const local = new Map<string, unknown>();
// any Chrome API other than storage and tabs.get is recorded and fails: none of it may be reached
const recorder = (ns: string): unknown =>
  new Proxy(() => undefined, {
    get: (_t, p) => recorder(`${ns}.${String(p)}`),
    apply: () => {
      calls.push(ns);
      return Promise.reject(new Error(`${ns} is not available in this test`));
    },
  });
const chromeStub = new Proxy(
  {
    storage: { session: area(session), local: area(local) },
    tabs: new Proxy(
      { get: async (id: number) => (calls.push("tabs.get"), { id, url: "https://shop.example/cart", title: "Shop" }) },
      { get: (t, p) => (p in t ? t[p as "get"] : recorder(`tabs.${String(p)}`)) },
    ),
  } as Record<string, unknown>,
  { get: (t, p) => (p in t ? t[p as string] : recorder(String(p))) },
);

let InstantManager: typeof import("../src/background/instant").InstantManager;
beforeAll(async () => {
  (globalThis as { chrome?: unknown }).chrome = chromeStub;
  ({ InstantManager } = await import("../src/background/instant"));
});
beforeEach(() => {
  calls.length = 0;
  session.clear();
  local.clear();
  session.set("instantSessions", [{ tabId: 7, origin: "https://shop.example", title: "Shop", startedAt: "2026-11-30T00:00:00.000Z", lastAction: null }]);
});

const manager = () =>
  new InstantManager({
    approvals: {} as never,
    sendEvent: () => undefined,
    onChange: () => undefined,
    setBadge: () => undefined,
    otherRunActive: () => false,
  });
const request = (toolId: string, args: Record<string, unknown>) => ({ executionId: "run_0000000000000001", toolId, version: INSTANT_TOOL_VERSION, definitionHash: INSTANT_DEFINITION_HASH, args });

describe("Instant arguments are checked in the extension before the tab is touched", () => {
  it.each([
    ["site_click", "a number where the schema says text", { ref: 5 }],
    ["site_click", "the required ref missing", {}],
    ["site_press_key", "a key outside the allowed list", { key: "Delete" }],
    ["site_go_to", "an address longer than 2000 characters", { url: "/" + "a".repeat(2100) }],
  ])("%s with %s is refused as invalid input", async (tool, _why, args) => {
    const env = await manager().handle(request(tool, args));
    expect(env.status).toBe("invalid_input");
    expect(env.reasonCode).toBe("schema_violation");
    expect(env.actionMayHaveOccurred).toBe(false);
    expect(calls.filter((c) => c !== "tabs.get")).toEqual([]);
  });

  it("well-formed arguments get past the check (and then need the tab)", async () => {
    const env = await manager().handle(request("site_click", { ref: "e3" }));
    expect(env.status).not.toBe("invalid_input");
    expect(calls.some((c) => c !== "tabs.get")).toBe(true); // it went on to the tab, which this test does not provide
  });
});
