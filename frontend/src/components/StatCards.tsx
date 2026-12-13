import type { IndicatorMeta, SeriesResponse } from "../types";
import { formatDelta, formatPercent, formatValue } from "../lib/format";
import { Sparkline } from "./Sparkline";

function seriesStats(values: (number | null)[], years: number[]) {
  const pairs = values
    .map((value, index) => ({ value, year: years[index] }))
    .filter((pair): pair is { value: number; year: number } => pair.value !== null && Number.isFinite(pair.value));
  if (pairs.length === 0) return null;
  const first = pairs[0];
  const last = pairs[pairs.length - 1];
  const delta = last.value - first.value;
  const pct = Math.abs(first.value) > 1e-12 ? (delta / Math.abs(first.value)) * 100 : null;
  return { first, last, delta, pct, count: pairs.length };
}

export function StatCards({
  indicators,
  series,
}: {
  indicators: IndicatorMeta[];
  series: SeriesResponse | null;
}) {
  return (
    <div className="grid grid--stats">
      {indicators.map((indicator, index) => {
        const values = series?.series[indicator.key] ?? [];
        const years = series?.years ?? [];
        const stats = seriesStats(values, years);
        const tone = index % 3 === 1 ? "sky" : index % 3 === 2 ? "clay" : "moss";
        const direction = stats ? (stats.delta > 0 ? "up" : stats.delta < 0 ? "down" : "flat") : "flat";

        return (
          <article className="card" key={indicator.key}>
            <div className="stat">
              <span className="stat__label">
                <span className={`chip-toggle__dot`} style={{ background: `var(--${tone})` }} aria-hidden="true" />
                {indicator.label}
              </span>
              {stats ? (
                <>
                  <span className="stat__value">{formatValue(stats.last.value)}</span>
                  <span className={`stat__delta stat__delta--${direction}`}>
                    {direction === "up" ? "▲" : direction === "down" ? "▼" : "■"} {formatDelta(stats.delta)}
                    {stats.pct !== null ? <span style={{ color: "var(--muted)" }}>({formatPercent(stats.pct)})</span> : null}
                  </span>
                  <Sparkline values={values} tone={tone as "moss" | "sky" | "clay"} />
                  <span className="stat__foot">
                    {stats.first.year} → {stats.last.year} · {stats.count} observations · {series?.continent ?? ""}
                  </span>
                </>
              ) : (
                <span className="state__body">No observations of this indicator for the selected country and years.</span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
