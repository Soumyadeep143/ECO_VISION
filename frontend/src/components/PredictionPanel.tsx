import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, postAnalyze } from "../api";
import type { AnalyzeResult, IndicatorMeta, ModelMeta } from "../types";
import { formatMetric, formatValue } from "../lib/format";
import { useReducedMotion } from "../lib/useReducedMotion";
import { ErrorState, StatusLine } from "./StateViews";

export function PredictionPanel({
  country,
  indicators,
  models,
}: {
  country: string;
  indicators: IndicatorMeta[];
  models: ModelMeta[];
}) {
  const reduced = useReducedMotion();
  const [algorithm, setAlgorithm] = useState("polynomial_reg");
  const [horizon, setHorizon] = useState(5);
  const [indicatorKey, setIndicatorKey] = useState(indicators[0]?.key ?? "");
  const selectedIndicator = indicators.find((indicator) => indicator.key === indicatorKey);
  const flagged = selectedIndicator?.quality?.verdict === "flagged";
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!indicators.some((indicator) => indicator.key === indicatorKey)) {
      setIndicatorKey(indicators[0]?.key ?? "");
    }
  }, [indicators, indicatorKey]);

  useEffect(() => {
    setResult(null);
    setStatus("idle");
    setError(null);
  }, [country, indicatorKey]);

  const selectedModel = models.find((model) => model.key === algorithm);

  async function run() {
    if (!indicatorKey) return;
    setStatus("loading");
    setError(null);
    try {
      const response = await postAnalyze({ country, indicators: [indicatorKey], algorithm, horizon });
      const first = response.results[0];
      if (!first) {
        setError(response.failures[0]?.error ?? "The model returned no result for this selection.");
        setStatus("error");
        return;
      }
      setResult(first);
      setStatus("ready");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The model could not be run.");
      setStatus("error");
    }
  }

  const chartData = useMemo(() => {
    if (!result) return [];
    const rows: Record<string, number | null>[] = [];
    const observed = new Map(result.observed.years.map((year, index) => [year, result.observed.values[index]]));
    const fitted = new Map(result.fitted.years.map((year, index) => [year, result.fitted.values[index]]));
    const forecast = new Map(result.forecast.years.map((year, index) => [year, result.forecast.values[index]]));
    const lower = new Map(result.forecast.years.map((year, index) => [year, result.forecast.lower[index]]));
    const upper = new Map(result.forecast.years.map((year, index) => [year, result.forecast.upper[index]]));

    const firstYear = result.observed.years[0];
    const lastObserved = result.observed.years[result.observed.years.length - 1];
    const lastForecast = result.forecast.years[result.forecast.years.length - 1];
    for (let year = firstYear; year <= lastForecast; year += 1) {
      rows.push({
        year,
        observed: observed.get(year) ?? null,
        fitted: fitted.get(year) ?? null,
        forecast: forecast.get(year) ?? (year === lastObserved ? observed.get(year) ?? null : null),
        lower: lower.get(year) ?? null,
        upper: upper.get(year) ?? null,
      });
    }
    return rows;
  }, [result]);

  const lastObservedYear = result?.observed.years[result.observed.years.length - 1];

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="grid grid--3" style={{ gap: 10 }}>
        <div className="field">
          <label className="field__label" htmlFor="model-select">
            Model
          </label>
          <select
            id="model-select"
            className="select"
            value={algorithm}
            onChange={(event) => setAlgorithm(event.target.value)}
          >
            {models.map((model) => (
              <option key={model.key} value={model.key}>
                {model.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="forecast-horizon">
            Forecast horizon · {horizon} {horizon === 1 ? "year" : "years"}
          </label>
          <input
            id="forecast-horizon"
            type="range"
            min={1}
            max={10}
            step={1}
            value={horizon}
            onChange={(event) => setHorizon(Number(event.target.value))}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="model-indicator">
            Indicator
          </label>
          <select
            id="model-indicator"
            className="select"
            value={indicatorKey}
            onChange={(event) => setIndicatorKey(event.target.value)}
          >
            {indicators.map((indicator) => (
              <option key={indicator.key} value={indicator.key}>
                {indicator.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {flagged ? (
        <p className="chart-note chart-note--strong">
          {selectedIndicator?.label} is a flagged column, so no model is fitted: {selectedIndicator?.quality?.note} A
          backtest on a column that barely varies would report an accuracy figure that means nothing.
        </p>
      ) : null}

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          className="button button--primary"
          onClick={run}
          disabled={status === "loading" || !indicatorKey || flagged}
        >
          {status === "loading" ? "Fitting model…" : "Run backtest & forecast"}
        </button>
        <span className="chart-note">
          {selectedModel
            ? `${selectedModel.family} · ${selectedModel.extrapolates ? "can extrapolate a trend" : "cannot extrapolate beyond observed years"}`
            : null}
        </span>
      </div>

      <StatusLine busy={status === "loading"}>
        {status === "loading" ? `Holding out the last years of ${country}'s series to score the model…` : null}
      </StatusLine>

      {status === "error" && error ? (
        <ErrorState title="Model run failed" message={error} onRetry={run} retryLabel="Run again" />
      ) : null}

      {result ? (
        <>
          <div className="metric-grid">
            <div className="metric">
              <span className="metric__label">Held-out R²</span>
              <span className="metric__value">{formatMetric(result.metrics.test.r2, 3)}</span>
              <span className="metric__hint">{result.metrics.n_test} unseen years</span>
            </div>
            <div className="metric">
              <span className="metric__label">MAE</span>
              <span className="metric__value">{formatMetric(result.metrics.test.mae, 3)}</span>
              <span className="metric__hint">mean absolute error</span>
            </div>
            <div className="metric">
              <span className="metric__label">RMSE</span>
              <span className="metric__value">{formatMetric(result.metrics.test.rmse, 3)}</span>
              <span className="metric__hint">root mean squared error</span>
            </div>
            <div className="metric">
              <span className="metric__label">MAPE</span>
              <span className="metric__value">
                {result.metrics.test.mape === null ? "n/a" : `${result.metrics.test.mape.toFixed(1)}%`}
              </span>
              <span className="metric__hint">mean abs. % error</span>
            </div>
            <div className="metric">
              <span className="metric__label">Test window</span>
              <span className="metric__value" style={{ fontSize: 15 }}>
                {result.metrics.test_years[0]}–{result.metrics.test_years[result.metrics.test_years.length - 1]}
              </span>
              <span className="metric__hint">
                train {result.metrics.n_train} · test {result.metrics.n_test}
              </span>
            </div>
          </div>

          <details className="protocol">
            <summary>How this backtest works</summary>
            <ul className="protocol__list">
              <li>
                The most recent years of the series are held out: {result.metrics.n_test} of them here, taken as the
                larger of three years and 20% of the observations, always leaving at least five years to fit on.
              </li>
              <li>
                The model is fitted on the earlier years only ({result.metrics.n_train} years), then scored on the held
                out window, {result.metrics.test_years[0]}–{result.metrics.test_years[result.metrics.test_years.length - 1]}
                , which it never saw.
              </li>
              <li>
                R² compares those predictions with predicting the mean of the held-out window: 0 is no better than the
                mean, below 0 is worse than it. MAE and RMSE are in the indicator's own units; MAPE is a percentage and
                is not reported when an observed value is zero.
              </li>
              <li>
                After scoring, the same model is refitted on the whole series to project forward. The forecast band is
                ±1.96 × the held-out RMSE, so it describes the model's error on unseen years rather than a guarantee.
              </li>
              <li>
                The API refuses to fit a series with fewer than eight observations, because a held-out window that small
                says nothing about the next year.
              </li>
            </ul>
          </details>

          <p className="chart-note chart-note--strong">
            Observed values end at {lastObservedYear ?? "the last recorded year"}. Everything to the right of that line
            is a projection from the selected model, not a measurement, and the shaded band is its uncertainty.
          </p>

          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={chartData} margin={{ top: 8, right: 14, bottom: 4, left: 0 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="year"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tick={{ fill: "var(--muted-2)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  allowDecimals={false}
                  tickCount={9}
                />
                <YAxis
                  tick={{ fill: "var(--muted-2)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={54}
                  tickFormatter={(value: number) => formatValue(value, value >= 100 ? 0 : undefined)}
                />
                <Tooltip
                  content={({ active, payload, label }: any) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="chart-tooltip">
                        <div className="chart-tooltip__year">{label}</div>
                        {payload.map((entry: any) => (
                          <div className="chart-tooltip__row" key={entry.dataKey}>
                            <span>{entry.name}</span>
                            <span>{entry.value === null || entry.value === undefined ? "—" : formatValue(entry.value)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "var(--muted)" }} iconType="plainline" />
                {lastObservedYear ? (
                  <ReferenceLine
                    x={lastObservedYear}
                    stroke="var(--line-strong)"
                    strokeDasharray="3 3"
                    label={{ value: "last observed", position: "insideTopRight", fill: "var(--muted-2)", fontSize: 10 }}
                  />
                ) : null}
                <Line
                  type="monotone"
                  dataKey="observed"
                  name="Observed"
                  stroke="var(--moss)"
                  strokeWidth={2.2}
                  dot={{ r: 2.4, fill: "var(--moss)", strokeWidth: 0 }}
                  isAnimationActive={!reduced}
              animationDuration={550}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="fitted"
                  name="Fitted (all years)"
                  stroke="var(--muted-2)"
                  strokeDasharray="4 3"
                  strokeWidth={1.4}
                  dot={false}
                  isAnimationActive={!reduced}
              animationDuration={550}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="Forecast"
                  stroke="var(--sky)"
                  strokeWidth={2.2}
                  strokeDasharray="6 4"
                  dot={{ r: 2.4, fill: "var(--sky)", strokeWidth: 0 }}
                  isAnimationActive={!reduced}
              animationDuration={550}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="upper"
                  name="Interval upper"
                  stroke="var(--sky)"
                  strokeOpacity={0.4}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  dot={false}
                  isAnimationActive={!reduced}
              animationDuration={550}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="lower"
                  name="Interval lower"
                  stroke="var(--sky)"
                  strokeOpacity={0.4}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  dot={false}
                  isAnimationActive={!reduced}
              animationDuration={550}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="caveats">
            <div className="caveat">
              <span className="caveat__icon" aria-hidden="true">
                i
              </span>
              <span>
                Forecast interval: {result.forecast.interval_method}. Metrics come from the held-out years only; the
                fitted line shows how the model tracks years it was trained on and is not a performance measure.
              </span>
            </div>
            {result.caveats.map((caveat) => (
              <div className="caveat" key={caveat}>
                <span className="caveat__icon" aria-hidden="true">
                  !
                </span>
                <span>{caveat}</span>
              </div>
            ))}
          </div>

          <table className="table">
            <caption className="sr-only">Forecast values by year</caption>
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Forecast</th>
                <th scope="col">Lower</th>
                <th scope="col">Upper</th>
              </tr>
            </thead>
            <tbody>
              {result.forecast.years.map((year, index) => (
                <tr key={year}>
                  <td>{year}</td>
                  <td>{formatValue(result.forecast.values[index])}</td>
                  <td>{formatValue(result.forecast.lower[index])}</td>
                  <td>{formatValue(result.forecast.upper[index])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : status === "idle" ? (
        <p className="state__body">
          Pick a model and run it to see held-out accuracy for {country} and a forecast beyond the last recorded year
          (2018).
        </p>
      ) : null}
    </div>
  );
}
