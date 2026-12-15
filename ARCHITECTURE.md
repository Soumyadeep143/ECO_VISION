# Architecture — EcoVision

## Shape

```
browser ── React SPA (Vercel, static)
   │  fetch, 75s timeout, one retry on network failure
   ▼
Flask API (Render, gunicorn)
   ├── Dataset  : pandas frame loaded once from the bundled CSV (immutable)
   ├── models   : scikit-learn, holdout backtest then refit
   ├── insights : arithmetic over the selected rows
   ├── exports  : pandas / matplotlib / reportlab, generated per request
   └── live     : Open-Meteo, 15-minute in-process cache
```

No database. The dataset is a file inside the image, which makes the API stateless apart from the live cache; a restart costs one cold start and nothing else.

## Backend

- `ecovision/__init__.py` — application factory, CORS headers, JSON error handlers, SPA fallback that excludes `/api`.
- `api.py` — blueprint, validation helpers, one handler per route.
- `data.py` — CSV load, indicator registry, provenance, series and cross-section queries.
- `models.py` — model registry, holdout split, metrics, forecast interval.
- `insights.py`, `exports.py`, `live.py`, `config.py`.

Errors are JSON with `error`, `field`, `status`. Validation rejects: more than four indicators, unknown country, out-of-range years, `start >= end`, unknown algorithm, horizon outside 1–20, and fewer than eight observations for a model.

## Frontend

- Single route; sections are anchors (`#overview`, `#trend`, `#geography`, `#model`, `#reading`, `#method`).
- State lives in `App.tsx`; each panel owns its own fetch state. No global store is warranted at this size.
- `api.ts` is the only place that knows the base URL, timeout, retry and slow-request signalling.
- Heavy libraries are split and mounted on approach: recharts (trend, model) and d3-geo + topojson (map) load when their section nears the viewport, with height-matched skeletons so nothing shifts.
- Design tokens in `styles/tokens.css` (light and dark), layout in `styles/app.css`, mobile-first with breakpoints at 480, 560, 640, 900, 1080, 1200, 1600.
- Fonts are self-hosted woff2, preloaded; the display serif uses `font-display: optional` so a late font cannot reflow a headline.

## Provider router

`backend/ecovision/llm.py` is the only place that talks to a model provider. It
holds an ordered chain, Gemini then Groq, built from whichever keys are
configured. Per request:

- A healthy provider answers and the response records which one, with the model.
- A provider-owned failure (401, 403, 429, 5xx, timeout, transport error, an
  unparseable body) moves to the next provider and is recorded with its error.
- A failure we caused (any other 4xx) stops the chain, because resending a
  malformed request elsewhere would hide our own bug.
- A failed provider sits at the back of the chain for a 120-second cooldown, so
  the next request does not wait on it. A quota window resets; the cooldown is
  not a permanent disqualification.
- If every provider fails, `/api/ai-summary` answers 502 with each provider's
  error attached. Nothing returns a canned narrative.
- `/api/meta` reports `ai.provider`, `ai.model` and `ai.chain` with each
  provider's health and last error, so the panel shows what actually answered.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| API asleep (free instance) | After 4 s a banner names the free instance, shows elapsed seconds, and the request continues to a 75 s timeout |
| API unreachable | Error state per panel with a retry; the rest of the page still renders |
| Upstream air quality down | That panel shows an error and says the rest of the dashboard is unaffected; nothing is estimated in its place |
| Country not on the 110m basemap | Counted and reported in the map footnote, selectable from search or ranking |
| Series with almost no data | Stat card refuses a trend line below three observations and says why; the API refuses a model below eight |

## What changed on 14 December 2026

- `GET /api/country/<name>` serves one country's whole record in a single request
  (every indicator with observations, years available, coverage, the missing
  years named individually, first/latest/change), so the detail view is one call
  instead of four batched series requests. `Dataset.country_profile` computes it.
- `Dataset.quality` is computed once at load and published in `/api/meta`: empty
  cells, total cells, and per indicator the distinct-value ratio, countries with
  history, countries constant, a verdict and the reason. The threshold is stated,
  not judged per case.
- The trend chart refuses a line for a flagged column: those series render as
  recorded points with the reason under the chart, because a line through a
  column where most countries never vary is an artefact of the file.
- `DataCaveat` renders one line beside the charts from `/api/meta`, so the
  caveat cannot drift from the data: no missing cells in the source file, origin
  unverified.
- Saved views are client-side only: a versioned `localStorage` key holding a name
  and a URL search string, validated on read because storage on a shared origin
  is untrusted input. No accounts, no server storage.
- `scripts/consistency.mjs` asserts `/api/compare` against `/api/series` across
  1,092 country-year values and asserts the export bytes (PNG magic and length,
  CSV header, no duplicated charset).
