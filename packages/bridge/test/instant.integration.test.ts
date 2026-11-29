// Instant tools in the bridge: always listed, routed like recorded tools, refused clearly by an older extension, never
// deduplicated, and never reported as "nothing happened" once the browser may have acted.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INSTANT_DEFINITION_HASH, INSTANT_FEATURE, INSTANT_TOOL_NAMES, INSTANT_TOOLS, makeEnvelope, type ResultEnvelope } from "anymcp-protocol";
import type { BridgeHandle } from "../src/bridge";
import { instantText } from "../src/mcp";
import { EXT_ID, mcpClient, pairedExtension, withBridge } from "./helpers";

let bridge: BridgeHandle;
let cleanup: () => Promise<void>;
beforeEach(async () => {
  ({ bridge, cleanup } = await withBridge({ reconnectGraceMs: 200 }));
});
afterEach(async () => {
  await cleanup();
});

const page = { site: "https://shop.example", url: "https://shop.example/", title: "Shop", did: "Read the page.", content: '# Shop\n[e1 button "Search"]', truncated: false, part: 1, parts: 1 };

describe("Instant tools in the bridge", () => {
  it("are listed even before any browser is paired, with schemas, and say how to start", async () => {
    const client = await mcpClient(bridge);
    const { tools } = await client.listTools();
    for (const n of INSTANT_TOOL_NAMES) {
      const t = tools.find((x) => x.name === n);
      expect(t, n).toBeTruthy();
      expect(t!.outputSchema).toBeTruthy();
    }
    expect(tools.find((t) => t.name === "site_list")!.description).toContain("Turn on Instant MCP");
    const res = await client.callTool({ name: "site_read", arguments: {} });
    expect((res.structuredContent as unknown as ResultEnvelope).reasonCode).toBe("extension_disconnected");
  });

  it("every input and output schema is in AnyMCP's validated subset", async () => {
    const { SchemaSubsetZ } = await import("anymcp-protocol");
    for (const t of INSTANT_TOOLS) {
      expect(SchemaSubsetZ.safeParse(t.input).success, t.name).toBe(true);
      expect(SchemaSubsetZ.safeParse(t.output).success, t.name).toBe(true);
    }
  });

  it("an extension older than 0.2.0 (no instant feature) gets a clear refusal; nothing is dispatched", async () => {
    const ext = await pairedExtension(bridge); // no features
    const client = await mcpClient(bridge);
    const res = await client.callTool({ name: "site_read", arguments: {} });
    const env = res.structuredContent as unknown as ResultEnvelope;
    expect(env.status).toBe("denied");
    expect(env.message).toContain("older than 0.2.0");
    expect(ext.inbox.find((m) => m.type === "run.request")).toBeUndefined();
  });

  it("routes to the extension with the Instant marker, validates arguments first, returns page text readably", async () => {
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const client = await mcpClient(bridge);

    const bad = await client.callTool({ name: "site_click", arguments: { ref: "button 3" } });
    expect(bad.isError).toBe(true); // rejected against the advertised schema before AnyMCP runs anything
    expect(ext.inbox.find((m) => m.type === "run.request")).toBeUndefined();

    const pending = client.callTool({ name: "site_read", arguments: { find: "search" } });
    const req = await ext.waitFor("run.request");
    expect(req.toolId).toBe("site_read");
    expect(req.definitionHash).toBe(INSTANT_DEFINITION_HASH);
    expect(req.args).toEqual({ find: "search" });
    ext.send({
      type: "run.result",
      envelope: makeEnvelope({ executionId: req.executionId, tool: { id: "site_read", version: 1 }, status: "success", reasonCode: "ok", message: "Read the page.", output: page, untrustedContent: true, startedAt: new Date().toISOString() }),
    });
    const res = await pending;
    const text = (res.content as { text: string }[])[0]!.text;
    expect(text).toContain('----- page: Shop | https://shop.example/ | part 1 of 1 -----\n# Shop\n[e1 button "Search"]\n----- end of page -----');
    expect(text).toContain("untrusted text from the website");
    expect((res.structuredContent as unknown as ResultEnvelope).output).toEqual(page);
  });

  it("identical actions are not refused as duplicates (clicking Next twice is two requests)", async () => {
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const client = await mcpClient(bridge);
    for (let i = 0; i < 2; i++) {
      const pending = client.callTool({ name: "site_click", arguments: { ref: "e7" } });
      const req = await ext.waitFor("run.request");
      ext.send({
        type: "run.result",
        envelope: makeEnvelope({ executionId: req.executionId, tool: { id: "site_click", version: 1 }, status: "success", reasonCode: "ok", message: "Clicked.", actionMayHaveOccurred: true, output: page, untrustedContent: true, startedAt: new Date().toISOString() }),
      });
      expect((((await pending).structuredContent as unknown) as ResultEnvelope).status).toBe("success");
    }
  });

  it("stored run records on disk keep neither the page nor what was typed (only tool and outcome)", async () => {
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const client = await mcpClient(bridge);
    const pending = client.callTool({ name: "site_type", arguments: { ref: "e3", text: "my private reply text" } });
    const req = await ext.waitFor("run.request");
    ext.send({
      type: "run.result",
      envelope: makeEnvelope({
        executionId: req.executionId,
        tool: { id: "site_type", version: 1 },
        status: "success",
        reasonCode: "ok",
        message: "Type “my private reply text” into the text box “Note to Dr. Example”.",
        actionMayHaveOccurred: true,
        source: { origin: "https://shop.example", path: "/account/messages/77", capturedAt: new Date().toISOString() },
        output: { ...page, content: "Secret page body" },
        untrustedContent: true,
        startedAt: new Date().toISOString(),
      }),
    });
    const res = await pending;
    // the AI client gets the full result...
    expect((res.structuredContent as unknown as ResultEnvelope).message).toContain("my private reply text");
    // ...the bridge's file on disk does not
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const disk = readFileSync(join(bridge.store.dir, "state.json"), "utf8");
    expect(disk).toContain(req.executionId);
    for (const secret of ["my private reply text", "Dr. Example", "Secret page body", "/account/messages/77"]) expect(disk).not.toContain(secret);
    expect(disk).toContain("Instant tool site_type: success.");
  });

  it("a lost browser after an action was sent is unknown_outcome, never 'nothing changed'", async () => {
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const client = await mcpClient(bridge);
    const pending = client.callTool({ name: "site_click", arguments: { ref: "e7" } });
    await ext.waitFor("run.request");
    ext.close();
    const env = (await pending).structuredContent as unknown as ResultEnvelope;
    expect(env.status).toBe("unknown_outcome");
    expect(env.actionMayHaveOccurred).toBe("unknown");
    expect(env.message).toContain("The browser had received the action");
  });

  it("a lost browser during a read is interrupted and safe to retry", async () => {
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const client = await mcpClient(bridge);
    const pending = client.callTool({ name: "site_read", arguments: {} });
    await ext.waitFor("run.request");
    ext.close();
    const env = (await pending).structuredContent as unknown as ResultEnvelope;
    expect(env.status).toBe("interrupted");
    expect(env.retry.safe).toBe(true);
  });

  it("a recorded tool that predates 0.2.0 with a reserved name cannot shadow an Instant tool", async () => {
    const { makeFindOrderTool } = await import("anymcp-fixture/tools");
    const ext = await pairedExtension(bridge, EXT_ID, [INSTANT_FEATURE]);
    const def = { ...makeFindOrderTool(), id: "site_read" };
    await ext.syncTools([def]);
    const client = await mcpClient(bridge);
    const reads = (await client.listTools()).tools.filter((t) => t.name === "site_read");
    expect(reads).toHaveLength(1);
    expect(reads[0]!.title).toBe("AnyMCP Instant: read the page");
  });

  it("instantText says when an action may have happened", () => {
    const env = makeEnvelope({ executionId: "run_0000000000000000", tool: { id: "site_click", version: 1 }, status: "unknown_outcome", reasonCode: "tab_closed", message: "The tab was closed.", actionMayHaveOccurred: "unknown", startedAt: new Date().toISOString() });
    const t = instantText(env);
    expect(t).toContain("actionMayHaveOccurred: unknown.");
    expect(t).toContain("Do NOT retry automatically");
  });
});
