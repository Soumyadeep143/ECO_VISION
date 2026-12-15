# PRODUCT_READINESS: EcoVision

Measured on 15 December 2026 between 15:56 and 16:25 IST against PART 10 of the master engineering directive (re-issued that day at 15:56 IST). This file did not exist in the repository before this audit. Every number in it came from an HTTP call to the deployed service or from reading the code at the commit below. No claim is copied from a README.

| Project | P0 | P1 | P2 | API | Security | Responsive | Tests | Deployment |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EcoVision | TESTING | TESTING | AUDITING | TESTING | AUDITING | TESTING | TESTING | TESTING |

**Largest gap.** The bundled dataset carries no source, publisher or licence metadata and the live `/api/meta` says so, so provenance for the core data is unverifiable by design.

## P0 walk

6 of 7 P0 items measured as working. Not verified in this audit: Historical observations distinguished from forecasts.

| P0 item | Status | Evidence measured 15 Dec 2026 |
| --- | --- | --- |
| Dataset date ranges prominent | VERIFIED | `/api/meta` 200 with years and `dataset.coverage` "1998-2018, 219 countries" |
| Historical observations distinguished from forecasts | TESTING | `types.ts` separates observed and forecast series and `PredictionPanel` carries the backtest caveat; the rendered page was not re-read |
| Source, methodology, units and missing-data handling inspectable | VERIFIED | `/api/meta` 200 carries per-indicator unit and unit_note; `dataset.note` states the file has no source, publisher or licence metadata and the dashboard presents values as-is |
| Insufficient data shown as such | VERIFIED | `missing_years` and `no_missing_values` in the payload; `TrendChart` prints "no data" for a null value |
| Model limitations and backtest methodology explained | VERIFIED | `/api/meta` models carry r2 and model_requirements; `PredictionPanel` states the backtest caveat |
| No implication that history is current | VERIFIED | `DataCaveat` states the origin is unverified and the series ends in 2018 |
| All displayed metrics from the dataset or API | VERIFIED | `/api/series`, `/api/rank`, `/api/global`, `/api/export/csv` all answered 200 with provenance blocks; the live air-quality panel returned `available:false` with the upstream 429 reason instead of a number |

## API, measured against the deployment

Base URL `https://ecovision-api-kur0.onrender.com`. 12 routes inventoried, 10 VERIFIED, 0 auth enforced, 2 validates input, 0 broken, 0 not probed. Route list read from the repository route decorators.

| Method | Path | Status | Evidence (15 Dec 2026) |
| --- | --- | --- | --- |
| GET | `/api/health` | VERIFIED | HTTP 200, 0.1s, json:status,service,version,time,dataset |
| GET | `/api/meta` | VERIFIED | HTTP 200, 0.2s, json:countries,continents,indicators,years,dataset |
| GET | `/api/series` | VERIFIED | HTTP 200, 0.2s, json:country,continent,years,series,counts |
| GET | `/api/rank` | VERIFIED | HTTP 200, 0.2s, json:indicator,year,continent,order,total |
| GET | `/api/global` | VERIFIED | HTTP 200, 0.4s, json:indicator,year,rows,missing,value_range |
| GET | `/api/compare` | VERIFIED (validates input) | HTTP 400, 0.1s, json:error,status |
| GET | `/api/export/csv` | VERIFIED | HTTP 200, 0.1s, text:year,co2_pcap_cons 1998,0.799 1999,0.863 2000,0.85 |
| GET | `/api/export/json` | VERIFIED | HTTP 200, 0.4s, json:generated_at,country,indicators,series,computed_in |
| GET | `/api/export/png` | VERIFIED | HTTP 200, 4.2s, text:PNG  IHDRJH:tEXtSoftware |
| GET | `/api/export/pdf` | VERIFIED | HTTP 200, 4.3s, text:%PDF-1.4 % ReportLab Generated PDF document (o |
| GET | `/api/live/air-quality` | VERIFIED (validates input) | HTTP 400, 0.2s, json:error,status |
| GET | `/api/country/{name}` | VERIFIED | HTTP 200, 4.3s, json:country,continent,years,indicators,provenance |

## Deployment

| Item | Value |
| --- | --- |
| Public URL | https://ecovision-soumyadeep.vercel.app |
| API | `https://ecovision-api-kur0.onrender.com` |
| Repository main HEAD | `d99f198e` |
| Live frontend bundle | `index-D07dlDV5.js` |
| Live API identity | version 2.2.0, dataset 1998-2018 across 219 countries |
| Provably serving main | no |

## The eight PART 10 documents

| Document | Lines | Note |
| --- | --- | --- |
| `PRODUCT_REQUIREMENTS.md` | 65 | present |
| `ARCHITECTURE.md` | 69 | present |
| `API_INVENTORY.md` | 90 | present |
| `SECURITY_REVIEW.md` | 109 | present |
| `RESPONSIVE_TEST_REPORT.md` | 58 | thin, reviewed only |
| `TEST_REPORT.md` | 195 | present |
| `DEPLOYMENT_REPORT.md` | 208 | present |
| `ROADMAP.md` | 111 | present |

## What this file does not claim

- The test suite was not re-run here. Test numbers in `TEST_REPORT.md` are that report's own run and are not reproduced above.
- The twelve-viewport matrix was not re-run here. `RESPONSIVE_TEST_REPORT.md` records it; this audit did not reproduce it.
- No security test was performed. The Security cell is AUDITING because a review exists and no penetration test or dependency audit was reproduced.
- No production write was made and nothing was deleted, migrated or purchased.
