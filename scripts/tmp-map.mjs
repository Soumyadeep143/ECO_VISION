import { chromium } from "playwright";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await p.goto(process.argv[2], { waitUntil: "domcontentloaded" });
await p.waitForSelector(".stat-card", { timeout: 90000 });
await p.evaluate(() => document.querySelector("#geography").scrollIntoView());
await p.waitForTimeout(1200);
console.log("compared outlines:", await p.locator(".map__country--compared").count());
await p.locator("#geography .map svg").screenshot({ path: "/tmp/shots/map-compare.png" }).catch(async () => {
  await p.screenshot({ path: "/tmp/shots/map-compare.png" });
});
await b.close();
