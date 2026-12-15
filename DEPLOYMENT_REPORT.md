# Deployment report — EcoVision

> The sections from here to "What the live URL does not yet have" record the state
> on 13 December 2026. They are kept as the history of that night; the status
> section near the end of this file supersedes every live-version claim in them.

## Where it runs

| Piece | Host | Identity | Build |
| --- | --- | --- | --- |
| Frontend | Vercel | project `ecovision`, id `prj_49z6rcmXU6I4uyEaJeBU13CdtDI8` | `npm run build` → `dist`, framework preset vite |
| API | Render | service `ecovision-api`, Docker, gunicorn | `backend/Dockerfile` (or the service's start command) |

Production URLs:

- https://ecovision-soumyadeep143s-projects.vercel.app (primary, in `vercel.json` targets)
- https://ecovision-soumyadeep.vercel.app (alias)
- https://ecovision-api-kur0.onrender.com (API)

## Environment variables

| Name | Where | Required | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Vercel | yes | Absolute API origin baked into the bundle |
| `GEMINI_API_KEY` | Render | no | Enables the AI narrative; absent, so the panel says so |
| `GEMINI_MODEL` | Render | no | Defaults to `gemini-3.5-flash-lite` |
| `ALLOWED_ORIGINS` | Render | no | Defaults to `*` for this credential-free API |
| `DATASET_PATH` | Render | no | Overrides the bundled CSV path |
| `LIVE_CACHE_TTL_SECONDS`, `LIVE_HTTP_TIMEOUT` | Render | no | 900 s cache, 8 s upstream timeout |

## Deploy evidence

- API: deployed by Render from the push, repeatedly. `/api/health` returns `{"status":"ok","service":"ecovision-api","version":"2.1.0",...}` and `/api/meta` returns `api_version` from `config.APP_VERSION` (2.1.1 at the time of writing) with `model_requirements` and per-indicator `unit`/`unit_note`. At 20:04 IST the deployed API began returning the upstream reason for live air quality (`HTTP 429 (Daily API request limit exceeded...)`), commit `f73f7ee`; at 20:44 IST `/api/health` reported version 2.1.1, which is commit `0b7ec62` with the stale-payload fallback live. Render's Git integration is working; Vercel's is the one with no deployments.
- Frontend: the Vercel API lists deployments up to `1699100` (18:48 IST). Four later pushes (`06f098f`, `0bff1aa`, `a3038c9`, `2e617f4`) created **no deployment record**. The live bundle is still `assets/index-BCP97k5M.js` while the committed build is `assets/index-B-b4jZZ6.js`.

## Status of the frontend deploy: BLOCKED

Two candidate causes, and what was checked for each:

1. **Account deployment allowance.** Reported exhausted by the coordinating agent, reset 2026-12-14 18:46 IST. Consistent with deployments stopping at 18:48, but a sibling project deployed at ~19:04, so it is not a clean explanation.
2. **Git integration not creating deployments for this project.** The project's `link` is present and correct (`type: github`, repo `ECO_VISION`, `productionBranch: main`). The repository has no per-repo webhook, which is expected when Vercel's GitHub App is installed at account level, so that check is inconclusive.

What is needed next, in order:

1. After the allowance resets, push an empty commit and confirm a deployment appears for this project.
2. If none appears, reconnect the Git integration for `ecovision` in the Vercel dashboard (sibling projects hit the same symptom and needed this or an API-triggered deploy).

No manual deploy was spent, and no paid tier was enabled.

## What the live URL does not yet have

The live frontend is `1699100`. Everything below is committed and verified locally but not in production, because no deployment has been created for any later commit:

- Content that is painted rather than hidden behind an entrance animation (the 1024x768 blank-page defect), and a harness that fails when a section reserves space and paints nothing.
- Real counts on first paint; CLS 0.101 to 0; a large TBT drop (both are same-host before/after pairs on a single-CPU sandbox - the CLS delta is a real finding, the absolute TBT values are not reproducible); accessibility and SEO fixes; robots.txt and sitemap.xml.
- 44 px touch targets everywhere.
- The stale air-quality panel with its Stale badge (the API half is live; the badge is not).
- Drawer and filter-sheet stacking fix, cold-start notice, 12-viewport evidence.

## Recovery

The frontend is static; the previous build stays live and serving while a new one is blocked, so the public URL never breaks. The API is stateless apart from the CSV in the image and the in-process live cache, so a Render restart costs one cold start and nothing else.

## Status as of 14 December 2026, 09:19 IST

Frontend `530547b`, deployment `dpl_2GynDfuCmy4VFtxZTMSpJEUXjYZR`, READY at
09:18:39 IST, serving on `ecovision-soumyadeep.vercel.app` without an alias
call (the READY deployment came back already carrying the domain). Bundle
`assets/index-BJzB2fDm.js`, map chunk `assets/WorldMap-_AUII05_.js`.

Verified by content marker, the method that reproduces: the live map chunk
contains "hatched", "Natural Earth" and "competing claims", all of which exist
only from `989b705` onward. `scripts/map-overlay.mjs` and
`scripts/map-note-check.mjs` pass against the live URL at 1366x768 and 390x844.

API `fc63b71` on Render: `GET /health` → `200 application/json`,
`{"status":"ok","service":"ecovision-api","version":"2.2.0",...}`. The route did
not exist before that commit; until it did, the service answered 404 to the path
Render probes by default.

Six deployment attempts were needed. The first five were refused with
`payment_required` / "more than 100, code: api-deployments-free-per-day" at
02:51:45Z, 03:07:06Z, 03:10:45Z, 03:23:15Z and 03:35:45Z; the sixth was accepted
at 03:48:16Z. A refusal costs nothing and the cap frees single slots, so retrying
on a short cadence was correct.

## Status as of 14 December 2026, 08:00 IST

Live frontend: `765eb01` (deployment `dpl_j9wnKTP9AN…`, READY at 01:47 IST),
verified byte for byte against the local build made at the time
(`assets/index-CO8d6w3E.js`, sha256 `47f7415b…`), and separately by content
markers, which is the check to trust. The hash comparison is not reproducible:
rebuilding the same commit in a clean worktree on 14 December gave
`assets/index-DsNGwUdi.js`, sha256 `f5c40669…`, and a different map chunk, for
identical source. Dependency resolution differs between builds, so two builds of
one commit are not byte-comparable, and a hash mismatch is not evidence that a
deploy failed. Content markers are: the live map chunk carries the copy that
only `765eb01`-era code has, and does not carry strings added later.

The check that needs no build at all, served against served, also agrees. Fetching
`/assets/index-CO8d6w3E.js` from the production alias and from the immutable
deployment URL of `dpl_j9wnKTP9ANKF`
(`ecovision-f2qe8vtal-soumyadeep143s-projects.vercel.app`) returns the same 608,284
bytes, sha256 `47f7415b…`, `cmp` clean. So the alias serves exactly that
deployment, whose commit is `765eb01`. Live API: `ecovision-api` at
commit `89e30b1`, version 2.2.0, publishing its rate limits.

Everything after `765eb01` is committed and verified locally but not deployed.
Vercel refuses the build, and the commit status says why, verbatim:

```
context: Vercel
state: failure
description: 'Deployment rate limited — retry in 24 hours.'
target_url: https://vercel.com/soumyadeep143s-projects?upgradeToPro=build-rate-limit
created_at: 2026-12-14T02:17:56Z
```

A refused build creates no deployment record at all, which is why the deployment
list looked like a dead git link for most of the night. The lesson is recorded in
ROADMAP.md: the deployment list is not a health check, the commit status on the
pushed SHA is.

Pushes are paused deliberately. If a refused attempt restarts the 24-hour window,
each retry costs another day, so the next push is a single batched commit made
when the window opens.

## Local production build (`vercel build --prod`), 14 December 2026

Built from the repository root with `vercel pull --yes --environment=production`
then `vercel build --prod`, which uses the project's real settings
(`rootDirectory: frontend`, `buildCommand: npm run build`, `outputDirectory:
dist`, node 26.x) and the production environment. It costs no deployment record.

- Output: `.vercel/output/static`, bundle `assets/index-4LhKzkdw.js`.
- Served that directory locally and ran the browser suite against it rather than
  against a dev server: 0 failures at 1366 and 390 including all 12 workflows,
  and the accessibility tree clean. This is the artifact that would ship, not an
  approximation of it.

### Function packaging check (cross-project question)

This project has **no serverless function**: `builds.json` names only
`@vercel/static-build`, there is no `filePathMap` anywhere in the output, and
`.vercel/output/static` holds 30 files with no env file, no cache and no test
directory in it. A `.vercelignore` would therefore have nothing to shrink here,
which is why one is not added. Static-only projects are not exposed to the
packaging issue that listed 1,636 repository files on a function-based project.

### Artifact credential scan (`scripts/check_artifact.py`)

`vercel build --prod` does not apply `.vercelignore`, so the built artifact is
the only thing worth checking: what is in it is what would ship. The scan reads
`.vercel/output`, counts the mapped files, lists env-shaped and cache-shaped
files, enumerates every build-time-public variable (`VITE_`, `REACT_APP_`,
`NEXT_PUBLIC_`) from the environment and from every `.env*` file a build could
read, and matches credential shapes by value across the shipped text files:
Google, OpenAI, Anthropic, GitHub, AWS, Slack, JWTs, private-key blocks, Postgres
URIs and Supabase service-role strings, with placeholder lines ignored.

Result on this project's production build:

```
artifact: .vercel/output
files: 35
filePathMap entries: 0
env-shaped files: 0
cache-shaped files: 0
public build-time variables found: 1 ['VITE_API_BASE_URL']
public build-time variables holding a secret-shaped value: 0
credential-shaped matches: 0
PASS
```

No function, no `filePathMap`, nothing env-shaped in the artifact, and the only
public build-time variable is the API origin. The root `.env.local` that
`vercel link` writes (containing a `VERCEL_OIDC_TOKEN`) was deleted before the
build, and `.vercel/` is gitignored.

### Negative controls, because a scan that has never failed is not a control

Two rounds, and both found real defects in the scanner rather than in the app.

1. A copy of the artifact with a planted `sk-proj-…` key in the shipped bundle
   was reported as PASS by the first version: the OpenAI pattern did not allow
   hyphens inside the key, so `sk-proj-…` never matched. Fixed, re-run: one
   match naming `static/assets/index-…js`, exit code 1.
2. The placeholder filter was too wide. It looked 80 characters either side of a
   match, so a real key sitting near the word "example" was skipped. Narrowed to
   20 characters, then `--self-test` plants one realistic key per provider, with
   neutral surrounding text that contains no placeholder word, and requires each
   to be reported by name:

```
$ python3 scripts/check_artifact.py --self-test
self-test: 10 of 10 patterns detected, placeholder filter clean: True
```

   A planted artifact carrying all ten realistic keys is reported ten times,
   once per pattern name, and exits 1; the clean artifact exits 0. The self-test
   runs in CI so a future pattern edit cannot silently stop matching.

## A refused deployment still writes a failure status

A Vercel refusal (`Deployment rate limited — retry in 24 hours`) writes a `failure` status on the
pushed commit and creates no deployment record. A red status on a commit therefore does not mean
the build broke; it can mean the build never started. Check the status description, not just the
colour, before concluding anything about a commit.

## Provider router, 15 December 2026

The AI narrative runs through `backend/ecovision/llm.py`, an ordered chain of
Gemini then Groq built from whichever keys are set. This service carries both
keys, so `/api/meta` reports `ai.provider` gemini, `ai.model`
gemini-3.5-flash-lite and `ai.chain` [gemini, groq].

A fallback drill on this deployment points `GEMINI_BASE_URL` at an unreachable
host, which is a provider-owned failure the router must survive: the narrative
then has to come from Groq with the switch recorded in `ai.chain`, and the
variable is put back to Google's endpoint afterwards.
