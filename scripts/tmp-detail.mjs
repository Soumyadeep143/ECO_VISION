import { chromium } from "playwright";
const b = await chromium.launch();
for (const vp of [{w:1366,h:900,m:false},{w:390,h:844,m:true}]) {
  const p = await (await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.m, hasTouch: vp.m })).newPage();
  await p.goto(process.argv[2], { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".stat-card", { timeout: 90000 });
  await p.evaluate(() => { const el = document.querySelector("#detail"); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 110); });
  await p.waitForSelector("#detail .table tbody tr", { timeout: 30000 });
  const rows = await p.locator("#detail .table tbody tr").count();
  const flags = await p.locator("#detail .detail__flag").count();
  const title = await p.locator("#detail .detail__title").textContent();
  console.log(vp.w, "rows", rows, "flags", flags, "title", (title||"").trim());
  await p.screenshot({ path: `/tmp/shots/detail-${vp.w}.png` });
  await p.context().close();
}
await b.close();
