/**
 * Accessibility scan with axe-core over the real page.
 * Lighthouse runs a subset; this runs the full WCAG 2.x A/AA rule set.
 */
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const url = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
let blocking = 0;

for (const vp of [{ w: 390, h: 844 }, { w: 1366, h: 900 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card, .state--error", { timeout: 30000 });
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 800) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
  }
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  console.log(`\n== ${vp.w}x${vp.h}: ${results.violations.length} violation type(s)`);
  for (const v of results.violations) {
    const impact = v.impact ?? "unknown";
    if (impact === "serious" || impact === "critical") blocking += 1;
    console.log(`  [${impact}] ${v.id} — ${v.help} (${v.nodes.length} node(s))`);
    v.nodes.slice(0, 3).forEach((n) => console.log(`      ${n.target.join(" ")} :: ${(n.failureSummary ?? "").split("\n").slice(0, 2).join(" ")}`));
  }
  await ctx.close();
}

await browser.close();
console.log(`\nblocking (serious/critical) violations: ${blocking}`);
if (blocking > 0) process.exitCode = 1;
