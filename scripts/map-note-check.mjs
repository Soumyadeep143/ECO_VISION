import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "http://127.0.0.1:4173";
fs.mkdirSync("docs/qa", { recursive: true });
const browser = await chromium.launch();
const out = { failures: [] };
for (const vp of [{ name: "1366x768", width: 1366, height: 768 }, { name: "390x844", width: 390, height: 844, mobile: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card", { timeout: 60000 });
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 800) { await page.evaluate((t) => window.scrollTo(0, t), y); await page.waitForTimeout(70); }
  await page.waitForSelector(".map__frame svg", { timeout: 30000 });
  await page.locator(".map").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const notes = await page.evaluate(() => [...document.querySelectorAll(".map__note")].map((n) => n.textContent.trim()));
  const mentions = notes.join(" ");
  if (!/hatched/i.test(mentions)) out.failures.push(`${vp.name}: the map footnote does not mention the hatching`);
  if (!/Natural Earth/.test(mentions)) out.failures.push(`${vp.name}: the footnote dropped the source`);
  // Footnote must not overflow its container.
  const overflow = await page.evaluate(() => [...document.querySelectorAll(".map__note")].some((n) => n.scrollWidth > n.clientWidth + 1));
  if (overflow) out.failures.push(`${vp.name}: a map note overflows horizontally`);
  console.log(`${vp.name}: notes=${notes.length} mentionsHatch=${/hatched/i.test(mentions)} overflow=${overflow}`);
  await page.locator(".map").screenshot({ path: `docs/qa/map-with-notes-${vp.name}.png` });
  await ctx.close();
}
await browser.close();
console.log(out.failures.length ? `FAILURES: ${out.failures.join(" | ")}` : "ALL PASS");
process.exit(out.failures.length ? 1 : 0);
