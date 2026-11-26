import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EXTENSION_DISPLAY_NAME, ANYMCP_VERSION, PRODUCT_NAME, PRODUCT_STATEMENT } from "../src";

const root = resolve(import.meta.dirname, "../../..");
const json = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf8")) as { version?: string; name?: string; private?: boolean };

describe("one version, one name everywhere", () => {
  it("every package.json matches ANYMCP_VERSION and is private (nothing here is published)", () => {
    const files = ["package.json", ...readdirSync(resolve(root, "packages")).map((d) => `packages/${d}/package.json`)];
    for (const f of files) {
      const j = json(f);
      expect(j.version, f).toBe(ANYMCP_VERSION);
      expect(j.private, `${f} must stay private until the naming check is resolved`).toBe(true);
    }
  });

  it("the product names are used consistently", () => {
    expect(PRODUCT_NAME).toBe("AnyMCP");
    expect(EXTENSION_DISPLAY_NAME).toBe("AnyMCP Extension");
    expect(PRODUCT_STATEMENT).toBe("Teach a website task once, review it, and let your AI app run it as an MCP tool.");
    const readme = readFileSync(resolve(root, "README.md"), "utf8");
    expect(readme).toContain(PRODUCT_STATEMENT);
    expect(readme).not.toMatch(/SiteTools/i); // the old working name must not survive anywhere user-facing
    expect(readme).not.toMatch(/\bMyCP Extension\b/); // the pre-release name may only appear as history
  });

  it("the extension manifest description fits the Web Store limit and states the product", () => {
    const build = readFileSync(resolve(root, "packages/extension/scripts/build.mjs"), "utf8");
    const m = /description: "([^"]+)"/.exec(build);
    expect(m).toBeTruthy();
    expect(m![1]!.length).toBeLessThanOrEqual(132);
    expect(m![1]).toContain(PRODUCT_STATEMENT);
    expect(m![1]).toMatch(/bridge/); // the store summary must say the extension needs the local bridge
  });

  it("the store listing and the dashboard copy sheet name this version and the manifest summary", () => {
    // store/dashboard-copy.txt is what the owner pastes into the Chrome Web Store dashboard; a stale version or
    // address there would send reviewers to the wrong bridge
    const build = readFileSync(resolve(root, "packages/extension/scripts/build.mjs"), "utf8");
    const summary = /description: "([^"]+)"/.exec(build)![1]!;
    const address = `https://github.com/dilipna/AnyMCP/releases/download/v${ANYMCP_VERSION}/dilipna-anymcp-bridge-${ANYMCP_VERSION}.tgz`;
    for (const f of ["store/listing.md", "store/dashboard-copy.txt"]) {
      const text = readFileSync(resolve(root, f), "utf8");
      expect(text, f).toContain(summary);
      expect(text, f).toContain(address);
      for (const v of text.match(/(?<![\d.])0\.\d+\.\d+(?![\d.])/g) ?? []) expect(v, `${f} mentions another version`).toBe(ANYMCP_VERSION);
    }
    // every paragraph of the detailed description in the listing is in the copy sheet, word for word
    const listing = readFileSync(resolve(root, "store/listing.md"), "utf8");
    const copy = readFileSync(resolve(root, "store/dashboard-copy.txt"), "utf8").replace(/\s+/g, " ");
    const block = listing.slice(listing.indexOf("## Detailed description"), listing.indexOf("## Single purpose"));
    const quoted = block.split("\n").filter((l) => l.startsWith(">")).map((l) => l.replace(/^>\s?/, "").replace(/\*\*/g, ""));
    // a paragraph ends at a blank quoted line; list items are paragraphs of their own
    const paras: string[] = [];
    for (const l of quoted) {
      if (!l.trim()) paras.push("");
      else if (/^(\*|\d+\.)\s/.test(l) || paras.length === 0) paras.push(l);
      else paras[paras.length - 1] += ` ${l}`;
    }
    for (const para of paras.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)) expect(copy, para.slice(0, 50)).toContain(para);
  });
});
