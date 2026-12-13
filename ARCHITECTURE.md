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

## Failure modes

| Failure | Behaviour |
| --- | --- |
| API asleep (free instance) | After 4 s a banner names the free instance, shows elapsed seconds, and the request continues to a 75 s timeout |
| API unreachable | Error state per panel with a retry; the rest of the page still renders |
| Upstream air quality down | That panel shows an error and says the rest of the dashboard is unaffected; nothing is estimated in its place |
| Country not on the 110m basemap | Counted and reported in the map footnote, selectable from search or ranking |
| Series with almost no data | Stat card refuses a trend line below three observations and says why; the API refuses a model below eight |
