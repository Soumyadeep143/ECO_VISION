// Zooms the real map SVG to a region so the disputed-area overlay can be
// inspected at a size the page never shows. Only the viewBox and element size
// change; CSS, fills and the overlay are the ones the product ships.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "http://127.0.0.1:4173";
const [, , , box = "640 130 120 80", out = "docs/qa/map-zoom-kashmir.png"] = process.argv;
const theme = process.env.MAP_THEME ?? "light";
fs.mkdirSync("docs/qa", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 });
if (theme === "dark") {
  await page.addInitScript(() => document.documentElement.setAttribute("data-theme", "dark"));
}
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".stat-card", { timeout: 60000 });
const height = await page.evaluate(() => document.body.scrollHeight);
for (let y = 0; y < height; y += 800) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(80);
}
await page.waitForSelector(".map__frame svg", { timeout: 30000 });
await page.evaluate((vb) => {
  const svg = document.querySelector(".map__frame svg");
  svg.setAttribute("viewBox", vb);
  svg.style.width = "1000px";
  svg.style.height = "667px";
  svg.style.maxWidth = "none";
}, box);
await page.waitForTimeout(700);
await page.locator(".map__frame svg").screenshot({ path: out });
await browser.close();
console.log("wrote " + out);
