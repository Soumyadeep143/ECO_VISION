# Product requirements — EcoVision

## Target user

An analyst, student or engineer who needs a country-level environmental or economic series and has to defend the number: they need to know where it came from, what is missing, and how a projection was scored. Secondarily, a reviewer evaluating the work (recruiter, interviewer, colleague) who will check whether the interface claims things it cannot support.

## Problems

1. Country indicator series are usually published as spreadsheets with undocumented gaps and units.
2. Trend dashboards commonly interpolate missing years and present fitted values as predictions.
3. "AI summary" features often invent numbers that cannot be traced to the data.

## Primary workflows

| Workflow | Steps | Status |
| --- | --- | --- |
| Inspect a country | Pick a country and up to three indicators, set a year range, read the snapshot and the recorded series | Implemented |
| Compare countries | Choose an indicator and a year, read the choropleth and the ranked list, select a country from either | Implemented |
| Compare on one chart | Pick up to four countries for one indicator and read them on the dataset's own year axis, with gaps preserved and a CSV of exactly that view | Implemented (not yet deployed) |
| Inspect one country's whole record | Section 05 lists all 13 indicators for the selected country with latest, change, years recorded and the missing years named, plus CSV and chart downloads | Implemented (not yet deployed) |
| Share or save a view | The URL carries the whole selection and a copy control copies it; named views are stored in this browser only | Implemented (not yet deployed) |
| Backtest and project | Choose a model, a horizon and an indicator, run the backtest, read held-out metrics and the projection | Implemented |
| Read computed insights | Arithmetic observations per indicator for the selected range | Implemented |
| Export | CSV, JSON, PNG or PDF of the current selection, carrying provenance and caveats | Implemented |
| Check present-day air quality | Live Open-Meteo reading for the country centroid | Implemented |
| AI narrative | Optional prose summary of the computed figures | BLOCKED: no `GEMINI_API_KEY` |

## Existing capabilities (baseline that must not regress)

4,599 rows across 219 countries and 13 indicators, 1998–2018; five models with held-out scoring; four export formats; live air quality with an hourly cache; 37 backend tests; a 12-viewport browser harness with 12 workflows, an axe scan, an accessibility-tree walkthrough, a keyboard pass and a cross-endpoint consistency check.

## Acceptance criteria, mapped to the master directive's PROJECT 3

| Requirement | Where it is met | Status |
| --- | --- | --- |
| Dataset date ranges prominent | Hero eyebrow, snapshot heading, both year selectors | VERIFIED |
| Historical observations distinguished from forecasts | Hero note, model caption, forecast band label | VERIFIED |
| Source, methodology, units, missing-data handling inspectable | Method card, `/api/meta` provenance and quality block, per-column World Bank spot check | IMPLEMENTING: the file's origin is unverified and says so |
| Insufficient data shown as insufficient | Stat card under 3 observations, comparison table flag, API refuses a model under 8 | VERIFIED |
| Model limitations and backtest methodology explained | "How this backtest works" disclosure in the model panel | VERIFIED |
| No implication that history is current | Live card labelled present-day and separated from the dataset | VERIFIED |
| Every displayed metric traced to the dataset or API | Harness asserts hero counters, stat card and ranking against the API; consistency script asserts compare against series | VERIFIED |
| Never extrapolate a missing year and label it observed | No interpolation anywhere; flagged columns refuse trend lines; the file's zero-missing-cells fact is stated so completeness is not mistaken for coverage | VERIFIED in the pipeline, and now stated about the data |

## Missing capabilities

- Units: the source file documents none, so none are shown. The product states this instead of guessing.
- Rate limiting on the public API.
- Multi-year comparison across more than one country on the same chart.
- Saved views or sharing a specific selection by URL (the selection is in memory only).

## Requirements

- API: no database is required; the dataset is immutable and shipped with the image. A future multi-dataset version would need one.
- Security and privacy: no accounts, no personal data, no cookies, no analytics, no third-party trackers. Images are served from the same origin.
- Deployment: Vercel for the static frontend, Render for the Python API, both from Git.

## Acceptance criteria

1. Every number on screen traces to an API response, asserted in the harness.
2. Missing data is shown as missing, never interpolated.
3. A projection is labelled as one, adjacent to the chart that draws it.
4. Twelve viewports render with no overflow, no invisible sections, no console errors.
5. Lighthouse mobile ≥ 90 performance, ≥ 95 accessibility, best practices and SEO; measured, not asserted.
6. The deployed build equals the tested commit.
