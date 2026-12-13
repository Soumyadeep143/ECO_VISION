import { useMemo, useRef, useState } from "react";
import type { GlobalSnapshot, IndicatorMeta } from "../types";
import { formatValue } from "../lib/format";
import { getBasemap, shapeForCountry } from "../lib/geo";

// Single-hue sequential classes: magnitude only, no good/bad implication.
const CLASS_COLORS = ["#eef4ef", "#d3e7d9", "#a9d2b8", "#6fb08d", "#357a5b"];
const STEPS = CLASS_COLORS.length;

export function WorldMap({
  snapshot,
  indicator,
  year,
  selectedCountry,
  onSelect,
}: {
  snapshot: GlobalSnapshot | null;
  indicator: IndicatorMeta | undefined;
  year: number;
  selectedCountry: string;
  onSelect: (country: string) => void;
}) {
  const basemap = useMemo(() => getBasemap(), []);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; country: string; value: number | null } | null>(null);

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

  return (
    <div className="map" ref={containerRef}>
      <svg viewBox="0 0 960 480" role="img" aria-label={`World map of ${indicator?.label ?? "indicator"} in ${year}`}>
        {basemap.shapes.map((shape) => {
          const country = shapeToCountry.get(shape.name);
          const value = country ? (values.get(country) ?? null) : null;
          const selected = country === selectedCountry;
          const fill = value === null || !scale ? "var(--map-empty)" : CLASS_COLORS[classOf(value)];
          return (
            <path
              key={shape.name}
              d={shape.path}
              className={`map__country${country ? " map__country--interactive" : ""}${selected ? " map__country--selected" : ""}`}
              style={{ fill }}
              onMouseMove={(event) => {
                if (!country) return;
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                setHover({
                  x: event.clientX - rect.left,
                  y: event.clientY - rect.top,
                  country,
                  value: value ?? null,
                });
              }}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                if (country) onSelect(country);
              }}
            />
          );
        })}
      </svg>

      {hover ? (
        <div className="map__tooltip" style={{ left: hover.x, top: hover.y }}>
          <strong>{hover.country}</strong> · {hover.value === null ? "no value" : formatValue(hover.value)}
        </div>
      ) : null}

      <div className="map__legend" style={{ marginTop: 10 }}>
        <span>
          {indicator?.label ?? "Indicator"} · {year}
        </span>
        <span className="map__legend-bar" aria-hidden="true">
          {CLASS_COLORS.map((color, index) => (
            <span key={index} style={{ background: color }} />
          ))}
        </span>
        {scale ? (
          <span>
            {formatValue(scale.min)} → {formatValue(scale.max)}
          </span>
        ) : (
          <span>no values</span>
        )}
        <span className="map__note">
          Darker means higher; {STEPS} equal-count classes. Click a country to select it.
        </span>
      </div>
      <p className="map__note" style={{ marginTop: 6 }}>
        {snapshot ? `${snapshot.rows.length} countries have a recorded value for ${year}` : "loading values"} ·{" "}
        {notOnMap} of them are not drawn on this 110m basemap (small states and islands). Pick those from the country
        search or the ranking list.
      </p>
    </div>
  );
}
