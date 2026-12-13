import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, compareExportUrl, getCompare } from "../api";
import type { CompareResponse, Meta } from "../types";
import { formatDelta, formatPercent, formatValue } from "../lib/format";
import { useReducedMotion } from "../lib/useReducedMotion";
import { ChartSkeleton, ErrorState } from "./StateViews";

const COLORS = ["var(--moss)", "var(--sky)", "var(--clay)", "var(--amber)"];
const MAX_COUNTRIES = 4;

/**
 * One indicator across up to four countries, on the dataset's own year axis.
 * Every country column is the same length as that axis, so a missing year is a
 * gap in that country's line rather than a value borrowed from a neighbour.
 */
export function ComparePanel({
  meta,
  countries,
  onCountries,
  indicator,
  onIndicator,
  start,
  end,
}: {
  meta: Meta;
  countries: string[];
  onCountries: (countries: string[]) => void;
  indicator: string;
  onIndicator: (indicator: string) => void;
  start: number;
  end: number;
}) {
  const [data, setData] = useState<CompareResponse | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<number | null>(null);
  const reduced = useReducedMotion();

  const signature = countries.join("|");

  const load = useCallback(async () => {
    if (countries.length < 2) {
      setState("idle");
      return;
    }
    setState("loading");
    setError(null);
    try {
      const payload = await getCompare(indicator, countries, start, end);
      setData(payload);
      setState("ready");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The comparison could not be loaded.");
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicator, signature, start, end]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.years.map((year, index) => {
      const row: Record<string, number | null> = { year };
      data.countries.forEach((entry) => {
        row[entry.country] = entry.values[index] ?? null;
      });
      return row;
    });
  }, [data]);

  useEffect(() => () => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  async function copyLink() {
    // The address bar already holds the whole view; this only makes it reachable.
    const url = window.location.href;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      try {
        const field = document.createElement("textarea");
        field.value = url;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.top = "-1000px";
        document.body.appendChild(field);
        field.select();
        ok = document.execCommand("copy");
        document.body.removeChild(field);
      } catch {
        ok = false;
      }
    }
    setCopied(ok ? "copied" : "failed");
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied("idle"), 4000);
  }

  function addCountry(name: string) {
    if (!name || countries.includes(name) || countries.length >= MAX_COUNTRIES) return;
    onCountries([...countries, name]);
  }

  return (
    <div className="compare">
      <div className="compare__controls">
        <div className="field">
          <label className="field__label" htmlFor="compare-indicator">
            Indicator
          </label>
          <select
            id="compare-indicator"
            className="select"
            value={indicator}
            onChange={(event) => onIndicator(event.target.value)}
          >
            {meta.indicators.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="compare-add">
            Add a country <span className="field__hint">up to {MAX_COUNTRIES}</span>
          </label>
          <select
            id="compare-add"
            className="select"
            value={adding}
            onChange={(event) => {
              addCountry(event.target.value);
              setAdding("");
            }}
            disabled={countries.length >= MAX_COUNTRIES}
          >
            <option value="">Choose a country…</option>
            {meta.countries
              .filter((name) => !countries.includes(name))
              .map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
          </select>
        </div>

        <div className="field">
          <span className="field__label">
            Share
            <span className="field__hint">the link carries this selection</span>
          </span>
          <button type="button" className="button button--quiet compare__share" onClick={() => void copyLink()}>
            {copied === "copied" ? "Link copied" : copied === "failed" ? "Copy failed, copy the address bar" : "Copy link to this view"}
          </button>
          <p className="field__hint" role="status" aria-live="polite">
            {copied === "copied"
              ? "Copied. Opening that link restores these countries, this indicator and the year range."
              : copied === "failed"
                ? "The browser refused clipboard access; the address bar holds the same link."
                : ""}
          </p>
        </div>

        <div className="field">
          <span className="field__label">Comparing</span>
          <div className="compare__chips">
            {countries.map((name, index) => (
              <span key={name} className="compare__chip" style={{ borderColor: COLORS[index % COLORS.length] }}>
                <span className="compare__swatch" style={{ background: COLORS[index % COLORS.length] }} aria-hidden="true" />
                {name}
                <button
                  type="button"
                  className="compare__remove"
                  aria-label={`Remove ${name} from the comparison`}
                  disabled={countries.length <= 2}
                  onClick={() => onCountries(countries.filter((item) => item !== name))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>

      {countries.length < 2 ? (
        <p className="state__body">
          Pick at least two countries to compare. The selected indicator is compared across the same years for every
          country, and a year with no recorded value stays a gap in that country's line.
        </p>
      ) : state === "loading" ? (
        <ChartSkeleton />
      ) : state === "error" ? (
        <ErrorState title="Comparison unavailable" message={error ?? "Unknown error"} onRetry={() => void load()} />
      ) : data ? (
        <>
          <div className="compare__chart">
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
                  allowDecimals={false}
                  tickCount={9}
                />
                <YAxis
                  tick={{ fill: "var(--muted-2)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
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
                            <span>
                              {entry.value === null || entry.value === undefined ? "no value" : formatValue(entry.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                {data.countries.map((entry, index) => (
                  <Line
                    key={entry.country}
                    type="monotone"
                    dataKey={entry.country}
                    name={entry.country}
                    stroke={COLORS[index % COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 2, fill: COLORS[index % COLORS.length], strokeWidth: 0 }}
                    connectNulls={false}
                    isAnimationActive={!reduced}
                    animationDuration={500}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Text legend rather than the chart library's swatches: those render
              as unnamed images to a screen reader, and a colour dot plus a
              country name says the same thing in words. */}
          <p className="compare__legend">
            {data.countries.map((entry, index) => (
              <span className="compare__legend-item" key={entry.country}>
                <span
                  className="compare__legend-dot"
                  style={{ background: COLORS[index % COLORS.length] }}
                  aria-hidden="true"
                />
                {entry.country}
              </span>
            ))}
          </p>

          <div className="table-scroll" tabIndex={0} role="region" aria-label="Comparison summary">
            <table className="table table--stack">
              <caption className="sr-only">
                Latest recorded value and change since the first recorded year, per country
              </caption>
              <thead>
                <tr>
                  <th scope="col">Country</th>
                  <th scope="col">Latest</th>
                  <th scope="col">Year</th>
                  <th scope="col">Change</th>
                  <th scope="col">Observations</th>
                </tr>
              </thead>
              <tbody>
                {data.countries.map((entry) => (
                  <tr key={entry.country}>
                    <th scope="row" data-label="Country">
                      {entry.country}
                    </th>
                    <td data-label="Latest">{entry.latest ? formatValue(entry.latest.value) : "—"}</td>
                    <td data-label="Year">{entry.latest ? entry.latest.year : "—"}</td>
                    <td data-label="Change">
                      {entry.change ? (
                        <>
                          {formatDelta(entry.change.absolute)}
                          {entry.change.percent !== null ? ` (${formatPercent(entry.change.percent)})` : ""} since{" "}
                          {entry.change.from_year}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Observations">
                      {entry.observations}
                      {entry.sufficient ? "" : " · too few for a trend"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="compare__foot">
            <p className="chart-note">
              {data.indicator_label} · {data.years.length} years ({data.years[0]}–{data.years[data.years.length - 1]}) ·{" "}
              {data.unit ? `unit: ${data.unit}` : "the source file documents no unit for this indicator"}
            </p>
            <a
              className="button button--quiet"
              href={compareExportUrl(indicator, countries, start, end)}
              target="_blank"
              rel="noreferrer noopener"
            >
              Download this comparison (CSV)
            </a>
          </div>
        </>
      ) : null}
    </div>
  );
}
