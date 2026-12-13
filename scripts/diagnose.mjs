import { chromium } from "playwright";
const url = process.argv[2];
const browser = await chromium.launch();
for (const vp of [{ w: 1024, h: 768 }, { w: 390, h: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 500, hasTouch: vp.w < 500 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__cls = { value: 0, shifts: [] };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__cls.value += entry.value;
        window.__cls.shifts.push({
          value: Number(entry.value.toFixed(4)),
          sources: (entry.sources || []).map((s) => ({
            tag: s.node?.tagName?.toLowerCase() ?? "?",
            cls: (s.node?.className ?? "").toString().slice(0, 60),
            prev: s.previousRect ? `${Math.round(s.previousRect.y)}` : null,
            next: s.currentRect ? `${Math.round(s.currentRect.y)}` : null,
          })),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  // Scroll the whole page like a visitor would: this is when lazy chunks mount
  // and when a reveal that hides content would leave a blank screen.
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 700) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(70);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1200);
  const out = await page.evaluate(() => {
    const sections = [...document.querySelectorAll("section, footer")].map((s) => {
      const r = s.getBoundingClientRect();
      const cs = getComputedStyle(s);
      return {
        id: s.id || s.className.split(" ")[0],
        height: Math.round(r.height),
        opacity: cs.opacity,
        visible: cs.opacity !== "0" && cs.visibility !== "hidden" && r.height > 40,
        text: (s.textContent || "").trim().slice(0, 40).replace(/\s+/g, " "),
      };
    });
    return {
      cls: window.__cls,
      scrollHeight: document.documentElement.scrollHeight,
      sections,
      reveals: [...document.querySelectorAll(".reveal")].map((r) => getComputedStyle(r).opacity),
    };
  });
  console.log(`\n== ${vp.w}x${vp.h} cls=${out.cls.value.toFixed(4)} height=${out.scrollHeight}`);
  console.log("sections:", out.sections.map((s) => `${s.id}[h=${s.height},op=${s.opacity}${s.visible ? "" : " HIDDEN"}]`).join(" "));
  console.log("reveal opacities:", [...new Set(out.reveals)].join(","));
  console.log("top shifts:", JSON.stringify(out.cls.shifts.slice(0, 6)));
  await page.screenshot({ path: `docs/qa/diag-${vp.w}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
