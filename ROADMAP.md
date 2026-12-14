# Roadmap — EcoVision

Status vocabulary, as the master directive defines it: NOT STARTED, AUDITING,
IMPLEMENTING, TESTING, BLOCKED, VERIFIED. A project only reaches VERIFIED when
core functionality works, the required APIs work, real data is used properly,
mobile/tablet/desktop tests pass, critical workflows pass, security checks are
done, the production build succeeds, the public deployment is verified and the
documentation is accurate.

## Readiness

| Project | P0 | P1 | P2 | API | Security | Responsive | Tests | Deployment |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EcoVision | VERIFIED for 6 of 7, IMPLEMENTING overall (#3: origin unverified) | VERIFIED for 10 of 11, IMPLEMENTING overall (#11 source metadata needs a sourced dataset) | NOT STARTED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED (`5ade3be`, deployment `dpl_JB73EXE65qPxK3p2Xh8YUPxemyXM`, READY 11:02:58 IST, verified by content marker and live probe) |

Deployment reached VERIFIED at 09:18:39 IST on 14 December 2026. Six attempts
were needed: five were refused by Vercel's account-level build rate limit
(`payment_required`, "more than 100, code: api-deployments-free-per-day"), and a
refused attempt creates no deployment record at all, which is why it looked like a
dead git link for most of a night. The proof is a content marker rather than a
hash: the live map chunk contains "hatched", "Natural Earth" and "competing
claims", strings that exist only from `989b705` onward, and `GET /health` answers
200 with JSON, which only exists from `fc63b71`. A local build compared to a
served file is not evidence here: rebuilding one commit twice gives different
bytes.

## P0 — correctness and honesty

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Dataset date range prominent | VERIFIED | Hero eyebrow reads `ENVIRONMENTAL INTELLIGENCE · 1998–2018`; the snapshot heading carries the selected range (`India, 1998–2018`); both year selectors are bounded by the dataset |
| 2 | Historical observations distinguished from forecasts | VERIFIED | Hero note "Historical observations only. The dataset ends at 2018…"; model caption names the last observed year and labels everything right of it a projection; forecast band labelled uncertainty |
| 3 | Source, methodology, units, missing-data handling inspectable | IMPLEMENTING | Method reads `/api/meta`; provenance names the file, coverage and row count; units are `null` with a statement that the source documents none. Columns were spot checked against the World Bank Indicators API on 2026-12-14: `life_expectancy` matches SP.DYN.LE00.IN and `trade_percent_gdp` matches NE.TRD.GNFS.ZS, so both are attributed; `gdp_per_capita` and `services` do not match their candidate series and are flagged instead. The file carries no publisher or licence and contains **zero missing cells out of 59,787**, which means any completion happened before it arrived; the page says so. Gap: an unverified whole-file origin cannot be closed by documentation |
| 4 | Insufficient data shown as insufficient | VERIFIED | Stat card refuses a trend line below 3 observations; comparison table flags "too few for a trend"; API refuses a model below 8 observations |
| 5 | Model limitations and backtest methodology explained | VERIFIED | New "How this backtest works" disclosure in the model panel states the hold-out rule (larger of 3 years and 20%, at least 5 kept for training), that scoring happens only on unseen years, what R²/MAE/RMSE/MAPE mean, that the forecast band is ±1.96 × held-out RMSE, and why the API refuses fewer than 8 observations; API caveats render verbatim |
| 6 | No implication that historical data is current | VERIFIED | Live air-quality card is labelled present-day and separate from the dataset; dataset labelled historical in hero, method and footer |
| 7 | Every displayed metric verified to come from the dataset or API | VERIFIED | Harness asserts hero counters vs `/api/meta`, the stat card vs `/api/series`, and now the ranking table's top row and total vs `/api/rank`; `scripts/consistency.mjs` asserts `/api/compare` and `/api/series` agree across 1,092 country-year values |

## P1 — a useful real-world product

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Country comparison | VERIFIED | `/api/compare` + comparison panel, up to four countries on the dataset's shared year axis, gaps preserved; harness adds a third country and checks the export link |
| 2 | Indicator comparison | VERIFIED | Up to three indicators on the trend panel; the comparison panel compares any indicator across countries; both read the same series API |
| 3 | Multi-year trend exploration | VERIFIED | Trend chart with per-indicator series, gaps drawn as gaps, year range controls |
| 4 | Custom date range within available data | VERIFIED | Year selectors bounded by `/api/meta` years, encoded in the URL, clamped on load |
| 5 | Download filtered datasets | VERIFIED | `/api/export/csv`, `/api/export/pdf` and `/api/export/compare`; the comparison panel's CSV carries exactly the countries and indicator on screen |
| 6 | Export charts and reports | VERIFIED | CSV, JSON, PNG and PDF all serve the current selection and are wired in the UI. The bytes are asserted rather than the status code: the PNG is checked for its magic number and length, the CSV for its header, and the check caught a duplicated charset on its first run. A flagged column exports as recorded points with the reason printed on the chart, so a downloaded PDF cannot contradict the screen |
| 7 | Save analytical views | VERIFIED | The URL carries and restores the whole selection with a copy-link control, and named views are stored in this browser only under a versioned localStorage key, validated on read, capped at 20, with the per-device limitation stated in the feature. There are no accounts, so this is deliberately not a synced artefact |
| 8 | Country and indicator detail pages | VERIFIED | Section 05 shows one country's whole record from a single `GET /api/country/<name>`: every indicator with latest, change, years recorded and the missing years named, flagged columns marked, plus CSV and chart downloads. The selection is deep-linkable through the same URL state, and the endpoint's invariant (observations + missing years = years available) is asserted in the tests. A separate route per indicator is not built; the trend and comparison panels cover that view |
| 9 | Geographic comparison | VERIFIED | World map with a year control, the ranking table beside it, a continent filter, and the comparison countries drawn with a dashed outline and named in the map footnote, so the map and the comparison panel agree about what is being compared. Side-by-side map panes are not built; the comparison itself lives on the chart |
| 10 | Better data-quality information | VERIFIED | Per-indicator quality is computed from the loaded frame and published in `/api/meta`: distinct-value ratio, countries with history, countries reporting one value across every year, a verdict, and the reason. Two columns are flagged and marked in the indicator list with a visible marker and an accessible explanation: `gdp_per_capita` (102 of 219 countries constant) and `pv_est` (76 of 219). The page states that the file has no missing cells, so gaps never appear with this data and the distinction between observed and completed values cannot be made from it |
| 11 | Source-level metadata | IMPLEMENTING | Two columns are attributed to named World Bank series because they match to four significant figures; two are flagged as not matching. The whole-file origin is unverified and stated as such, with the check date and method in `/api/meta` and on the page. Closing this needs a sourced dataset with a publisher, licence and retrieval date |
| 12 | Rate limiting on the public API | VERIFIED | 240 requests/min per client, 30/min for model requests, 429 with `Retry-After`, limits published in `/api/meta` and stated on the page. Not covered: counters live in one process, so they reset on deploy and are per-instance |
| 13 | Accessibility audit with a screen reader | STRUCTURAL WALKTHROUGH (no screen reader) | `scripts/atree.mjs` reads the browser accessibility tree at 390 and 1366: landmarks, heading order, control names, unnamed images, reading order, live regions. Found and fixed two real defects (footer inside `<main>`, unnamed legend swatches). A person with a screen reader has still not done this |
| 14 | CI on every push | BLOCKED (credential scope) | Workflow committed as `ci/ci.yml` with `ci/README.md`; every command in it passes locally; cannot be installed under `.github/workflows/` because the push token lacks the `workflow` scope |

## P2 — beyond the current product

| # | Item | Status | Note |
| --- | --- | --- | --- |
| 1 | Configurable data-provider integrations for newer datasets | NOT STARTED | Needs a sourced dataset and a provider contract before any code |
| 2 | Scheduled dataset ingestion | NOT STARTED | Depends on 1 |
| 3 | Dataset version history | NOT STARTED | Depends on 1 |
| 4 | Change detection when new data arrives | NOT STARTED | Depends on 1 and 3 |
| 5 | Optional external data-source comparison | NOT STARTED | The live air-quality reading is the only external source today, and it is a grid point, not a dataset |
| 6 | Reproducible analytical reports | NOT STARTED | The PDF export is a snapshot of one selection, not a reproducible report with its inputs recorded |
| 7 | Documented public API for developers | IMPLEMENTING | `API_INVENTORY.md` documents every route, parameters, error shapes and rate limits; no OpenAPI document or versioned client yet |

## Open decision: map boundaries

The basemap is Natural Earth's de-facto admin-0, which draws Aksai Chin under
China and the Pakistan-administered areas under Pakistan. The map and Method now
state the source and the representation. Two alternatives were priced, measured
and written up in `docs/map-boundaries-options.md`: switching to Natural Earth's
de-jure set costs 8x the bytes and was measured to produce the same claimant
assignment, so it does not fix the depiction; overlaying the disputed-areas layer
in a neutral treatment costs about 64 kB gzipped and asserts nothing about who is
right. Recommended: the neutral overlay, if the owner wants the map to stop
making a claim. Not implemented pending that decision.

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
- Absolute performance figures from a single-CPU host with software WebGL are
  indicative only. Same-host before/after pairs survive; single absolutes do not.

## Verified against the production artifact, 14 December 2026

`vercel build --prod` from the repository root (the artifact that would ship,
bundle `assets/index-Ca2RpZVs.js`), served locally and exercised rather than a
dev server:

- 12/12 viewports: 0 px horizontal overflow, 0 sections hidden before scroll, 0
  console errors, 0 broken images.
- 12/12 workflows, including the comparison panel, the shared link, the ranking
  against `/api/rank`, and the stale air-quality panel labelling itself.
- axe full WCAG A/AA: 0 serious or critical violations at 390 and 1366.
- Accessibility tree: no failures at 390 and 1366.
- Artifact credential scan: 35 files, 0 filePathMap, 0 env-shaped, 0
  credential-shaped, PASS, with the scan's own self-test at 10 of 10 patterns.

Not deployed. The live site is still `765eb01`.
