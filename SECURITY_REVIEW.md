# Security review — EcoVision

Scope: the application as deployed on 13 December 2026 (frontend `2e617f4` locally, API 2.1.0 live). This is a code and configuration review. **No penetration test was performed and none is claimed.**

## Surface

| Surface | Exposure | Notes |
| --- | --- | --- |
| Public API | Read-only JSON, no credentials | Anyone can call it; there is no user data behind it |
| Exports | Server-side file generation from query parameters | Parameter validation applies; no filesystem paths from input |
| Live air quality | Outbound HTTPS to Open-Meteo | Fixed host, 8 s timeout, 15-minute cache |
| Gemini narrative | Outbound HTTPS, only when a key is configured | Sends the selected series and computed figures only |

## Findings

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | No rate limiting: `/api/export/pdf` and `/api/analyze` can be driven in a loop by one client | Medium | MISSING — needs a limiter (per-IP token bucket) before any public launch beyond a portfolio |
| 2 | CORS defaults to `*` | Low | Deliberate and documented: the API carries no cookies, no auth and no user data. Narrow with `ALLOWED_ORIGINS` if that changes |
| 3 | No authentication | Informational | By design; there is nothing to protect |
| 4 | CSV export writes dataset values verbatim | Low | Values are numeric and country names come from the dataset; a spreadsheet formula cannot originate from user input |
| 5 | AI narrative text is rendered as text, never as HTML | Pass | React escapes; no `dangerouslySetInnerHTML` anywhere in the codebase |
| 6 | Secrets | Pass | `GEMINI_API_KEY` is server-side only and never referenced in the frontend bundle; no secret is committed |
| 7 | Dependencies | Pass | Flask/pandas/scikit-learn pinned to major ranges; frontend dependencies locked by `package-lock.json`; no known-vulnerable version flagged by the build |
| 8 | Error messages | Pass | Validation errors name the field and the problem; stack traces are not returned |
| 9 | Third-party content | Pass | Fonts are self-hosted; no analytics, no trackers, no third-party scripts |
| 10 | Images | Pass | Served from the same origin, no hotlinking, credits recorded in the UI |

## Privacy

No accounts, no cookies, no personal data, no client-side storage beyond the theme preference in `localStorage`. The API logs nothing beyond the host's request logs.

## Recommended before wider exposure

1. Rate limit the public API, especially the export and analyze routes.
2. Set `ALLOWED_ORIGINS` to the production origin once any credential-bearing feature is added.
3. Add a dependency scan to CI.
