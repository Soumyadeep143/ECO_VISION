import { chromium } from "playwright";
const b = await chromium.launch();
for (const w of [1366, 320]) {
  const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
  await p.goto(process.argv[2] + "/?country=India&indicator=gdp_per_capita&start=1998&end=2018", { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".stat-card", { timeout: 90000 });
  await p.waitForTimeout(900);
  const colour = await p.locator(".stat-card__delta").first().evaluate((el) => getComputedStyle(el).color);
  const dot = await p.locator(".sparkline--points path").first().evaluate((el) => el.getBoundingClientRect().left - el.ownerSVGElement.getBoundingClientRect().left);
  console.log(w, "delta colour:", colour, "| first dot inset px:", Math.round(dot));
  if (w === 1366) {
    await p.evaluate(() => document.querySelector("#model").scrollIntoView());
    await p.waitForTimeout(600);
    const disabled = await p.getByRole("button", { name: /Run backtest/i }).isDisabled();
    const note = await p.locator("#model .chart-note--strong").first().textContent().catch(() => "");
    console.log("model run disabled:", disabled, "| note:", (note ?? "").trim().slice(0, 90));
    await p.locator(".stat-card").first().screenshot({ path: "/tmp/shots/fixed-card.png" });
  }
  await p.context().close();
}
await b.close();
