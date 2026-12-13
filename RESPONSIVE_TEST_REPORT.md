# Responsive test report — EcoVision

Method: Playwright (Chromium 160), one fresh context per viewport, full-page screenshot, then a scripted scroll pass. For each viewport the harness records horizontal overflow (`scrollWidth - clientWidth`), sections and `.reveal` elements computed at zero opacity **before any scrolling**, console errors, broken images, and whether the map and stat cards rendered. A failure in any of these fails the run.

Command: `node scripts/qa.mjs <url>` (add `QA_ONLY="320x568,390x844"` to narrow, `QA_SKIP_WORKFLOW=1` to skip the workflow suite).

Build measured: `2e617f4`, built with `VITE_API_BASE_URL=https://ecovision-api-kur0.onrender.com`, served by `vite preview`. The live URL still serves `1699100` because the frontend deployment is blocked (see DEPLOYMENT_REPORT.md), so these numbers are from the committed build, not the live one.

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
