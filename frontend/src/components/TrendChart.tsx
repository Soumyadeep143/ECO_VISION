import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { IndicatorMeta, SeriesResponse } from "../types";
import { formatValue } from "../lib/format";
import { useReducedMotion } from "../lib/useReducedMotion";

const COLORS = ["var(--moss)", "var(--sky)", "var(--clay)"];

export function TrendChart({
  series,
  indicators,
  mode,
}: {
  series: SeriesResponse;
  indicators: IndicatorMeta[];
  mode: "raw" | "index";
}) {
  const reduced = useReducedMotion();

  const { rows, indexed } = useMemo(() => {
    const bases = new Map<string, number>();
    indicators.forEach((indicator) => {
      const first = (series.series[indicator.key] ?? []).find((value) => value !== null && Number.isFinite(value));
      if (first && Math.abs(first) > 1e-12) bases.set(indicator.key, first);
    });

    const data = series.years.map((year, index) => {
      const row: Record<string, number | null> = { year };
      indicators.forEach((indicator) => {
        const raw = series.series[indicator.key]?.[index] ?? null;
        if (raw === null) {
          row[indicator.key] = null;
        } else if (mode === "index" && bases.has(indicator.key)) {
          row[indicator.key] = Number(((raw / (bases.get(indicator.key) as number)) * 100).toFixed(2));
        } else {
          row[indicator.key] = raw;
        }
      });
      return row;
    });

    return { rows: data, indexed: mode === "index" && bases.size > 0 };
  }, [series, indicators, mode]);

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="year"
            type="number"
            domain={["dataMin", "dataMax"]}
            tick={{ fill: "var(--muted-2)", fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
            tickCount={8}
            allowDecimals={false}
          />
          <YAxis
            tick={{ fill: "var(--muted-2)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={54}
            tickFormatter={(value: number) => formatValue(value, value >= 100 ? 0 : undefined)}
          />
          <Tooltip
            cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }}
            content={({ active, payload, label }: any) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="chart-tooltip">
                  <div className="chart-tooltip__year">{label}</div>
                  {payload.map((entry: any) => (
                    <div className="chart-tooltip__row" key={entry.dataKey}>
                      <span>{entry.name}</span>
                      <span>
                        {entry.value === null || entry.value === undefined ? "no data" : formatValue(entry.value)}
                        {indexed ? " idx" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          {indicators.map((indicator, index) => {
            // A column where most countries never vary cannot carry a trend
            // line: the line would be an artefact of the file, not a signal in
            // it. Those are drawn as the recorded points and nothing else.
            const flagged = indicator.quality?.verdict === "flagged";
            return (
              <Line
                key={indicator.key}
                type="monotone"
                dataKey={indicator.key}
                name={flagged ? `${indicator.label} (points only, flagged)` : indicator.label}
                stroke={flagged ? "none" : COLORS[index % COLORS.length]}
                strokeWidth={flagged ? 0 : 2}
                dot={{ r: flagged ? 3 : 2.4, strokeWidth: 0, fill: COLORS[index % COLORS.length] }}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={!reduced}
                animationDuration={550}
              />
            );
          })}
        </LineChart>
      </ResponsiveContainer>
      {indicators.some((indicator) => indicator.quality?.verdict === "flagged") ? (
        <p className="chart-note chart-note--strong">
          {indicators
            .filter((indicator) => indicator.quality?.verdict === "flagged")
            .map((indicator) => {
              const values = (series?.series[indicator.key] ?? []).filter((value) => value !== null && value !== undefined);
              const distinct = new Set(values).size;
              const own =
                distinct > 1
                  ? `This country's own values do vary (${distinct} distinct values over ${values.length} years), so the points are real movement; what the column cannot support is a comparison between countries, because many of them never move at all.`
                  : `This country reports a single value across all ${values.length} of its years, so there is no trend here to read.`;
              return `${indicator.label} is drawn as recorded points, with no line. ${indicator.quality?.note ?? ""} ${own}`;
            })
            .join(" ")}
        </p>
      ) : null}
      <p className="chart-note" style={{ marginTop: 8 }}>
        {indexed
          ? "Indexed view: each indicator is set to 100 at its first observed year in the range, so different scales can share one axis."
          : "Raw values as recorded in the dataset. Years with no recorded value break the line rather than being interpolated."}
      </p>
    </div>
  );
}
