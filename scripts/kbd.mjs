/**
 * Keyboard and reduced-motion checks that a screenshot cannot show.
 * Fails on: content hidden under reduced motion, a reveal that still
 * transitions, an unreachable control, or a dialog that ignores Escape.
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
let failures = 0;
const check = (ok, message) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${message}`);
  if (!ok) failures += 1;
};

{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card, .state--error", { timeout: 30000 });
  const state = await page.evaluate(() => {
    const reveals = [...document.querySelectorAll(".reveal")];
    const hidden = reveals.filter((node) => Number(getComputedStyle(node).opacity) === 0).length;
    const transitions = [...new Set(reveals.map((node) => getComputedStyle(node).transitionDuration))];
    return { count: reveals.length, hidden, transitions };
  });
  console.log(`\n== reduced motion: ${state.count} reveal elements`);
  check(state.hidden === 0, `no reveal element is hidden (hidden: ${state.hidden})`);
  const isOff = (value) => value.split(",").every((part) => parseFloat(part) <= 0.001);
  check(
    state.transitions.every(isOff),
    `reveal transitions are off (durations: ${state.transitions.join(", ") || "none"})`,
  );
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card, .state--error", { timeout: 30000 });

  const order = [];
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return "none";
        const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "")
          .trim()
          .slice(0, 28);
        return `${el.tagName.toLowerCase()}:${label}`;
      }),
    );
  }
  console.log(`\n== keyboard: first 14 stops`);
  console.log(`   ${order.join(" -> ")}`);
  check(order[0]?.includes("Skip to content"), "the skip link is the first stop");
  check(order.some((entry) => entry.startsWith("a:EcoVision")), "the brand link is reachable");
  check(order.some((entry) => entry.includes("India") || entry.includes("country")), "the country control is reachable");
  check(new Set(order).size >= 10, `the tab order reaches ${new Set(order).size} distinct stops`);

  const outline = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return "none";
    const style = getComputedStyle(el);
    return `${style.outlineStyle} ${style.outlineWidth}`;
  });
  check(!outline.startsWith("none") && outline !== "none 0px", `the focused control shows a visible outline (${outline})`);

  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card, .state--error", { timeout: 30000 });
  console.log("\n== dialog (390x844)");
  await page.locator(".nav__toggle").focus();
  await page.keyboard.press("Enter");
  let opened = true;
  try {
    await page.waitForSelector(".drawer__panel", { timeout: 4000 });
  } catch {
    opened = false;
  }
  check(opened, "Enter on the menu button opens the section drawer");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  check(!(await page.$(".drawer__panel")), "Escape closes it");
  await ctx.close();
}

await browser.close();
console.log(`\nfailures: ${failures}`);
if (failures > 0) process.exitCode = 1;
