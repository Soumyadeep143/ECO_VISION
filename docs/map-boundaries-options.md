# Map boundaries: what the current map claims, and what the alternatives cost

Written 14 December 2026. Nothing here is implemented; it is the price of two
options, measured rather than estimated.

## What ships today

`world-atlas` 2.0.2, which is Natural Earth 4.1.0 Admin 0 country boundaries at
1:110m as TopoJSON. Natural Earth's default Admin 0 is the **de-facto**
representation: it follows effective control, not official claims.

Point-in-polygon against the shipped geometry (`d3-geo`, 14 December 2026):

| Place | Drawn as |
| --- | --- |
| Srinagar, Leh (Indian-administered Kashmir) | India |
| Aksai Chin (Chinese-controlled) | China |
| Gilgit, Muzaffarabad (Pakistan-administered) | Pakistan |

That does not match India's official depiction, which includes all of Jammu and
Kashmir and Aksai Chin. The map and the Method section now state the source and
the representation; that makes it honest, not acceptable to every reader.

Cost of what ships: 105 kB TopoJSON, 38 kB gzipped, no build step, no network
fetch at build time.

## Option A — switch to Natural Earth's de-jure admin-0 set

Natural Earth publishes a de-jure variant at 1:10m only; there is no 1:110m
de-jure file (the 110m path returns HTTP 403 on naciscdn.org, while the 10m one
returns 200). So it has to be fetched (4.7 MB zip) and simplified to 110m at
build time with a tool such as mapshaper, which means a new build dependency and
either a vendored 4.7 MB source or a network fetch during the build.

Measured, simplified from 10m with `mapshaper -simplify 2% keep-shapes`:

| Variant | Features | Raw | Gzipped |
| --- | --- | --- | --- |
| de-jure at 2% | 250 | 921 kB | 186 kB |
| de-jure at 1% | 250 | 876 kB | 171 kB |
| current de-facto 110m | 177 | 105 kB | 38 kB |

**And it does not achieve the goal.** The simplified de-jure file was tested with
the same point-in-polygon check: Srinagar and Leh are India, and Aksai Chin is
still China, Gilgit and Muzaffarabad still Pakistan. Natural Earth's de-jure set
does not adopt India's claim in this region. So Option A costs 8x the bytes and a
build step to change nothing a reader would see. Not recommended.

## Option B — render disputed areas neutrally instead of assigning them

Natural Earth's "Admin 0 – Disputed areas" layer exists at 1:10m only (the 110m
path also returns 403). Simplified to 110m with the same command it is 99
polygons: 356 kB raw, 64 kB gzipped. Its polygons cover Aksai Chin, Gilgit,
Muzaffarabad and the Indian-administered areas as separate shapes, so a neutral
treatment (hatch or grey, no claimant's colour) is technically possible without
redrawing any border: keep the current countries layer, draw the disputed layer
on top, and the contested ground stops being painted as anyone's territory.

Cost: current 38 kB gzipped plus 64 kB gzipped = ~102 kB gzipped, roughly 2.7x
today's map data; a build step to simplify the 10m layer; and a rendering change
in `WorldMap` to composite the overlay above the country fills and to keep the
hover/click targets working over it. It asserts nothing about who is right, which
is why neutral data products use it.

## Recommendation

Option B, if the user wants the map to stop making a claim; Option A is not worth
its bytes because it does not change the result. The disclosure that ships now is
the honest floor, not the ceiling.
