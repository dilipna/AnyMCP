// Builds Chrome Web Store images from the REAL extension's screenshots.
//   npm run screenshots && npx tsx scripts/store-assets.ts
// Output: store/screenshots/01-*.png … (1280×800) and promo-small-440x280.png.
// Each image says what it is: a render of the extension's side-panel page with SYNTHETIC data. Playwright cannot
// capture Chrome's docked side panel, so these are not window captures and are labelled as renders.

import { chromium } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const raw = (n: string) => resolve(root, "store/screenshots/raw/light", n);
const b64 = (p: string) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
// The store icon without its 16 px margin, so it fills the space the images give it.
const svg = readFileSync(resolve(root, "store/icon.svg"), "utf8").replace('viewBox="0 0 128 128"', 'viewBox="16 16 96 96"');
const icon = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const slides = [
  { file: "01-instant-mcp-any-website.png", src: "13-instant-on.png", h: "An instant MCP for any website", p: "Open a site, click AnyMCP, Turn on Instant MCP. Your AI app can read the page and click, type and move around it, in this tab, with nothing to set up." },
  { file: "02-asks-before-changes.png", src: "14-instant-approval.png", h: "It asks before buying, sending, deleting or saving", p: "Actions that look like they change data wait for your approval, every time, bound to that exact button. Password and payment fields are never touched." },
  { file: "03-honest-results.png", src: "07-run-timeline-unknown-outcome.png", h: "Honest results — even “unknown”", p: "A click is never proof. When AnyMCP can’t tell whether an action happened, it says so, tells you what to check, and never repeats it for you." },
  { file: "04-teach-once.png", src: "10-recording.png", h: "Or teach a task once", p: "For a task you repeat: do it once, pick what to return, review what the tool may read and change, and get a named tool that runs the same way every time." },
  { file: "05-stay-in-control.png", src: "16-instant-levels.png", h: "You choose what it may do, site by site", p: "Read only, ask before risky actions, or ask before every action. Stop on the page, turn Instant off per tab, or revoke everything with one button." },
];

const frame = (s: (typeof slides)[number]) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;width:1280px;height:800px;font-family:system-ui,"Segoe UI",sans-serif;color:#fff;
background:radial-gradient(900px 600px at 0% 0%,#6a3ae6 0%,transparent 60%),linear-gradient(135deg,#4b2bbf 0%,#2a1a6e 45%,#0e0b1c 100%);display:flex;align-items:center;gap:56px;padding:0 72px;overflow:hidden}
.t{flex:1} h1{font-size:46px;line-height:1.1;margin:0 0 18px;font-weight:800;letter-spacing:-.5px}
p{font-size:22px;line-height:1.45;margin:0;color:#e4ddff;max-width:560px}
h1::after{content:"";display:block;width:88px;height:5px;border-radius:3px;background:#f5b301;margin-top:20px}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:34px;font-weight:700;font-size:22px}.brand img{width:44px;height:44px}
.panel{width:452px;height:700px;border-radius:14px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.45);overflow:hidden;border:6px solid #fff;position:relative}
.panel img{width:440px;display:block}
.fade{position:absolute;left:0;right:0;bottom:0;height:70px;background:linear-gradient(transparent,#f4f2fb)}
.note{position:absolute;left:72px;bottom:22px;font-size:13px;color:#c9bff0;max-width:600px}
</style>
<div class="t"><div class="brand"><img src="${icon}">AnyMCP Extension</div><h1>${s.h}</h1><p>${s.p}</p></div>
<div class="panel"><img src="${b64(raw(s.src))}"><div class="fade"></div></div>
<div class="note">Render of the extension’s side-panel page with synthetic data (Acme Support Portal fixture). Not affiliated with Google or Anthropic.</div>`;

const promo = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;width:440px;height:280px;font-family:system-ui,"Segoe UI",sans-serif;color:#fff;background:radial-gradient(360px 240px at 0% 0%,#6a3ae6 0%,transparent 65%),linear-gradient(135deg,#4b2bbf 0%,#2a1a6e 50%,#0e0b1c 100%);display:flex;flex-direction:column;justify-content:center;padding:0 34px;gap:12px}
img{width:64px;height:64px} h1{margin:0;font-size:34px;font-weight:800} h1::after{content:"";display:block;width:56px;height:4px;border-radius:2px;background:#f5b301;margin-top:10px} p{margin:0;font-size:17px;line-height:1.35;color:#e4ddff}</style>
<img src="${icon}"><h1>AnyMCP Extension</h1><p>An instant MCP for any website, right there in your Chrome.</p>`;

for (const s of slides) if (!existsSync(raw(s.src))) throw new Error(`missing ${raw(s.src)} — run: npm run screenshots`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

// Refuse to write an image whose text or logo is cut off at an edge (the first promo tile was: its padding pushed
// the tagline past 440 px). The panel screenshot is excluded: it is cropped on purpose and fades out.
async function assertFits(name: string) {
  const outside = await page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("h1, p, .brand, .note, body > img")) {
      const r = el.getBoundingClientRect();
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || el.scrollWidth > el.clientWidth + 1)
        found.push(`<${el.tagName.toLowerCase()}${el.className ? ` class="${el.className}"` : ""}> at x ${Math.round(r.left)}–${Math.round(r.right)}, y ${Math.round(r.top)}–${Math.round(r.bottom)}`);
    }
    return found.length ? `${found.join("; ")} (image is ${innerWidth}×${innerHeight})` : "";
  });
  if (outside) throw new Error(`${name}: content does not fit: ${outside}`);
}

for (const s of slides) {
  await page.setContent(frame(s));
  await assertFits(s.file);
  await page.screenshot({ path: resolve(root, "store/screenshots", s.file) });
  console.log("wrote", s.file);
}
await page.setViewportSize({ width: 440, height: 280 });
await page.setContent(promo);
await assertFits("promo-small-440x280.png");
await page.screenshot({ path: resolve(root, "store/screenshots/promo-small-440x280.png") });
console.log("wrote promo-small-440x280.png");
await browser.close();

writeFileSync(
  resolve(root, "store/screenshots/README.md"),
  `# Store images\n\nGenerated by \`scripts/store-assets.ts\` from screenshots of the REAL extension (\`scripts/screenshots.ts\`), using synthetic data.\n\n* 1280×800 images: panel renders with a caption. They are **renders of the extension's side-panel page**, labelled as such in each image — Playwright cannot capture Chrome's docked side panel.\n* \`promo-small-440x280.png\`: small promo tile.\n* Regenerate after any UI change: \`npm run screenshots && npx tsx scripts/store-assets.ts\`.\n* Before submitting, the owner should replace or supplement these with real window screenshots taken manually in Chrome.\n`,
);
