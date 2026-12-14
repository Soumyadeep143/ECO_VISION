/**
 * Checks the live-air-quality panel against a provider that is refusing us.
 *
 * Run the API with LIVE_AIR_QUALITY_URL and LIVE_GEOCODE_URL pointed at a stub
 * that answers 429, then: node scripts/live-panel-check.mjs <site>.
 * The point is that a visitor sees a state, not a failure: no failed request in
 * the console, no error styling, and the panel says why in the provider's words.
 */
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.argv[2] ?? "http://127.0.0.1:4173";
fs.mkdirSync("docs/qa", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 });
const failures = [];
const consoleErrors = [];
const badResponses = [];
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page.on("response", (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".stat-card", { timeout: 60000 });
const h = await page.evaluate(() => document.body.scrollHeight);
for (let y = 0; y < h; y += 800) { await page.evaluate((t) => window.scrollTo(0, t), y); await page.waitForTimeout(60); }
await page.waitForSelector(".live", { timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator(".live").scrollIntoViewIfNeeded();

const info = await page.evaluate(() => {
  const panel = document.querySelector(".live");
  const badge = panel?.querySelector(".badge")?.textContent?.trim() ?? "";
  const text = panel?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const errorState = Boolean(panel?.querySelector(".state--error, [class*='error']"));
  return { badge, text: text.slice(0, 400), errorState };
});
console.log(JSON.stringify(info, null, 2));

if (info.errorState) failures.push("the panel rendered an error state");
if (!/not available/i.test(info.badge)) failures.push(`badge is "${info.badge}", expected "Not available"`);
if (!/429|limit/i.test(info.text)) failures.push("the panel does not say why the provider refused");
if (badResponses.length) failures.push(`failed responses: ${badResponses.join(", ")}`);
if (consoleErrors.length) failures.push(`console errors: ${consoleErrors.slice(0, 2).join(" | ")}`);

await page.locator(".live").screenshot({ path: "docs/qa/live-panel-unavailable.png" });
await browser.close();
console.log(failures.length ? `FAILURES: ${failures.join(" ; ")}` : "ALL PASS");
process.exit(failures.length ? 1 : 0);
