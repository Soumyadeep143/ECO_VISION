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

No accounts, no cookies, no personal data. Client-side storage holds the theme
preference and, since 14 December 2026, named saved views: a name and a URL query
string, nothing else, stored under `ecovision-views-v1` and validated on read
(entries must carry a name, a search string starting with `?`, and a timestamp;
anything else is dropped rather than repaired). There is no server-side storage
of any user data. The API logs nothing beyond the host's request logs.

## Rate limiting (in place since 14 December 2026)

Every `/api/*` request is counted per client address in a fixed 60-second window:
240 reads per minute, 30 writes per minute, `429` with `Retry-After` past that,
`X-RateLimit-*` on every response, CORS preflights uncounted. The limits are
published in `/api/meta` and stated on the page.

Not covered: the counters live in the API process. They reset on deploy and are
not shared between instances, so this is a real limit for one instance rather
than a global quota. A shared store would be needed for that.

## Recommended before wider exposure

1. Set `ALLOWED_ORIGINS` to the production origin once any credential-bearing
   feature is added; today the API is credential-free and public by design.
2. Add a dependency scan to CI once the workflow can be installed (it is blocked
   on a token scope, see `ci/README.md`).
3. Move the rate-limit counters to a shared store if the service is ever scaled
   past one instance.
