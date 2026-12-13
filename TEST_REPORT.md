# Test report — EcoVision

Run on 13 December 2026 against commit `2e617f4`. Every command below was executed; the output is quoted from the run, not summarised from memory.

## 1. Backend suite

```
$ cd backend && python3 -m pytest -q
..................                                                       [100%]
19 passed in 1.48s
```

Covers the health contract, the meta contract, series validation, unknown routes, exports, the model endpoints, and the stale fallback for live air quality (a success followed by an upstream 429, served from the last good payload with stale: true). The health test asserts against `config.APP_VERSION` rather than a literal, so a version bump cannot silently drift.

## 2. Frontend build

```
$ npm run build      # tsc --noEmit && vite build
dist/assets/index-*.css             36.9 kB │ gzip:   8.0 kB
dist/assets/TrendChart-*.js          2.4 kB │ gzip:   1.3 kB
dist/assets/PredictionPanel-*.js    31.1 kB │ gzip:   8.7 kB
dist/assets/WorldMap-*.js          133.4 kB │ gzip:  50.5 kB
dist/assets/index-*.js             196.8 kB │ gzip:  61.9 kB
dist/assets/useReducedMotion-*.js  394.0 kB │ gzip: 107.5 kB  (recharts, loaded on demand)
```

TypeScript is part of the build; a type error fails it.

## 3. Browser harness

```
$ node scripts/qa.mjs http://127.0.0.1:4173
failures: 0        # 12 viewports
```

Workflow suite (desktop, then a mobile pass):

| Step | Result |
| --- | --- |
| hero counters match the API at rest | PASS |
| search a country and load it | PASS |
| stat card value matches the series API | PASS |
| toggle a second indicator | PASS |
| select a country from the ranking | PASS |
| select a country from the map | PASS |
| run the backtest and forecast | PASS |
| open the mobile filter sheet | PASS |
| open the section drawer | PASS |

The workflow asserts real values, not just that something rendered: hero counters equal `/api/meta` both immediately after load and at rest, and the first stat card equals the last recorded value from `/api/series` for the selected country.

## 4. Lighthouse

Run with `lighthouse@12` against the local preview of the committed build, default mobile emulation and desktop preset. JSON saved in `docs/qa/lh-mobile.json` and `docs/qa/lh-desktop.json`.

| Preset | Performance (indicative) | Accessibility | Best practices | SEO | LCP (indicative) | TBT (indicative) | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mobile | 99 | 100 | 100 | 100 | 2.0 s | 20 ms | 0 |
| Desktop | 100 | 100 | 100 | 100 | 0.4 s | 50 ms | 0.001 |

These are local numbers: no CDN, no compression, no network latency. Treat them as a floor, not a forecast of the live URL.

Host caveat, and it matters: every timing figure here was recorded on one single-CPU sandbox (nproc 1, load around 1.7, software WebGL through SwiftShader, no GPU). On that host the same unchanged URL has produced TBT 17,610 ms in one run and 148 ms in another, so the Performance score, LCP and TBT above are indicative only and not reproducible. Accessibility, best practices and SEO are audit outcomes rather than timing measurements, so they stand. What survives a slow host is a before/after pair recorded with the same recorder on the same box, which is what the next paragraph is. Before the fixes in `2e617f4` the same run was mobile 86 / desktop 97 with CLS 0.101; the causes were the display font swapping (headline reflow moving the hero globe), recharts parsing during first paint, and small-label contrast.

## 5. Touch targets

```
$ node scripts/touch.mjs http://127.0.0.1:4173
== 320x568: 0 small, 0 clipped
== 390x844: 0 small, 0 clipped
== 768x1024: 0 small, 0 clipped
== 1366x768: 0 small, 0 clipped
```

Every button, select, slider, combobox option and non-inline link is at least 44x44. Inline links inside a sentence are exempt and reported separately.

## 6. Accessibility scan (axe-core, full WCAG 2.x A/AA + 2.2 AA)

```
$ node scripts/a11y.mjs http://127.0.0.1:4173
== 390x844: 0 violation type(s)
== 1366x900: 0 violation type(s)
blocking (serious/critical) violations: 0
```

This is the full rule set rather than the subset Lighthouse runs. It does not replace a screen-reader walkthrough, which has not been done.

## 5b. Cross-endpoint consistency

```
$ node scripts/consistency.mjs https://ecovision-api-kur0.onrender.com
checked 1092 country-year values across 4 countries and 13 indicators
no mismatches: the comparison endpoint and the series endpoint agree everywhere they overlap
```

The comparison panel and the trend panel answer the same question by different
routes. This asserts they agree for every indicator over 1998-2018, so a reader
who opens a country in one panel and the same country in the other cannot be
shown two different numbers. It runs against the live API here and against the
local API in CI.

## 6b. Accessibility-tree walkthrough (structural, no screen reader)

```
$ node scripts/atree.mjs http://127.0.0.1:4173
== 390x844: 3 landmarks, 17 headings, 51 named controls, 6 images, 2 live regions
== 1366x900: 4 landmarks, 17 headings, 73 named controls, 6 images, 2 live regions

no failures; report at docs/qa/atree.json
```

This reads the tree Chromium exposes to assistive technology and checks what the
axe rule set cannot: landmark structure (banner, one main, contentinfo, nav), that
the banner comes first, that every heading has a name and no level skips, that
every control has an accessible name, that no image is exposed unnamed, that the
section reading order matches the visual order, and which live regions exist to
announce a state change. Both viewports pass.

It found two real defects, now fixed:

- The footer was rendered inside `<main>`, so it was not a contentinfo landmark at
  all and main contained content that is not main content. Moved outside `main`.
- The comparison chart's legend used the chart library's swatches, which reach the
  tree as two unnamed images. Replaced with a text legend: a colour dot marked
  `aria-hidden` plus the country name.

It is not a screen-reader session. There is no screen reader, audio or display
session on this host, so nothing here was heard by a person. The roadmap row says
"structural walkthrough, no screen reader" for that reason.

## 7. Keyboard and reduced motion

```
$ node scripts/kbd.mjs http://127.0.0.1:4173
== reduced motion: 20 reveal elements
  ok   no reveal element is hidden (hidden: 0)
  ok   reveal transitions are off (durations: 1e-06s)
== keyboard: first 14 stops
   a:Skip to content -> a:EcoVision -> a:Overview -> a:Trends -> a:Geography -> a:Model -> a:Reading -> a:Method -> a:Source repository -> button:Switch to dark theme -> a:Open the world map -> a:How the numbers are made -> button:India -> button:China
  ok   the skip link is the first stop
  ok   the brand link is reachable
  ok   the country control is reachable
  ok   the tab order reaches 14 distinct stops
  ok   the focused control shows a visible outline (solid 2px)
== dialog (390x844)
  ok   Enter on the menu button opens the section drawer
  ok   Escape closes it
failures: 0
```

## What this does not prove

- Nothing here is measured against the live URL: the frontend deploy is blocked.
- No load testing, no multi-user concurrency, no penetration test.
- The AI narrative path is untested end to end because the deployment has no `GEMINI_API_KEY`.
