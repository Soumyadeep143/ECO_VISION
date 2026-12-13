/**
 * Accessibility-tree walkthrough.
 *
 * This is NOT a screen-reader session: no screen reader, no audio, no display
 * session exists on this host. It reads the tree Chromium exposes to assistive
 * technology - the same roles, names and states a screen reader consumes - and
 * checks the things axe's rule set cannot: landmark structure, heading order,
 * reading order against visual order, and whether every control has a name.
 *
 * Usage: node scripts/atree.mjs [url]
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:4173";
const OUT = path.resolve("docs/qa/atree.json");
const report = { url, startedAt: new Date().toISOString(), viewports: [], failures: [] };

const fail = (where, message) => {
  report.failures.push(`${where}: ${message}`);
  console.log(`  FAIL ${where}: ${message}`);
};

const browser = await chromium.launch();

for (const vp of [{ w: 390, h: 844 }, { w: 1366, h: 900 }]) {
  const where = `${vp.w}x${vp.h}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  // The free API instance sleeps; wait for data, an error, or the cold-start
  // notice, then walk whatever tree is there. Structure does not depend on data.
  await page.waitForSelector(".stat-card, .state--error, .cold-start", { timeout: 120000 }).catch(() => {});
  await page.waitForSelector(".shell, main", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);

  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Accessibility.enable");
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");

  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const roleOf = (n) => n.role?.value ?? "";
  const nameOf = (n) => (n.name?.value ?? "").trim();
  const prop = (n, key) => (n.properties ?? []).find((p) => p.name === key)?.value?.value;

  const live = [];
  const walk = (node, depth) => {
    if (!node) return;
    if (!node.ignored) live.push({ node, depth });
    for (const child of node.childIds ?? []) walk(byId.get(child), depth + 1);
  };
  const roots = nodes.filter((n) => !n.parentId);
  roots.forEach((root) => walk(root, 0));

  const roles = live.map((entry) => roleOf(entry.node));
  const count = (role) => roles.filter((r) => r === role).length;

  const landmarks = live.filter((entry) => ["banner", "main", "contentinfo", "navigation"].includes(roleOf(entry.node)));
  const landmarkSummary = landmarks.map((entry) => ({ role: roleOf(entry.node), name: nameOf(entry.node) }));

  // 1. landmark structure
  if (count("main") !== 1) fail(where, `expected exactly one main landmark, found ${count("main")}`);
  if (count("banner") < 1) fail(where, "no banner landmark");
  if (count("contentinfo") < 1) fail(where, "no contentinfo (footer) landmark");
  if (!landmarks.length || roleOf(landmarks[0].node) !== "banner") {
    fail(where, `the first landmark is ${landmarks.length ? roleOf(landmarks[0].node) : "missing"}, not banner`);
  }

  // 2. headings: every one named, no level skips
  const headings = live.filter((entry) => roleOf(entry.node) === "heading");
  let lastLevel = 0;
  let skips = 0;
  for (const entry of headings) {
    if (!nameOf(entry.node)) fail(where, "a heading has no accessible name");
    const level = Number(prop(entry.node, "level") ?? 0);
    if (lastLevel && level > lastLevel + 1) {
      skips += 1;
      fail(where, `heading level jumps from h${lastLevel} to h${level} at "${nameOf(entry.node).slice(0, 40)}"`);
    }
    if (level) lastLevel = level;
  }

  // 3. every interactive control has a name
  const controls = live.filter((entry) =>
    ["button", "link", "combobox", "textbox", "slider", "checkbox", "tab", "radio"].includes(roleOf(entry.node)),
  );
  const unnamed = controls.filter((entry) => !nameOf(entry.node));
  if (unnamed.length) fail(where, `${unnamed.length} control(s) with no accessible name`);

  // 4. images: an alt-derived name, or decorative and ignored
  const images = live.filter((entry) => roleOf(entry.node) === "image");
  const unlabelled = images.filter((entry) => !nameOf(entry.node));
  if (unlabelled.length) fail(where, `${unlabelled.length} image(s) exposed with no name`);

  // 5. reading order against visual order, for the section headings
  const sectionHeadings = await page.evaluate(() =>
    Array.from(document.querySelectorAll("main section[id] h2, main section[id] .section__title")).map((el) => ({
      id: el.closest("section[id]")?.id ?? "",
      text: (el.textContent ?? "").trim().slice(0, 40),
      y: Math.round(el.getBoundingClientRect().top + window.scrollY),
    })),
  );
  const visualOrder = sectionHeadings.map((entry) => entry.id);
  const treeOrder = headings
    .map((entry) => nameOf(entry.node))
    .map((name) => sectionHeadings.find((entry) => name && entry.text.startsWith(name.slice(0, 12)))?.id)
    .filter(Boolean);
  const dedupedTree = treeOrder.filter((id, index) => treeOrder.indexOf(id) === index);
  const dedupedVisual = visualOrder.filter((id, index) => visualOrder.indexOf(id) === index);
  if (dedupedTree.join(">") !== dedupedVisual.join(">")) {
    fail(where, `reading order ${dedupedTree.join(" > ")} does not match visual order ${dedupedVisual.join(" > ")}`);
  }

  // 6. state changes that must be announced
  const liveRegions = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).map((el) => ({
      role: el.getAttribute("role") ?? "aria-live",
      text: (el.textContent ?? "").trim().slice(0, 60),
    })),
  );

  report.viewports.push({
    viewport: where,
    landmarks: landmarkSummary,
    counts: { headings: headings.length, controls: controls.length, images: images.length, liveRegions: liveRegions.length },
    headingOutline: headings.map((entry) => `h${prop(entry.node, "level") ?? "?"} ${nameOf(entry.node)}`).slice(0, 24),
    visualOrder: dedupedVisual,
    treeOrder: dedupedTree,
    liveRegions,
  });
  console.log(
    `== ${where}: ${landmarks.length} landmarks, ${headings.length} headings, ${controls.length} named controls, ${images.length} images, ${liveRegions.length} live regions`,
  );
  await ctx.close();
}

await browser.close();
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`\n${report.failures.length ? `${report.failures.length} failure(s)` : "no failures"}; report at ${OUT}`);
process.exit(report.failures.length ? 1 : 0);
