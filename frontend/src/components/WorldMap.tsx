import { useMemo, useRef, useState } from "react";
import { geoEquirectangular, geoGraticule10, geoPath } from "d3-geo";
import type { GlobalSnapshot, IndicatorMeta } from "../types";
import { formatValue } from "../lib/format";
import { getBasemap, getDisputedShapes, shapeForCountry } from "../lib/geo";

// Single-hue sequential classes: magnitude only, no good/bad implication.
const CLASS_COLORS = ["var(--map-1)", "var(--map-2)", "var(--map-3)", "var(--map-4)", "var(--map-5)"];
const STEPS = CLASS_COLORS.length;

const WIDTH = 960;
const HEIGHT = 480;

export function WorldMap({
  snapshot,
  indicator,
  year,
  selectedCountry,
  compared,
  onSelect,
}: {
  snapshot: GlobalSnapshot | null;
  indicator: IndicatorMeta | undefined;
  year: number;
  selectedCountry: string;
  /** Countries in the comparison panel, outlined so the map and the chart agree. */
  compared?: string[];
  onSelect: (country: string) => void;
}) {
  const basemap = useMemo(() => getBasemap(WIDTH, HEIGHT), []);
  const disputed = useMemo(() => getDisputedShapes(WIDTH, HEIGHT), []);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; country: string; value: number | null } | null>(null);

  // Same projection the basemap uses, so the graticule lines up with the coastlines.
  const graticule = useMemo(() => {
    const projection = geoEquirectangular()
      .scale(WIDTH / (2 * Math.PI))
      .translate([WIDTH / 2, HEIGHT / 2 + 18]);
    return geoPath(projection)(geoGraticule10()) ?? "";
  }, []);

  const values = useMemo(() => {
    const map = new Map<string, number>();
    snapshot?.rows.forEach((row) => map.set(row.country, row.value));
    return map;
  }, [snapshot]);

  // Equal-count classes: with a skewed indicator a linear ramp leaves almost
  // every country in the palest shade, which hides the distribution.
  const scale = useMemo(() => {
    if (!snapshot?.rows.length) return null;
    const sorted = snapshot.rows.map((row) => row.value).sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    return {
      min: sorted[0],
      max: sorted[sorted.length - 1],
      median: at(0.5),
      thresholds: [0.2, 0.4, 0.6, 0.8].map(at),
    };
  }, [snapshot]);

  const classOf = (value: number) => {
    if (!scale) return 0;
    let index = 0;
    scale.thresholds.forEach((threshold) => {
      if (value > threshold) index += 1;
    });
    return index;
  };

  // Resolve every dataset country to its basemap shape once, so the render loop
  // is a plain lookup instead of a search per polygon.
  const shapeToCountry = useMemo(() => {
    const map = new Map<string, string>();
    snapshot?.rows.forEach((row) => {
      const shape = shapeForCountry(basemap, row.country);
      if (shape) map.set(shape.name, row.country);
    });
    return map;
  }, [basemap, snapshot]);

  const notOnMap = useMemo(
    () => (snapshot ? snapshot.rows.filter((row) => !shapeForCountry(basemap, row.country)).length : 0),
    [basemap, snapshot],
  );

  const label = `${indicator?.label ?? "Indicator"}, ${year}`;

  return (
    <div className="map" ref={containerRef}>
      <div className="map__frame">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`World map of ${label}. ${snapshot ? `${snapshot.rows.length} countries have a recorded value.` : "Values are loading."} Use the ranking list beside the map to pick a country with the keyboard.`}
          aria-describedby="map-note"
          onPointerLeave={() => setHover(null)}
        >
          <rect className="map__ocean" x="0" y="0" width={WIDTH} height={HEIGHT} rx="10" />
          <path className="map__graticule" d={graticule} aria-hidden="true" />
          <defs>
            {/* Hatched, not grey: grey already means "no value" in this ramp. */}
            <pattern id="map-disputed-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              {/* A stripe, not a line: a zero-width line sits on the tile edge
                  and Chromium paints nothing. Colour comes from CSS because a
                  presentation attribute cannot read a custom property. */}
              <rect className="map__disputed-hatch-wash" x="0" y="0" width="5" height="5" />
              <rect className="map__disputed-hatch-stripe" x="0" y="0" width="1.6" height="5" />
            </pattern>
          </defs>
          {basemap.shapes.map((shape) => {
            const country = shapeToCountry.get(shape.name);
            const value = country ? (values.get(country) ?? null) : null;
            const selected = country === selectedCountry;
            const inCompare = Boolean(country && compared?.includes(country));
            const fill = value === null || !scale ? "var(--map-empty)" : CLASS_COLORS[classOf(value)];
            return (
              <path
                key={shape.name}
                d={shape.path}
                className={`map__country${country ? " map__country--interactive" : ""}${
                  selected ? " map__country--selected" : ""
                }${inCompare ? " map__country--compared" : ""}`}
                style={{ fill }}
                onPointerMove={(event) => {
                  if (!country) return;
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  setHover({
                    x: Math.min(Math.max(event.clientX - rect.left, 8), rect.width - 8),
                    y: event.clientY - rect.top,
                    country,
                    value: value ?? null,
                  });
                }}
                onClick={() => {
                  if (country) onSelect(country);
                }}
              />
            );
          })}
          {/* Territories with competing claims, drawn above the fills and
              transparent to the pointer so hover and click still reach the
              country underneath. */}
          <g className="map__disputed" aria-hidden="true">
            {disputed.paths.map((d, index) => (
              <path key={index} d={d} className="map__disputed-shape" fill="url(#map-disputed-hatch)" />
            ))}
          </g>
        </svg>

        {hover ? (
          <div
            className="map__tooltip"
            style={{ left: hover.x, top: hover.y }}
            role="status"
            aria-live="polite"
          >
            <strong>{hover.country}</strong>
            <span>{hover.value === null ? "no value" : formatValue(hover.value)}</span>
          </div>
        ) : null}
      </div>

      <div className="map__legend">
        <div className="map__legend-head">
          <span className="map__legend-title">{label}</span>
          {scale ? (
            <span className="map__legend-range">
              {formatValue(scale.min)} → {formatValue(scale.max)}
            </span>
          ) : (
            <span className="map__legend-range">no values</span>
          )}
        </div>
        <div className="map__legend-bar" aria-hidden="true">
          {CLASS_COLORS.map((color, index) => (
            <span key={index} style={{ background: color }} />
          ))}
        </div>
        {scale ? (
          <div className="map__legend-ticks" aria-hidden="true">
            <span>{formatValue(scale.min)}</span>
            <span>{formatValue(scale.median)}</span>
            <span>{formatValue(scale.max)}</span>
          </div>
        ) : null}
        <p className="map__note" id="map-note">
          Darker means higher; {STEPS} equal-count classes, so each shade holds roughly the same number of countries.
          Tap or click a country to load it above.
        </p>
      </div>

      <p className="map__note map__note--foot">
        {snapshot
          ? `${snapshot.rows.length} countries have a recorded value for ${year} · ${notOnMap} of them are not drawn on this 110m basemap (small states and islands) and are reachable from the country search or the ranking list.${compared && compared.length >= 2 ? ` Dashed outlines mark the comparison: ${compared.join(", ")}.` : ""}`
          : "Loading values for this year…"}
      </p>

      {/* Boundaries are a claim as well as a shape. Stating the source and the
          representation is the honest alternative to hand-editing geometry. */}
      <p className="map__note map__note--foot">
        Boundaries: Natural Earth 1:110m admin-0, <strong>de-facto representation</strong> - it follows effective
        control, not official claims, and this page takes no position on disputed territory. Territories with
        competing claims are <strong>hatched</strong> (Natural Earth 1:10m disputed areas, simplified to this scale).
        The hatching says only that claims differ; the fill beneath it is the state that controls the territory, so
        Jammu and Kashmir and Aksai Chin sit under Pakistan and China respectively, which differs from
        India&apos;s official depiction, and the same is true of other disputed boundaries elsewhere. Hovering a
        hatched area names the controlling state.
      </p>
    </div>
  );
}
