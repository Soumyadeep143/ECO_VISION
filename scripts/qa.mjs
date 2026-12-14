/**
 * Quality gate for the EcoVision frontend.
 *
 * Runs the built site at the eight viewport sizes the brief names, captures a
 * screenshot of each, and fails loudly on horizontal overflow, console errors,
 * a page-level error state, or a broken main workflow. It writes a JSON report
 * and PNGs to docs/qa/ so the evidence travels with the repository.
 *
 * Usage: node scripts/qa.mjs [url]   (default http://127.0.0.1:4173)
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] ?? process.env.QA_URL ?? "http://127.0.0.1:4173";
const OUT = path.resolve("docs/qa");
const ALL_VIEWPORTS = [
  { name: "320x568", width: 320, height: 568, mobile: true },
  { name: "360x800", width: 360, height: 800, mobile: true },
  { name: "375x812", width: 375, height: 812, mobile: true },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "430x932", width: 430, height: 932, mobile: true },
  { name: "600x960", width: 600, height: 960, mobile: false },
  { name: "768x1024", width: 768, height: 1024, mobile: false },
  { name: "1024x768", width: 1024, height: 768, mobile: false },
  { name: "1280x800", width: 1280, height: 800, mobile: false },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
  { name: "1440x900", width: 1440, height: 900, mobile: false },
  { name: "1920x1080", width: 1920, height: 1080, mobile: false },
];

const only = (process.env.QA_ONLY ?? "").split(",").map((v) => v.trim()).filter(Boolean);
const VIEWPORTS = only.length ? ALL_VIEWPORTS.filter((v) => only.includes(v.name)) : ALL_VIEWPORTS;
const SKIP_WORKFLOW = process.env.QA_SKIP_WORKFLOW === "1";

fs.mkdirSync(OUT, { recursive: true });

const report = { url: BASE, startedAt: new Date().toISOString(), viewports: [], workflows: [], failures: [] };

function fail(message) {
  report.failures.push(message);
  console.log(`  FAIL ${message}`);
}

async function settle(page) {
  // The dashboard is ready when the hero has rendered and the first data call
  // has resolved into either cards or an explicit error state.
  await page.waitForSelector(".hero__title", { timeout: 20000 });
  await page.waitForFunction(
    () =>
      Boolean(
        document.querySelector(".stat-card") ||
          document.querySelector(".state--error") ||
          document.querySelector(".console"),
      ),
    { timeout: 90000 },
  );
  await page.waitForTimeout(600);
}

async function scrollThrough(page) {
  // Reveal animations and lazy chunks only mount once their section is near.
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 900) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

const browser = await chromium.launch();

for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
  });
  const page = await context.newPage();
  const rawConsoleErrors = [];
  const failedResponses = [];
  page.on("console", (message) => {
    if (message.type() === "error") rawConsoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => rawConsoleErrors.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 400) failedResponses.push({ url: response.url(), status: response.status() });
  });

  console.log(`\n== ${viewport.name}`);
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  try {
    await settle(page);
  } catch (error) {
    fail(`${viewport.name}: page did not become ready (${error.message.split("\n")[0]})`);
  }
  // Content must be painted before anyone scrolls. An entrance animation that
  // hides a section until an observer fires passes every other check and still
  // shows a blank page in a screenshot, in print, or on a fast scroll.
  const hiddenBeforeScroll = await page.evaluate(() => {
    const hidden = [];
    // The section itself can be opaque while everything inside it is not, so
    // both are measured: the landmark, and each animated wrapper.
    document.querySelectorAll("section, footer").forEach((section) => {
      const rect = section.getBoundingClientRect();
      const style = getComputedStyle(section);
      if (rect.height > 100 && (Number(style.opacity) === 0 || style.visibility === "hidden")) {
        hidden.push(section.id || section.className.split(" ")[0]);
      }
    });
    document.querySelectorAll(".reveal").forEach((node) => {
      if (Number(getComputedStyle(node).opacity) === 0) {
        const owner = node.closest("section, footer");
        hidden.push(`reveal-in-${owner?.id || owner?.className.split(" ")[0] || "page"}`);
      }
    });
    return [...new Set(hidden)];
  });
  if (hiddenBeforeScroll.length) {
    fail(
      `${viewport.name}: ${hiddenBeforeScroll.length} section(s) invisible before scrolling (${hiddenBeforeScroll.join(", ")})`,
    );
  }

  await scrollThrough(page);

  // A third-party dependency being down is not a page defect. When the only
  // failed request is the live air-quality call, the panel must say so
  // honestly, and the console entry the browser logs for it is not counted.
  const externalOnly =
    failedResponses.length > 0 && failedResponses.every((entry) => entry.url.includes("/api/live/air-quality"));
  const consoleErrors = externalOnly
    ? rawConsoleErrors.filter((text) => !/Failed to load resource/.test(text))
    : rawConsoleErrors;

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflowing = [...document.querySelectorAll("body *")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.right > doc.clientWidth + 2 || rect.left < -2);
      })
      .slice(0, 6)
      .map((element) => `${element.tagName.toLowerCase()}.${(element.className || "").toString().split(" ")[0]}`);
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      horizontalOverflow: doc.scrollWidth - doc.clientWidth,
      overflowing,
      hasErrorState: Boolean(document.querySelector(".state--error")),
      livePanel: (() => {
        const card = [...document.querySelectorAll(".card")].find((node) =>
          node.textContent?.includes("Live air quality"),
        );
        if (!card) return "missing";
        const badge = card.querySelector(".badge");
        return (badge?.textContent ?? "").trim() || "none";
      })(),
      cardCount: document.querySelectorAll(".stat-card").length,
      mapRendered: Boolean(document.querySelector(".map__country")),
      imageCount: document.querySelectorAll("img").length,
      brokenImages: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).length,
      heroTitle: document.querySelector(".hero__title")?.textContent?.trim().slice(0, 60) ?? null,
      // A page can reserve space and paint nothing: that is invisible content,
      // and it passed this gate until a full-page capture exposed it.
      hiddenSections: [...document.querySelectorAll("section, footer")]
        .filter((section) => {
          const rect = section.getBoundingClientRect();
          const style = getComputedStyle(section);
          return rect.height > 100 && (Number(style.opacity) === 0 || style.visibility === "hidden");
        })
        .map((section) => section.id || section.className.split(" ")[0]),
      revealedHidden: [...document.querySelectorAll(".reveal")].filter(
        (node) => Number(getComputedStyle(node).opacity) === 0,
      ).length,
    };
  });

  if (metrics.horizontalOverflow > 1) {
    fail(`${viewport.name}: horizontal overflow of ${metrics.horizontalOverflow}px (${metrics.overflowing.join(", ")})`);
  }
  const liveDown = externalOnly || metrics.livePanel === "Upstream unavailable" || metrics.livePanel === "Stale";
  if (metrics.hasErrorState && !liveDown) fail(`${viewport.name}: an error state is visible`);
  if (liveDown && !["Upstream unavailable", "Stale", "Connecting", "Live"].includes(metrics.livePanel)) {
    fail(`${viewport.name}: the live panel does not state its state (badge: "${metrics.livePanel}")`);
  }
  if (metrics.hiddenSections.length)
    fail(`${viewport.name}: ${metrics.hiddenSections.length} section(s) painted at zero opacity (${metrics.hiddenSections.join(", ")})`);
  if (metrics.revealedHidden > 0)
    fail(`${viewport.name}: ${metrics.revealedHidden} reveal element(s) still hidden after scrolling`);
  if (metrics.brokenImages > 0) fail(`${viewport.name}: ${metrics.brokenImages} broken image(s)`);
  if (consoleErrors.length) fail(`${viewport.name}: console errors: ${consoleErrors.slice(0, 3).join(" | ")}`);

  const shot = path.join(OUT, `ecovision-${viewport.name}.png`);
  await page.screenshot({ path: shot, fullPage: true });
  report.viewports.push({
    ...viewport,
    ...metrics,
    hiddenBeforeScroll,
    consoleErrors,
    externalFailures: failedResponses,
    screenshot: shot,
    capturedAt: new Date().toISOString(),
  });
  await context.close();
}

// ---- Main workflow at desktop size -----------------------------------------
if (!SKIP_WORKFLOW) {
  console.log("\n== workflow");
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  const rawErrors = [];
  const failed = [];
  page.on("console", (message) => {
    if (message.type() === "error") rawErrors.push(message.text());
  });
  page.on("pageerror", (error) => rawErrors.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push({ url: response.url(), status: response.status() });
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await settle(page);

  const step = async (name, action) => {
    try {
      await action();
      report.workflows.push({ step: name, ok: true });
      console.log(`  ok   ${name}`);
    } catch (error) {
      report.workflows.push({ step: name, ok: false, error: error.message.split("\n")[0] });
      fail(`workflow: ${name} (${error.message.split("\n")[0]})`);
    }
  };

  await step("hero counters match the API at rest", async () => {
    const api = process.env.QA_API ?? "https://ecovision-api-kur0.onrender.com";
    // Wait for the dataset index to arrive. The first value rendered is the
    // real one, so as soon as the placeholder is gone the number must be exact.
    await page.waitForFunction(
      () => [...document.querySelectorAll(".hero__stat dd")].every((node) => (node.textContent ?? "").trim() !== "—"),
      { timeout: 45000 },
    );
    const meta = await (await fetch(`${api}/api/meta`)).json();
    const expected = {
      Observations: meta.dataset.rows,
      Countries: meta.dataset.country_count,
      Indicators: meta.indicators.length,
      "Years covered": meta.years.max - meta.years.min + 1,
    };
    const read = async () =>
      page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll(".hero__stat")].map((node) => [
            node.querySelector("dt")?.textContent?.trim() ?? "",
            Number((node.querySelector("dd")?.textContent ?? "").replace(/[^0-9.-]/g, "")),
          ]),
        ),
      );
    const immediate = await read();
    for (const [label, value] of Object.entries(expected)) {
      if (immediate[label] !== value) {
        throw new Error(`${label} reads ${immediate[label]} right after load, API says ${value}`);
      }
    }
    await page.waitForTimeout(1200);
    const settled = await read();
    for (const [label, value] of Object.entries(expected)) {
      if (settled[label] !== value) throw new Error(`${label} settles at ${settled[label]}, API says ${value}`);
    }
  });

  await step("search a country and load it", async () => {
    const input = page.locator(".console__fields .combobox__input");
    await input.click();
    await input.fill("Brazil");
    await page.waitForSelector(".combobox__option");
    await page.locator(".combobox__option", { hasText: "Brazil" }).first().click();
    await page.waitForFunction(
      () => document.querySelector("#overview-heading")?.textContent?.includes("Brazil"),
      { timeout: 20000 },
    );
  });

  await step("stat card value matches the series API", async () => {
    const api = process.env.QA_API ?? "https://ecovision-api-kur0.onrender.com";
    await page.waitForSelector(".stat-card__value", { timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), { timeout: 20000 });
    const read = await page.evaluate(() => ({
      heading: document.querySelector("#overview-heading")?.textContent ?? "",
      value: document.querySelector(".stat-card__value")?.textContent ?? "",
      foot: document.querySelector(".stat-card__foot")?.textContent ?? "",
    }));
    const country = read.heading.split(",")[0].trim();
    if (!country) throw new Error("could not read the selected country from the snapshot heading");
    const payload = await (await fetch(`${api}/api/series?country=${encodeURIComponent(country)}&indicators=co2_pcap_cons&start=1998&end=2018`)).json();
    const values = (payload.series?.co2_pcap_cons ?? []).filter((v) => v !== null && Number.isFinite(v));
    if (!values.length) throw new Error(`the API returned no values for ${country}`);
    const expected = values[values.length - 1];
    const shown = Number((read.value.match(/-?\d[\d,.]*/) ?? [""])[0].replace(/,/g, ""));
    if (!Number.isFinite(shown)) throw new Error(`could not parse a number from the card: "${read.value}"`);
    const tolerance = Math.max(Math.abs(expected) * 0.005, 0.01);
    if (Math.abs(shown - expected) > tolerance) {
      throw new Error(
        `card shows ${shown} ("${read.value.trim()}") for ${country}, the series API's last recorded value is ${expected}`,
      );
    }
  });

  await step("toggle a second indicator", async () => {
    const chips = page.locator(".console__fields .chip-toggle");
    const before = await page.locator(".stat-card").count();
    await chips.nth(1).click();
    await page.waitForFunction((count) => document.querySelectorAll(".stat-card").length >= count, before, {
      timeout: 20000,
    });
  });

  await step("the ranking table matches the rank API", async () => {
    const api = process.env.QA_API ?? "https://ecovision-api-kur0.onrender.com";
    await page.locator("#geography").scrollIntoViewIfNeeded();
    await page.waitForSelector(".rank-row", { timeout: 30000 });
    const note = (await page.locator("#geography .chart-note").last().textContent())?.trim() ?? "";
    const match = note.match(/^(\d+) countries ranked by (.+), (\d{4})\.$/);
    if (!match) throw new Error(`could not read the ranking note: "${note}"`);
    const [, total, label, year] = match;
    const meta = await (await fetch(`${api}/api/meta`)).json();
    const indicator = meta.indicators.find((entry) => entry.label === label);
    if (!indicator) throw new Error(`the ranking names "${label}", which is not an indicator in /api/meta`);
    const rank = await (await fetch(`${api}/api/rank?indicator=${indicator.key}&year=${year}&limit=3`)).json();
    if (String(rank.total) !== total) {
      throw new Error(`the page says ${total} countries ranked, the API says ${rank.total}`);
    }
    const first = page.locator(".rank-row").first();
    const shownName = (await first.locator(".rank-row__name").textContent())?.trim();
    const shownValue = Number((await first.locator(".rank-row__value").textContent())?.replace(/,/g, "") ?? NaN);
    const expected = rank.rows[0];
    if (shownName !== expected.country) {
      throw new Error(`the top row shows ${shownName}, the API ranks ${expected.country} first`);
    }
    const tolerance = Math.max(Math.abs(expected.value) * 0.005, 0.01);
    if (!Number.isFinite(shownValue) || Math.abs(shownValue - expected.value) > tolerance) {
      throw new Error(`the top row shows ${shownValue}, the API says ${expected.value}`);
    }
  });

  await step("select a country from the ranking", async () => {
    await page.locator("#geography").scrollIntoViewIfNeeded();
    const row = page.locator(".rank-row").first();
    await row.waitFor({ timeout: 20000 });
    await row.click();
    await page.waitForTimeout(500);
  });

  await step("select a country from the map", async () => {
    const country = page.locator(".map__country--interactive").nth(3);
    await country.click({ force: true });
    await page.waitForTimeout(500);
  });

  await step("compare countries and switch the compared indicator", async () => {
    await page.locator("#compare").scrollIntoViewIfNeeded();
    await page.waitForSelector(".compare__chart", { timeout: 45000 });
    const before = await page.locator(".compare__chip").count();
    if (before < 2) throw new Error(`expected two countries seeded in the comparison, found ${before}`);
    await page.selectOption("#compare-add", "Kenya");
    await page.waitForFunction((n) => document.querySelectorAll(".compare__chip").length === n + 1, before, {
      timeout: 20000,
    });
    await page.selectOption("#compare-indicator", "life_expectancy");
    await page.waitForFunction(
      () => /Life expectancy/.test(document.querySelector(".compare__foot")?.textContent ?? ""),
      { timeout: 30000 },
    );
    const rows = await page.locator("#compare .table tbody tr").count();
    if (rows < 3) throw new Error(`comparison table shows ${rows} rows for 3 countries`);
    const href = await page.locator(".compare__foot a").getAttribute("href");
    const parsed = new URL(href ?? "");
    const carried = parsed.searchParams.getAll("country");
    if (parsed.pathname !== "/api/export/compare") throw new Error(`export link points at ${parsed.pathname}`);
    if (carried.length !== 3 || !carried.includes("Kenya")) {
      throw new Error(`export link carries ${JSON.stringify(carried)}`);
    }
    if (parsed.searchParams.get("indicator") !== "life_expectancy") {
      throw new Error("export link does not carry the compared indicator");
    }
    await page.locator(".compare__share").click();
    await page.waitForFunction(
      () => /Link copied|Copy failed/.test(document.querySelector(".compare__share")?.textContent ?? ""),
      { timeout: 10000 },
    );
    const shareText = await page.locator(".compare__share").textContent();
    if (!/Link copied/.test(shareText ?? "")) {
      throw new Error(`the copy control reported "${shareText}", so the link was not placed on the clipboard`);
    }
  });

  await step("run the backtest and forecast", async () => {
    await page.locator("#model").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: /Run backtest/i }).click();
    await page.waitForSelector(".metric__value", { timeout: 45000 });
    const text = await page.locator(".metric__value").first().textContent();
    if (!text || text === "n/a") throw new Error(`held-out R² came back as ${text}`);
  });

  await step("stale air-quality payload is labelled, not hidden", async () => {
    // Stub only the live endpoint with a stale payload: the UI must say the
    // reading is old rather than present it as current.
    await page.route("**/api/live/air-quality*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          country: "India",
          location: { name: "India", country: "India", country_code: "IN", latitude: 22, longitude: 79, timezone: "Asia/Kolkata" },
          current: { european_aqi: 47, us_aqi: 96, pm2_5: 27.6, pm10: 34.8, nitrogen_dioxide: 2.1, sulphur_dioxide: 5.6, ozone: 92, carbon_monoxide: 257 },
          units: { european_aqi: "EAQI", pm2_5: "ug/m3" },
          observed_at: "2026-12-13T19:30",
          fetched_at: "2026-12-13T19:45:00+00:00",
          source: { provider: "Open-Meteo", dataset: "CAMS", url: "https://open-meteo.com/en/docs/air-quality-api", note: "Live model output." },
          cached: true,
          stale: true,
          stale_reason: "air-quality-api.open-meteo.com returned HTTP 429 (Daily API request limit exceeded. Please try again tomorrow.)",
        }),
      }),
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await page.waitForSelector(".live__stale", { timeout: 20000 });
    const badge = (await page.locator(".badge--warn").first().textContent())?.trim();
    const note = (await page.locator(".live__stale").first().textContent())?.trim() ?? "";
    if (badge !== "Stale") throw new Error(`expected a Stale badge, got "${badge}"`);
    if (!/not a current measurement/i.test(note)) throw new Error(`stale note missing its caveat: "${note.slice(0, 80)}"`);
    if (!/429/.test(note)) throw new Error("stale note does not name the upstream reason");
    const value = await page.locator(".live__value").first().textContent();
    if ((value ?? "").trim() !== "47") throw new Error(`stale reading should still show 47, got "${value}"`);
    await page.unroute("**/api/live/air-quality*");
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
  });

  await step("open the mobile filter sheet", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator(".console__summary").click();
    await page.waitForSelector(".sheet__panel", { timeout: 10000 });
    await page.locator(".sheet__panel .combobox__input").fill("Kenya");
    await page.waitForSelector(".sheet__panel .combobox__option");
    await page.locator(".sheet__panel .combobox__option", { hasText: "Kenya" }).first().click();
    await page.locator(".sheet__foot .button").click();
    await page.waitForFunction(
      () => document.querySelector("#overview-heading")?.textContent?.includes("Kenya"),
      { timeout: 20000 },
    );
  });

  await step("a shared link reopens the same selection", async () => {
    await page.setViewportSize({ width: 1366, height: 900 });
    try {
    const shared =
      "/?country=Kenya&indicator=life_expectancy&indicator=hdi_index&start=2005&end=2015&compare=Kenya,Brazil&compare_indicator=life_expectancy";
    await page.goto(new URL(shared, BASE).toString(), { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.waitForFunction(() => document.querySelector("#overview-heading")?.textContent?.includes("Kenya"), {
      timeout: 30000,
    });
    const heading = await page.locator("#overview-heading").textContent();
    if (!/2005/.test(heading ?? "") || !/2015/.test(heading ?? "")) {
      throw new Error(`the link's year range was not applied: "${heading}"`);
    }
    await page.waitForSelector(".stat-card", { timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll(".stat-card").length >= 2, { timeout: 60000 });
    const cards = await page.locator(".stat-card").count();
    if (cards < 2) throw new Error(`the link's two indicators produced ${cards} cards`);
    const chips = await page.locator("#compare .compare__chip").allTextContents();
    if (!chips.some((text) => text.includes("Kenya")) || !chips.some((text) => text.includes("Brazil"))) {
      throw new Error(`the link's comparison was not applied: ${JSON.stringify(chips)}`);
    }
    await page.locator(".console__fields .chip-toggle").first().click();
    await page.waitForTimeout(800);
    const after = new URL(page.url());
    if (!after.searchParams.getAll("indicator").length) throw new Error("the address bar lost the indicators");
    if (after.searchParams.get("country") !== "Kenya") throw new Error(`the address bar lost the country: ${page.url()}`);
    } finally {
      await page.setViewportSize({ width: 390, height: 844 });
    }
  });

  await step("open the section drawer", async () => {
    await page.locator(".nav__toggle").click();
    await page.waitForSelector(".drawer__panel", { timeout: 10000 });
    await page.locator(".drawer__link", { hasText: "Method" }).click();
    await page.waitForSelector("#method", { timeout: 10000 });
  });

  const externalOnly = failed.length > 0 && failed.every((entry) => entry.url.includes("/api/live/air-quality"));
  const errors = externalOnly ? rawErrors.filter((text) => !/Failed to load resource/.test(text)) : rawErrors;
  report.workflowExternalFailures = failed;
  if (errors.length) fail(`workflow console errors: ${errors.slice(0, 3).join(" | ")}`);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "ecovision-workflow-desktop.png"), fullPage: true });
  await context.close();
}

await browser.close();

report.finishedAt = new Date().toISOString();
const merged = path.join(OUT, "report.json");
if (fs.existsSync(merged) && only.length) {
  try {
    const previous = JSON.parse(fs.readFileSync(merged, "utf8"));
    report.viewports = [...previous.viewports.filter((v) => !only.includes(v.name)), ...report.viewports];
    report.workflows = [...previous.workflows, ...report.workflows];
  } catch {}
}
report.ok = report.failures.length === 0;
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));

console.log("\n---- summary ----");
for (const entry of report.viewports) {
  console.log(
    `${entry.name.padEnd(10)} overflow=${String(entry.horizontalOverflow).padStart(3)}px  cards=${entry.cardCount}  map=${entry.mapRendered}  images=${entry.imageCount}  hidden=${entry.hiddenSections?.length ?? 0} preScrollHidden=${entry.hiddenBeforeScroll?.length ?? 0}`,
  );
}
console.log(`failures: ${report.failures.length}`);
if (!report.ok) process.exitCode = 1;
