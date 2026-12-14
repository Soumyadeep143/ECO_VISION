# Production audit — EcoVision

Audited 13 December 2026 against commit `2e617f4`. Tags: PASS, FAIL, MISSING, BLOCKED, NOT APPLICABLE.

## Stack

| Layer | What it is | Tag |
| --- | --- | --- |
| Frontend | React 18 + TypeScript, Vite 5, single route (no router), CSS custom properties, recharts, d3-geo + topojson | PASS |
| Backend | Flask 3 application factory, blueprint mounted at `/api`, gunicorn in production | PASS |
| Data store | One CSV shipped inside the API image (4,599 rows, 219 countries, 13 indicators, 1998–2018). No database. | PASS (by design) |
| External APIs | Open-Meteo air quality (live, no key). Google Gemini (optional, key absent on this deployment). | PASS / BLOCKED (Gemini) |
| Auth | None. The API is public, read-only and credential-free. | NOT APPLICABLE |
| Background jobs | None. Exports are generated per request; live readings are cached in process for 15 minutes. | NOT APPLICABLE |
| Deployment | Vercel (frontend, Git-linked), Render (API, Docker, Git-linked) | PASS / BLOCKED (frontend deploy, see below) |
| Tests | 18 pytest tests, 1 Playwright harness (12 viewports, 9 workflows) | PASS |

## Routes, verified by enumerating the running app

```
GET  /api/health              GET  /api/meta
GET  /api/series              GET  /api/global
GET  /api/rank                GET  /api/live/air-quality
POST /api/analyze             POST /api/insights
POST /api/ai-summary          GET  /api/export/csv|json|png|pdf
GET  /                        GET  /<path:path>   (SPA fallback, /api excluded)
```

Every route above was called during this work. A button in the UI plus a function in `api.ts` was not treated as evidence that an endpoint exists.

## Findings

| Area | Finding | Tag |
| --- | --- | --- |
| Data provenance | The CSV carries no source, publisher or licence metadata. The UI says so rather than attributing the numbers to an agency. | PASS (limitation stated) |
| Units | No column documents a unit. `/api/meta` returns `unit: null` and a `unit_note` per indicator; stat cards print the note. | PASS |
| Version strings | `/api/meta` reported 2.0.0 while `/api/health` reported 2.0.1. Both now read `config.APP_VERSION` (2.1.0). | PASS (fixed) |
| Request validation | Indicator count (max 4), unknown country, start/end bounds, non-numeric years and start>end are all rejected with a JSON error. | PASS |
| Error handling | Every failure returns JSON with `error`, `field`, `status`. The UI has explicit loading, empty and error states per panel. | PASS |
| Timeouts | The API has none on its outbound live call beyond `LIVE_HTTP_TIMEOUT` (8s). The client times out at 75s and retries once on a network failure. | PASS |
| Rate limiting | Fixed 60-second window per client address (first `X-Forwarded-For` entry): 240 requests/min for reads, 30/min for POST, 429 with `Retry-After` past that, `X-RateLimit-*` on every response, preflights uncounted. Published in `/api/meta` and stated in the Method section. Limitation: counters live in one process, so they reset on deploy and are per-instance rather than a global quota. | PASS (in-process) |
| CORS | `ALLOWED_ORIGINS` defaults to `*`; this is documented as deliberate for a credential-free public API. | PASS (documented) |
| Cold start | The Render free instance sleeps after 15 minutes and takes about a minute to wake. The UI names this after 4 seconds with a live counter. | PASS |
| Entry animations | Sections were painted at `opacity: 0` until an IntersectionObserver fired, so a full-page capture at 1024×768 showed reserved blank space. Fixed: the entrance animation moves the element and never hides it. | PASS (fixed, `06f098f`) |
| Responsive | 12 viewports, 0 px horizontal overflow, 0 hidden sections, 0 console errors, 0 broken images. | PASS |
| Accessibility | Lighthouse accessibility 100 and axe (full WCAG A/AA) 0 violations at 390 and 1366 - audit outcomes, not timing measurements. An accessibility-tree walkthrough (`scripts/atree.mjs`) passes at both viewports and found two real defects now fixed: the footer sat inside `<main>` so it was not a contentinfo landmark, and the chart legend reached the tree as two unnamed images. Still not done: a person with a screen reader. | PASS (no screen-reader session) |
| SEO | `/robots.txt` was answered by the SPA fallback (invalid). Real `robots.txt` and `sitemap.xml` added. Lighthouse SEO 100 on the clean alias; the team-generated `*.vercel.app` domains carry `x-robots-tag: noindex`, so canonical and sitemap URLs name the alias. | PASS (fixed) |
| Map boundaries | Natural Earth 1:110m admin-0 via `world-atlas` 2.0.2, de-facto representation (effective control, not official claims). Verified by point-in-polygon on the shipped geometry: Srinagar and Leh fall inside India, Aksai Chin inside China, Gilgit and Muzaffarabad inside Pakistan. The map states the source and the representation in a footnote, and the Method section repeats it, so the map is a locator rather than an authority on borders. Hand-editing geometry to match one country's official depiction was rejected: it would be less accurate and would take a side. | PASS (disclosed) |
| Performance figures | LCP, TBT and the Lighthouse Performance score were recorded on a single-CPU sandbox (nproc 1, load around 1.7, software WebGL through SwiftShader). The same unchanged URL produced TBT 17,610 ms in one run and 148 ms in another, so those absolutes are indicative only and are not reproducible. Same-host before/after pairs stay valid; a single absolute figure does not. | INDICATIVE |
| Frontend deployment | The live site serves `765eb01`, verified byte for byte. Later commits are refused by Vercel's account build rate limit, proven from the commit status on the pushed SHA ("Deployment rate limited - retry in 24 hours", target `upgradeToPro=build-rate-limit`), not from the deployment list, which shows nothing for a refused build. | BLOCKED (account build rate limit) |
| Gemini narrative | No `GEMINI_API_KEY` on the deployment, so the panel says it is not configured and produces nothing. | BLOCKED (needs a key) |
| Live air quality | On 13 December at 20:03 IST the deployed API returned `air-quality-api.open-meteo.com returned HTTP 429 (Daily API request limit exceeded. Please try again tomorrow.)` for every country. The call works from a different network, so the quota is tied to the Render egress IP, not to the request. The API now reports the provider's own reason instead of a bare `HTTPError`, the cache matches the upstream hourly refresh (3600 s), and the panel labels the failure `Upstream unavailable` rather than `Live`. When a country has a last good payload the API serves it with `stale: true`, its original `observed_at` and the upstream reason, and the panel shows a Stale badge with the observation time. Limitation: the last-good payload lives in process memory, so a restart during an outage starts with nothing to serve. | BLOCKED (upstream quota) |
| Authentication / multi-user | Not a requirement for a public reference dashboard. | NOT APPLICABLE |

## Traceability

Every displayed number was traced: hero counts are asserted against `/api/meta` on each harness run; the first stat card is asserted against `/api/series`' last recorded value; the map, ranking and chart consume `/api/global`, `/api/rank` and `/api/series` with no client-side arithmetic beyond formatting.
