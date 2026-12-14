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
        const thin = stats !== null && stats.count < 3;

        return (
          <article className={`stat-card stat-card--${tone}`} key={indicator.key}>
            <header className="stat-card__head">
              <span className="stat-card__label">
                <span className="stat-card__dot" aria-hidden="true" />
                {indicator.label}
              </span>
              <span className="stat-card__group">{indicator.group}</span>
            </header>

            {stats ? (
              <>
                <p className="stat-card__value">
                  {formatValue(stats.last.value)}
                  {indicator.unit ? <span className="stat-card__unit">{indicator.unit}</span> : null}
                </p>
                <p className={`stat-card__delta stat-card__delta--${direction}`}>
                  <span aria-hidden="true">{direction === "up" ? "▲" : direction === "down" ? "▼" : "■"}</span>
                  <span className="sr-only">
                    {direction === "up" ? "Increase" : direction === "down" ? "Decrease" : "No change"} of
                  </span>
                  {formatDelta(stats.delta)}
                  {stats.pct !== null ? <span className="stat-card__pct">{formatPercent(stats.pct)}</span> : null}
                  <span className="stat-card__delta-label">since {stats.first.year}</span>
                </p>
                {thin ? (
                  <p className="stat-card__thin">
                    Only {stats.count} observation{stats.count === 1 ? "" : "s"} of this indicator in the selected
                    range. Too few to read a trend from, so no trend line is drawn.
                  </p>
                ) : (
                  <Sparkline
                    values={values}
                    tone={tone as "moss" | "sky" | "clay"}
                    variant={indicator.quality?.verdict === "flagged" ? "points" : "line"}
                  />
                )}
                {indicator.quality?.verdict === "flagged" ? (
                  <p className="stat-card__thin">
                    Flagged column: the recorded values are drawn as points with no line, because{" "}
                    {indicator.quality.countries_constant} of {indicator.quality.countries_with_history} countries report
                    one value for every year they cover.
                  </p>
                ) : null}
                <p className="stat-card__foot">
                  {stats.first.year} → {stats.last.year} · {stats.count} observations · {series?.continent ?? "—"}
                </p>
                {!indicator.unit ? (
                  <p className="stat-card__foot stat-card__foot--note">{indicator.unit_note}</p>
                ) : null}
              </>
            ) : (
              <p className="state__body">No observations of this indicator for the selected country and years.</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
