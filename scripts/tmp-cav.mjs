import { chromium } from "playwright";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await p.goto(process.argv[2], { waitUntil: "domcontentloaded" });
await p.waitForSelector(".stat-card", { timeout: 90000 });
console.log("caveat visible:", await p.locator(".data-caveat").first().isVisible(), "|", (await p.locator(".data-caveat").first().textContent())?.trim().slice(0, 150));
await p.evaluate(() => document.querySelector("#trend").scrollIntoView());
await p.waitForTimeout(600);
await p.screenshot({ path: "/tmp/shots/caveat-1366.png" });
// select a flagged indicator and confirm no line is drawn
await p.locator(".chip-toggle--more").click();
await p.waitForTimeout(300);
await p.getByRole("button", { name: /GDP per capita/i }).first().click();
await p.waitForTimeout(2500);
const note = await p.locator("#trend .chart-note--strong").first().textContent().catch(() => "");
console.log("flagged note:", (note ?? "").trim().slice(0, 140));
const paths = await p.locator("#trend .recharts-line-curve").count();
console.log("trend line paths rendered:", paths);
await b.close();
