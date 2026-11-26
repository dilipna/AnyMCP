import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// 2026-11-26: two assertions had a backspace character where a regex word boundary `\b` was meant (written by an
// editing script in November), so `not.toMatch(/\bs\d+\b/)` could never fail. No source, test, doc or store file may
// hold a control character other than tab, line feed and carriage return.
const root = resolve(import.meta.dirname, "../../..");
const DIRS = ["packages", "e2e", "scripts", "docs", "store"];
const SKIP = new Set(["node_modules", "dist", "test-results", "release", "results", ".anymcp-test", "screenshots"]);
const TEXT = /\.(ts|tsx|mjs|js|json|md|txt|yml|yaml|css|html)$/;

function walk(p: string, out: string[]) {
  for (const name of readdirSync(p)) {
    if (SKIP.has(name)) continue;
    const f = join(p, name);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (TEXT.test(name)) out.push(f);
  }
}

describe("source hygiene", () => {
  it("no file holds a stray control character (a lost escape such as \\b becomes one)", () => {
    const files: string[] = [];
    for (const d of DIRS) walk(join(root, d), files);
    expect(files.length).toBeGreaterThan(50);
    const bad = files
      .map((f) => ({ f: relative(root, f).replaceAll("\\", "/"), n: (readFileSync(f, "utf8").match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g) ?? []).length }))
      .filter((x) => x.n > 0);
    expect(bad).toEqual([]);
  });
});
