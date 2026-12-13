# Roadmap — EcoVision

Status vocabulary: NOT STARTED, AUDITING, IMPLEMENTING, TESTING, BLOCKED, VERIFIED.

## P0 — correctness and honesty

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Dataset date range prominent; historical vs forecast distinguished | IMPLEMENTING | Hero states 1998–2018 and that nothing after it is observed; the model chart caption names the last observed year and labels the rest a projection |
| 2 | Source, methodology, units, missing-data handling inspectable | IMPLEMENTING | Method section reads `/api/meta`; units are `null` with a note because the file documents none |
| 3 | Insufficient data shown instead of a misleading chart | VERIFIED | Stat card refuses a trend line below 3 observations; API refuses a model below 8 |
| 4 | Backtest methodology and model limits explained | VERIFIED | Method lists models, extrapolation capability and threshold; model panel carries API caveats |
| 5 | Never imply historical data is current condition | VERIFIED | Live card labelled present-day; dataset labelled historical in hero, method, footer |
| 6 | Every displayed metric traces to the dataset or API | VERIFIED | Harness asserts hero counters vs `/api/meta` and the stat card vs `/api/series` |
| 7 | Twelve viewports, no overflow, no invisible sections | VERIFIED (local build) | 12/12 in `docs/qa/report.json`; re-run against the live URL once deployed |
| 8 | Frontend deployed with the above | BLOCKED (verified cause: Vercel account build rate limit) | The deployment list was never a health check. The commit status on each pushed SHA is: `eefffb7`, `6c86701` and `7f18d40` all read context `Vercel`, state `failure`, "Deployment rate limited - retry in 24 hours", target `https://vercel.com/soumyadeep143s-projects?upgradeToPro=build-rate-limit`. `765eb01` reads `success` and did deploy (01:47 IST), and the live bundle is byte-identical to the local build of that commit. The webhook fires and Vercel refuses to build; a refused build creates no deployment record at all, which is why it looked like a dead git link. A slot frees occasionally, so each real commit is a free chance at one; refused pushes cost nothing. Live site is therefore three commits behind HEAD. |

## P1 — product quality

| # | Item | Status |
| --- | --- | --- |
| 1 | Rate limiting on the public API | VERIFIED (in-process) | 240 requests/min per client, 30/min for model requests, 429 with Retry-After and X-RateLimit-* headers; 7 new tests. Limits are published in `/api/meta` and stated on the page. Not covered: counters live in one process, so they reset on deploy and are per-instance rather than global. |
| 2 | Shareable URL that encodes the current selection | VERIFIED | country, indicators, year range, compared countries and compared indicator are read from the query string and written back with replaceState; unknown values are dropped against `/api/meta`; harness step opens a shared link and checks the heading, the cards, the chips and that a change reaches the address bar. |
| 3 | Multi-country comparison on one chart | VERIFIED (local build) | `/api/compare` and `/api/export/compare` behind it; 5 new backend tests (24 passing); harness step adds a third country, switches the indicator and checks the export link. Not on the live URL yet. |
| 4 | Accessibility audit with a screen reader, not only Lighthouse | STRUCTURAL WALKTHROUGH (no screen reader) | `scripts/atree.mjs` reads the browser accessibility tree at 390 and 1366: landmarks, heading order, every control name, unnamed images, reading order against visual order, live regions. Found and fixed two real defects (footer outside `<main>`, unnamed chart legend swatches). Still not done: a person with a screen reader, because no screen reader or audio exists on this host. |
| 5 | CI job running pytest + the Playwright harness on every push | BLOCKED (credential scope) | Workflow written and committed as `ci/ci.yml` with `ci/README.md`: pytest in one job, and build + layout/workflow harness + axe + accessibility tree + keyboard checks in the other, uploading the evidence. Cannot be installed under `.github/workflows/` because the push token has no `workflow` scope and GitHub rejects the whole push. Every command in it passes locally on this commit. |

## P2 — scope beyond the current product

| # | Item | Status |
| --- | --- | --- |
| 1 | Additional datasets with per-dataset provenance and units | NOT STARTED |
| 2 | User accounts and saved views (would need a database and auth) | NOT STARTED |
| 3 | Time-series anomaly detection with stated false-positive rates | NOT STARTED |

## Operational lessons

- The deployment list is not a health check; the commit status on the pushed SHA is.
  A refused build leaves no deployment record, so an empty list looks identical to a
  broken integration.
- A section-scoped screenshot makes Chromium paint fixed and sticky elements at their
  document offset, which invents visual defects that do not exist on the page.
- A measurement is only as good as its instrument: an ad-hoc overflow probe without
  mobile emulation reported 168px of overflow the harness disproved at the same width.
- A hard-coded height outlives the layout it was written for; the indicator card
  carried a 223px reservation long after its three-row chip block stopped existing.
