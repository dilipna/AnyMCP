// Builds the AnyMCP Extension.  node packages/extension/scripts/build.mjs [--target=prod|e2e] [--watch]
//
//   prod : the build that is zipped for the Chrome Web Store. No fixed host permissions (sites are granted
//          one at a time at runtime), no test hooks, minified, no source maps.
//   e2e  : for automated browser tests ONLY. Adds loopback host permissions (Chrome cannot show its
//          permission prompt to a test) and compiles in the test hook. Never zipped or published.
//
// Deterministic: same sources -> same bytes (no timestamps, sorted inputs).

import { build, context } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1] ?? d;
const target = arg("target", "prod");
if (!["prod", "e2e"].includes(target)) throw new Error(`unknown target ${target}`);
const watch = process.argv.includes("--watch");
const out = resolve(root, "dist", target);

const versionSrc = readFileSync(resolve(root, "../protocol/src/version.ts"), "utf8");
const version = /ANYMCP_VERSION = "([^"]+)"/.exec(versionSrc)?.[1];
if (!version) throw new Error("could not read ANYMCP_VERSION");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "icons"), { recursive: true });

// ---------------------------------------------------------------- icons (committed PNGs, rendered from store/icon.svg)
for (const s of [16, 32, 48, 128]) copyFileSync(resolve(root, "icons", `icon-${s}.png`), join(out, "icons", `icon-${s}.png`));

// ---------------------------------------------------------------- manifest
const manifest = {
  manifest_version: 3,
  name: target === "e2e" ? "AnyMCP Extension (test build)" : "AnyMCP Extension",
  short_name: "AnyMCP",
  version,
  description: "An instant MCP for any website, right there in your Chrome. Your AI app reads and uses the page. Needs the local AnyMCP bridge.",
  minimum_chrome_version: "116",
  icons: { 16: "icons/icon-16.png", 32: "icons/icon-32.png", 48: "icons/icon-48.png", 128: "icons/icon-128.png" },
  action: { default_title: "AnyMCP", default_icon: { 16: "icons/icon-16.png", 32: "icons/icon-32.png" } },
  side_panel: { default_path: "sidepanel.html" },
  background: { service_worker: "background.js", type: "module" },
  // activeTab: clicking the toolbar icon or the page menu item lets AnyMCP use THAT tab while it stays on its site (Instant).
  // contextMenus: the "AnyMCP: give my AI app this page" item. Neither shows a permission warning at install.
  permissions: ["storage", "sidePanel", "scripting", "alarms", "activeTab", "contextMenus"],
  // Sites are granted ONE AT A TIME at runtime (chrome.permissions.request from a user click).
  optional_host_permissions: ["http://*/*", "https://*/*"],
  // e2e only: loopback, plus (optionally) specific hosts for an authorised external read-only check, e.g.
  // ANYMCP_E2E_HOSTS="https://books.toscrape.com/*". Never present in the prod build.
  host_permissions: target === "e2e" ? ["http://127.0.0.1/*", "http://localhost/*", ...(process.env.ANYMCP_E2E_HOSTS ? process.env.ANYMCP_E2E_HOSTS.split(",").map((h) => h.trim()).filter(Boolean) : [])] : [],
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
};
if (manifest.description.length > 132) throw new Error("manifest description exceeds the 132-character Web Store limit");
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
copyFileSync(resolve(root, "src/sidepanel/sidepanel.html"), join(out, "sidepanel.html"));

// ---------------------------------------------------------------- bundles
const common = {
  bundle: true,
  platform: "browser",
  target: "chrome116",
  minify: target === "prod",
  sourcemap: target === "e2e" ? "inline" : false,
  legalComments: "none",
  logLevel: "info",
  define: { __ANYMCP_TEST__: String(target === "e2e"), "process.env.NODE_ENV": '"production"' },
};
const jobs = [
  { ...common, entryPoints: { background: resolve(root, "src/background/index.ts") }, format: "esm", outdir: out },
  { ...common, entryPoints: { content: resolve(root, "src/content/index.ts") }, format: "iife", outdir: out },
  { ...common, entryPoints: { sidepanel: resolve(root, "src/sidepanel/main.tsx") }, format: "esm", outdir: out, jsx: "automatic", loader: { ".css": "css" } },
];

if (watch) {
  for (const j of jobs) await (await context(j)).watch();
  console.log(`watching → ${out}`);
} else {
  await Promise.all(jobs.map((j) => build(j)));
  console.log(`built AnyMCP Extension ${version} (${target}) → ${out}`);
}
