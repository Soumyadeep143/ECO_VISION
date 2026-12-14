import { chromium } from "playwright";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await p.goto(process.argv[2] + "/?country=India&indicator=gdp_per_capita&start=1998&end=2018", { waitUntil: "domcontentloaded" });
await p.waitForSelector(".stat-card", { timeout: 90000 });
await p.waitForTimeout(1000);
await p.locator(".stat-card").first().screenshot({ path: "/tmp/shots/flagged-card2.png" });
await b.close();
