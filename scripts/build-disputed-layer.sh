#!/usr/bin/env bash
# Rebuilds frontend/src/assets/disputed-110m.json from Natural Earth.
#
# Natural Earth publishes Admin 0 - Disputed areas at 1:10m only (the 110m path
# returns 403), so it is simplified to the scale the rest of the map uses. The
# output is committed because a static site should not need a network fetch and
# a GIS toolchain to build.
#
# Requires: curl, unzip, node (mapshaper runs through npx).
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

curl -fsSL -o "$work/disputed.zip" \
  "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_disputed_areas.zip"
unzip -q "$work/disputed.zip" -d "$work/disputed"

npx --yes mapshaper@0.6 \
  "$work/disputed/ne_10m_admin_0_disputed_areas.shp" \
  -simplify 2% keep-shapes \
  -o format=topojson "$here/frontend/src/assets/disputed-110m.json"

echo "wrote frontend/src/assets/disputed-110m.json ($(wc -c < "$here/frontend/src/assets/disputed-110m.json") bytes)"
