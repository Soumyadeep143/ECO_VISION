import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "http://127.0.0.1:4173";
fs.mkdirSync("docs/qa", { recursive: true });
const browser = await chromium.launch();
const out = { checks: [], failures: [] };
const fail = (m) => { out.failures.push(m); console.log("FAIL " + m); };
const ok = (m) => { out.checks.push(m); console.log("ok   " + m); };
for (const vp of [{ name: "1366x768", width: 1366, height: 768, mobile: false }, { name: "390x844", width: 390, height: 844, mobile: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".stat-card", { timeout: 60000 });
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 800) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(800);
  try {
    await page.waitForSelector(".map__frame svg", { timeout: 20000 });
  } catch (error) {
    const diag = await page.evaluate(() => ({
      map: Boolean(document.querySelector(".map")),
      sections: [...document.querySelectorAll("section")].map((s) => s.id || s.className.split(" ")[0]),
      svgs: document.querySelectorAll("svg").length,
      error: document.querySelector(".state--error")?.textContent?.slice(0, 200) ?? null,
    }));
    console.log("diag " + JSON.stringify(diag));
    throw error;
  }
  await page.locator(".map__frame svg").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const geom = await page.evaluate(() => {
    const svg = document.querySelector(".map__frame svg");
    const r = svg.getBoundingClientRect();
    const shapes = document.querySelectorAll(".map__disputed-shape");
    return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, count: shapes.length, fill: shapes[0] ? shapes[0].getAttribute("fill") : null, pe: shapes[0] ? getComputedStyle(shapes[0].parentNode).pointerEvents : null };
  });
  console.log(`${vp.name}: disputed paths=${geom.count} fill=${geom.fill} group pointer-events=${geom.pe}`);
  if (geom.count === 0) fail(`${vp.name}: no disputed shapes rendered`); else ok(`${vp.name}: ${geom.count} disputed paths rendered`);
  if (geom.pe !== "none") fail(`${vp.name}: overlay group pointer-events is ${geom.pe}, not none`);
  const toScreen = (lon, lat) => {
    const scale = 960 / (2 * Math.PI);
    const x = 480 + scale * (lon * Math.PI / 180);
    const y = 258 - scale * (lat * Math.PI / 180);
    return { x: geom.rect.x + (x / 960) * geom.rect.w, y: geom.rect.y + (y / 480) * geom.rect.h };
  };
  const p = toScreen(79.5, 35.0);
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { tag: el?.tagName, cls: el?.getAttribute("class"), label: el?.getAttribute("aria-label") };
  }, p);
  console.log(`${vp.name}: elementFromPoint at Aksai Chin -> ${JSON.stringify(hit)}`);
  if (hit.cls && String(hit.cls).includes("map__disputed-shape")) fail(`${vp.name}: overlay intercepts the pointer at Aksai Chin`);
  else if (String(hit.cls).includes("map__country")) ok(`${vp.name}: pointer passes through the overlay to the country path`);
  else fail(`${vp.name}: unexpected element under the pointer: ${JSON.stringify(hit)}`);
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(600);
  const hoverText = await page.evaluate(() => document.querySelector(".map__tooltip, .map__hover, .map__readout, .map__label")?.textContent?.trim() ?? "");
  if (!hoverText) fail(`${vp.name}: hovering a disputed area produced no tooltip`); else ok(`${vp.name}: hover reads "${hoverText.slice(0, 80)}"`);
  await page.screenshot({ path: `docs/qa/map-overlay-${vp.name}.png`, clip: { x: Math.max(0, p.x - 220), y: Math.max(0, p.y - 160), width: Math.min(440, vp.width), height: 320 } });
  await page.locator(".map__frame svg").screenshot({ path: `docs/qa/map-full-${vp.name}.png` }).catch(() => {});
  if (errors.length) fail(`${vp.name}: console errors -> ${errors.slice(0, 3).join(" | ")}`); else ok(`${vp.name}: no console errors`);
  await ctx.close();
}
await browser.close();
fs.writeFileSync("docs/qa/map-overlay-check.json", JSON.stringify(out, null, 2));
console.log(out.failures.length ? `\n${out.failures.length} FAILURES` : "\nALL PASS");
process.exit(out.failures.length ? 1 : 0);
