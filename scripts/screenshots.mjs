// Capture key screens of the combined app for visual review.
// Usage: node scripts/screenshots.mjs [label] [baseURL]   (dev server must be running)
// Output: .preview/<label>/*.png (git-ignored). Uses system Chrome (PW_CHANNEL to override).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const label = process.argv[2] ?? "latest";
const base = process.argv[3] ?? process.env.E2E_BASE_URL ?? "http://localhost:8080";
const out = `.preview/${label}`;
mkdirSync(out, { recursive: true });

const pages = [
  ["hub", "/"],
  ["hub-zh", "/?lang=zh-CN"],
  ["guide", "/guide"],
  ["guide-dining", "/guide?cat=dining"],
  ["map", "/map"],
  ["map-geo", "/map?view=map"],
  ["navigate", "/navigate"],
  ["place-cafe", "/place/marshgate-cafe"],
  ["route", "/route/stratford-marshgate"],
  ["community", "/community"],
  ["thread", "/community/bridge-tip"],
  ["credits", "/credits"],
  ["play", "/play/?lang=en-GB"],
];

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
for (const [vp, size] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 800 }]]) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: vp === "phone", deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} console: ${m.text()}`));
  for (const [name, path] of pages) {
    if (vp === "desktop" && !["hub", "map", "play", "community"].includes(name)) continue;
    await page.goto(base + path, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(name.startsWith("map") || name === "navigate" || name === "play" ? 2500 : 600);
    await page.screenshot({ path: `${out}/${vp}-${name}.png`, fullPage: vp === "phone" && name !== "play" });
  }
  if (errors.length) console.log(`[${vp}] errors:\n  ` + errors.join("\n  "));
  await ctx.close();
}
await browser.close();
console.log(`Saved to ${out}`);
