import { chromium } from "playwright";
const url = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
for (const vp of [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 768, h: 1024 }, { w: 1366, h: 768 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 500, hasTouch: vp.w < 500 });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 800) { await page.evaluate((t) => window.scrollTo(0, t), y); await page.waitForTimeout(60); }
  const out = await page.evaluate(() => {
    const small = [];
    const clipped = [];
    document.querySelectorAll("button, a, select, input, [role='button']").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const label = `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]}`;
      const text = (el.textContent || "").trim().slice(0, 24);
      // Inline links inside a sentence are exempt from the 44px target rule.
      const inline = el.tagName === "A" && el.closest("p, figcaption, .footer__text, li");
      if (!inline && (r.height < 44 || r.width < 44)) small.push(`${label} ${Math.round(r.width)}x${Math.round(r.height)} "${text}"`);
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${label} "${text}" scroll ${el.scrollWidth}x${el.scrollHeight} box ${el.clientWidth}x${el.clientHeight}`);
    });
    return { small: [...new Set(small)].slice(0, 12), clipped: [...new Set(clipped)].slice(0, 8) };
  });
  console.log(`\n== ${vp.w}x${vp.h}: ${out.small.length} small, ${out.clipped.length} clipped`);
  out.small.forEach((s) => console.log("  small:", s));
  out.clipped.forEach((s) => console.log("  clip :", s));
  await ctx.close();
}
await browser.close();
