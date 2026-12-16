# Responsive test report — EcoVision

## Current state — 14 December 2026

The table below was measured on `2e617f4`. Re-run on 14 December against both the
local build of the current commit and the live deployment `765eb01`: 12/12
viewports at 0 px horizontal overflow, 0 sections hidden before scroll, 0 console
errors, 0 broken images, and 12/12 workflows passing on the live URL as well as
locally. The live run is the stronger evidence, because it exercises the API,
the CDN and the real cache rather than a local preview.

The new sections added since that table - Compare (04), Detail (05) - were checked
at 320, 390, 768, 1366 and 1920 in the same pass, including the stacked table
layout at 390 and the country chips row.

Method: Playwright (Chromium 160), one fresh context per viewport, full-page screenshot, then a scripted scroll pass. For each viewport the harness records horizontal overflow (`scrollWidth - clientWidth`), sections and `.reveal` elements computed at zero opacity **before any scrolling**, console errors, broken images, and whether the map and stat cards rendered. A failure in any of these fails the run.

Command: `node scripts/qa.mjs <url>` (add `QA_ONLY="320x568,390x844"` to narrow, `QA_SKIP_WORKFLOW=1` to skip the workflow suite).

Build measured: `2e617f4`, built with `VITE_API_BASE_URL=https://ecovision-api-kur0.onrender.com`, served by `vite preview`. At that time the live URL served `1699100` because the frontend deployment was blocked; the live URL now serves `765eb01`, and the current-state section above records the run against it and against the production artifact.

| Viewport | Horizontal overflow | Sections hidden before scroll | Console errors | Broken images | Stat cards | Map | Screenshot |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 320x568 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-320x568.png` |
| 360x800 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-360x800.png` |
| 375x812 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-375x812.png` |
| 390x844 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-390x844.png` |
| 430x932 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-430x932.png` |
| 600x960 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-600x960.png` |
| 768x1024 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-768x1024.png` |
| 1024x768 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-1024x768.png` |
| 1280x800 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-1280x800.png` |
| 1366x768 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-1366x768.png` |
| 1440x900 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-1440x900.png` |
| 1920x1080 | 0 px | 0 | 0 | 0 | 1 | yes | `docs/qa/ecovision-1920x1080.png` |

Result: **12/12 pass**, `failures: 0`.

## Defects this found, and the fix

1. **Top bar overflow at 600×960 (15 px).** The dataset chip appeared from 560 px, where the brand, chip and icon buttons did not fit. The chip now appears from 900 px. Re-measured 0 px.
2. **Content invisible below the first screen at 1024×768.** Every `.reveal` wrapper started at `opacity: 0` and only became visible when an observer fired, so the page reserved height and painted nothing. The entrance animation now animates `transform` only. Verified with a negative control: the gate fails the old build with "7 section(s) invisible before scrolling" and passes the fixed build.
3. **Skeleton heights that did not match their content.** Chart skeleton 240 px against a 320 px chart, map skeleton without an aspect ratio, and a console placeholder that was shorter than the real console. All now reserve their measured height.

## Limitations

- Measurements are from a local preview of the committed build, not the live URL, because the deployment is blocked. Re-run against the live URL once it deploys.
- The harness measures layout, visibility, console and rendering. It does not measure touch-target size or gesture behaviour; those were checked by hand at 320 and 390.

## Capture artifacts to know about

An element-scoped screenshot (`locator.screenshot()`) of a section taller than the
viewport makes Chromium paint `position: fixed` and `position: sticky` elements at
their document offset inside the captured region. Two things that are correct on
the page then look broken in the image: the off-screen skip link appears over the
section heading, and the sticky filter console appears over the section's first
row. It cost a false defect report once. Use a viewport screenshot for evidence
about what a reader sees, and reserve element captures for layout inside the box.

## Re-measured on the live deployment, 16 December 2026

The table above was measured on `2e617f4` and the deployment it names. Since then the site has
shipped the build fix and the provenance copy, and the production deployment is now `2c45230`,
which is the tip of `main`. The section above was therefore stale for the current build, so the
live URL was measured again.

Method this time: a real browser against `https://ecovision-soumyadeep.vercel.app`, one fresh
navigation per viewport, then `document.documentElement.scrollWidth` compared with `innerWidth`.
That is the horizontal-overflow half of the harness above, run against the deployment rather
than a local preview. The Playwright harness (`scripts/qa.mjs`) was not re-run, so the
sections-hidden, console-error, broken-image and workflow columns above still describe
`2e617f4`, not this build.

| Viewport | scrollWidth | innerWidth | Horizontal overflow |
| --- | --- | --- | --- |
| 320x568 | 305 | 320 | none |
| 360x800 | 345 | 360 | none |
| 375x812 | 360 | 375 | none |
| 390x844 | 375 | 390 | none |
| 414x896 | 399 | 414 | none |
| 768x1024 | 753 | 768 | none |
| 1024x768 | 1009 | 1024 | none |
| 1440x900 | 1425 | 1440 | none |
| 1920x1080 | 1920 | 1920 | none |

Two inner pages were checked at the tightest width, because that is where a chart or a
three-column block usually breaks: the Method page at 320x720 holds at 317 of 320 pixels with
its cards stacking and its image cards intact, and the Detail page at 320 is clean as well.

What this does not claim: the remaining columns of the table above are unchanged and were not
re-measured on `2c45230`. A full Playwright pass on the current build would close that.
