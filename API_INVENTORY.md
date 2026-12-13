# API inventory — EcoVision

One row per user-facing capability. "Frontend" names the module that calls it. All endpoints were exercised against the running application, not inferred.

| Feature | Endpoint / provider | Backend implementation | Frontend | Validation | States | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Dataset index, indicators, models | `GET /api/meta` | `api.meta()` → `Dataset.meta()` | `api.getMeta` → `App` | n/a | loading skeleton, error + retry | PASS |
| Country series | `GET /api/series` | `Dataset.series()` | `api.getSeries` → `App`, `StatCards`, `TrendChart` | unknown country, 1–4 indicators, year bounds, start<end | loading, empty, error | PASS |
| Map cross-section | `GET /api/global` | `api.global_snapshot()` | `api.getGlobal` → `WorldMap` | indicator required, year bounded | loading, empty, error | PASS |
| Ranking | `GET /api/rank` | `api.rank()` | `api.getRank` → `RankingPanel` | indicator, year, continent, limit | loading, empty, error | PASS |
| Backtest + forecast | `POST /api/analyze` | `models.backtest()` | `api.postAnalyze` → `PredictionPanel` | algorithm in registry, horizon 1–20, min 8 observations | idle, fitting, error, metrics + caveats | PASS |
| Computed insights | `POST /api/insights` | `insights.compute()` | `api.postInsights` → `InsightsPanel` | country + indicators + range | loading, error | PASS |
| AI narrative | `POST /api/ai-summary` | Gemini via `config.GEMINI_API_KEY` | `api.postAiSummary` → `InsightsPanel` | body validation | "not configured" state, error | BLOCKED (no key) |
| Live air quality | `GET /api/live/air-quality` | `live.py` → Open-Meteo, 60-minute cache plus a last-good payload | `api.getLiveAirQuality` → `LivePanel` | country → centroid lookup | loading, live, stale (`stale: true` + reason), error | BLOCKED upstream (429 quota); stale fallback implemented |
| Exports | `GET /api/export/csv|json|png|pdf` | `exports.py` (pandas, matplotlib, reportlab) | `api.exportUrl` → `ExportBar` | same params as series | status line | PASS |

## Client behaviour

- Base URL: `VITE_API_BASE_URL`, empty means same-origin `/api` (Vite dev proxy).
- Timeout: 75 s per request with an `AbortError` mapped to a message that names the free instance.
- Retry: one retry, only for network-level failures (status 0). A 4xx is a real answer and is not retried.
- Slow notice: a request waiting more than 4 s raises a fixed banner with a live counter.
- Response typing: every response has a TypeScript interface in `src/types.ts`; unknown fields are ignored, missing optional fields are handled (`unit`, `unit_note`, `model_requirements`).

## Rate limits

Every `/api/*` request is counted per client address (the first `X-Forwarded-For`
entry, else the socket address) in a fixed 60-second window:

| Scope | Limit |
| --- | --- |
| Reads (`GET`) | 240 requests per minute |
| Writes (`POST`, `PUT`, `PATCH`, `DELETE`) | 30 requests per minute |

Successful responses carry `X-RateLimit-Limit`, `X-RateLimit-Remaining` and
`X-RateLimit-Window`. A refused request gets HTTP 429 with `Retry-After` and a
JSON body naming the limit. CORS preflights are not counted. The limits are
published by `/api/meta` under `rate_limit` and stated in the Method section of
the page, so a reader can check them without the source.

What this does not cover: the counters live inside the API process. They reset
when the service deploys and are not shared between instances, so the limit is
real for one instance and approximate if the service is scaled out. A shared
store would be needed for a global quota, and that is not in place.
