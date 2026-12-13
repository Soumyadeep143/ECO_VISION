import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, getGlobal, getMeta, getRank, getSeries } from "./api";
import type { GlobalSnapshot, Meta, RankResponse, SeriesResponse } from "./types";
import { Header } from "./components/Header";
import { FilterBar } from "./components/FilterBar";
import { StatCards } from "./components/StatCards";
import { TrendChart } from "./components/TrendChart";
import { WorldMap } from "./components/WorldMap";
import { RankingPanel } from "./components/RankingPanel";
import { PredictionPanel } from "./components/PredictionPanel";
import { LivePanel } from "./components/LivePanel";
import { InsightsPanel } from "./components/InsightsPanel";
import { ExportBar } from "./components/ExportBar";
import { Footer } from "./components/Footer";
import { ChartSkeleton, EmptyState, ErrorState, StatSkeleton } from "./components/StateViews";

type LoadState = "idle" | "loading" | "ready" | "error" | "empty";

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("ecovision-theme", theme);
    } catch {
      /* storage can be blocked; the theme still applies for this session */
    }
  }, [theme]);

  return { theme, toggle: () => setTheme((current) => (current === "dark" ? "light" : "dark")) };
}

export default function App() {
  const { theme, toggle } = useTheme();

  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaState, setMetaState] = useState<LoadState>("loading");
  const [metaError, setMetaError] = useState<string | null>(null);

  const [country, setCountry] = useState("India");
  const [indicators, setIndicators] = useState<string[]>(["co2_pcap_cons"]);
  const [range, setRange] = useState({ start: 1998, end: 2018 });

  const [series, setSeries] = useState<SeriesResponse | null>(null);
  const [seriesState, setSeriesState] = useState<LoadState>("idle");
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [mode, setMode] = useState<"raw" | "index">("raw");

  const [mapYear, setMapYear] = useState(2018);
  const [snapshot, setSnapshot] = useState<GlobalSnapshot | null>(null);
  const [snapshotState, setSnapshotState] = useState<LoadState>("idle");
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [continent, setContinent] = useState<string | null>(null);
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [rank, setRank] = useState<RankResponse | null>(null);
  const [rankState, setRankState] = useState<LoadState>("idle");
  const [rankError, setRankError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    setMetaState("loading");
    setMetaError(null);
    try {
      const payload = await getMeta();
      setMeta(payload);
      setMetaState("ready");
      setRange({ start: payload.years.min, end: payload.years.max });
      setMapYear(payload.years.max);
      setCountry((current) => (payload.countries.includes(current) ? current : payload.countries[0] ?? current));
    } catch (caught) {
      setMetaError(caught instanceof ApiError ? caught.message : "The dashboard could not load its dataset index.");
      setMetaState("error");
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const indicatorSignature = indicators.join(",");

  const loadSeries = useCallback(async () => {
    if (!indicatorSignature) return;
    setSeriesState("loading");
    setSeriesError(null);
    try {
      const payload = await getSeries(country, indicators, range.start, range.end);
      const hasValues = Object.values(payload.series).some((values) =>
        values.some((value) => value !== null && Number.isFinite(value)),
      );
      setSeries(payload);
      setSeriesState(hasValues ? "ready" : "empty");
    } catch (caught) {
      setSeriesError(caught instanceof ApiError ? caught.message : "The series could not be loaded.");
      setSeriesState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, indicatorSignature, range.start, range.end]);

  useEffect(() => {
    void loadSeries();
  }, [loadSeries]);

  const primaryIndicator = indicators[0];

  useEffect(() => {
    if (!meta || !primaryIndicator) return;
    let cancelled = false;
    setSnapshotState("loading");
    setSnapshotError(null);
    getGlobal(primaryIndicator, mapYear)
      .then((payload) => {
        if (cancelled) return;
        setSnapshot(payload);
        setSnapshotState(payload.rows.length ? "ready" : "empty");
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setSnapshotError(caught instanceof ApiError ? caught.message : "The map snapshot could not be loaded.");
        setSnapshotState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [meta, primaryIndicator, mapYear]);

  useEffect(() => {
    if (!meta || !primaryIndicator) return;
    let cancelled = false;
    setRankState("loading");
    setRankError(null);
    getRank(primaryIndicator, mapYear, continent, 12)
      .then((payload) => {
        if (cancelled) return;
        setRank({ ...payload, rows: order === "asc" ? [...payload.rows].reverse() : payload.rows });
        setRankState("ready");
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setRankError(caught instanceof ApiError ? caught.message : "The ranking could not be loaded.");
        setRankState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [meta, primaryIndicator, mapYear, continent, order]);

  function toggleIndicator(key: string) {
    setIndicators((current) => {
      if (current.includes(key)) return current.length === 1 ? current : current.filter((item) => item !== key);
      if (current.length >= 3) return current;
      return [...current, key];
    });
  }

  const selectedMeta = useMemo(
    () => (meta ? meta.indicators.filter((indicator) => indicators.includes(indicator.key)) : []),
    [meta, indicators],
  );

  const primaryMeta = useMemo(
    () => (meta ? meta.indicators.find((indicator) => indicator.key === primaryIndicator) : undefined),
    [meta, primaryIndicator],
  );

  return (
    <div id="top">
      <a className="sr-only" href="#main">
        Skip to content
      </a>
      <Header dataset={meta?.dataset ?? null} theme={theme} onToggleTheme={toggle} />

      <main className="shell" id="main">
        <section className="hero">
          <p className="hero__eyebrow">Environmental analytics</p>
          <h1 className="hero__title">
            Two decades of environmental and economic signal, <em>country by country</em>.
          </h1>
          <p className="hero__lede">
            EcoVision reads the dataset that ships with this repository, 4,599 rows of environmental, economic and
            social indicators for 219 countries between 1998 and 2018, and pairs it with live air quality for wherever
            you point it. Every chart says where its numbers came from, and model output is scored on years it never
            saw.
          </p>
          <div className="hero__facts">
            <div className="fact">
              <span className="fact__label">Historical</span>
              <span className="fact__value">1998–2018 · 4,599 rows</span>
            </div>
            <div className="fact">
              <span className="fact__label">Indicators</span>
              <span className="fact__value">13 across emissions, energy, economy, society</span>
            </div>
            <div className="fact">
              <span className="fact__label">Live</span>
              <span className="fact__value">Open-Meteo air quality</span>
            </div>
            <div className="fact">
              <span className="fact__label">Models</span>
              <span className="fact__value">5, each backtested on held-out years</span>
            </div>
          </div>
        </section>

        {metaState === "loading" ? (
          <div className="grid grid--stats" aria-busy="true">
            <StatSkeleton />
            <StatSkeleton />
            <StatSkeleton />
          </div>
        ) : metaState === "error" ? (
          <ErrorState
            title="The API did not answer"
            message={`${metaError ?? "Unknown error"} The dashboard needs its API to read the dataset.`}
            onRetry={() => void loadMeta()}
          />
        ) : meta ? (
          <>
            <FilterBar
              meta={meta}
              country={country}
              onCountry={setCountry}
              indicators={indicators}
              onToggleIndicator={toggleIndicator}
              start={range.start}
              end={range.end}
              onStart={(year) => setRange((current) => ({ ...current, start: Math.min(year, current.end - 1) }))}
              onEnd={(year) => setRange((current) => ({ ...current, end: Math.max(year, current.start + 1) }))}
            />

            <section className="section" aria-labelledby="overview-heading">
              <div className="section__head">
                <div>
                  <p className="section__eyebrow">01 — Snapshot</p>
                  <h2 className="section__title" id="overview-heading">
                    {country}, {range.start}–{range.end}
                  </h2>
                </div>
                <p className="section__hint">
                  Latest recorded value in the selected range, with the change since the first recorded year. Missing
                  years are skipped, never filled in.
                </p>
              </div>
              {seriesState === "loading" ? (
                <div className="grid grid--stats" aria-busy="true">
                  <StatSkeleton />
                  <StatSkeleton />
                </div>
              ) : (
                <StatCards indicators={selectedMeta} series={series} />
              )}
            </section>

            <section className="section" aria-labelledby="trend-heading">
              <div className="section__head">
                <div>
                  <p className="section__eyebrow">02 — Trend</p>
                  <h2 className="section__title" id="trend-heading">
                    Recorded series
                  </h2>
                </div>
                <div className="seg" role="group" aria-label="Chart scale">
                  <button
                    type="button"
                    className="seg__button"
                    aria-pressed={mode === "raw"}
                    onClick={() => setMode("raw")}
                    disabled={selectedMeta.length > 1}
                    title={selectedMeta.length > 1 ? "Raw values use different units; switch to indexed" : undefined}
                  >
                    Raw values
                  </button>
                  <button
                    type="button"
                    className="seg__button"
                    aria-pressed={mode === "index"}
                    onClick={() => setMode("index")}
                  >
                    Indexed
                  </button>
                </div>
              </div>
              <div className="grid grid--2">
                <div className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">
                        {selectedMeta.map((indicator) => indicator.label).join(" · ")}
                      </p>
                      <p className="card__meta">
                        {series ? `${series.years.length} recorded years · ${series.continent ?? ""}` : "…"}
                      </p>
                    </div>
                    <span className="badge badge--quiet">observed</span>
                  </div>
                  <div className="card__body">
                    {seriesState === "loading" ? (
                      <ChartSkeleton />
                    ) : seriesState === "error" ? (
                      <ErrorState
                        title="Series unavailable"
                        message={seriesError ?? "Unknown error"}
                        onRetry={() => void loadSeries()}
                      />
                    ) : seriesState === "empty" ? (
                      <EmptyState
                        title="No observations here"
                        message={`${country} has no recorded values for the selected indicators between ${range.start} and ${range.end}. Widen the year range or pick another indicator.`}
                      />
                    ) : series ? (
                      <TrendChart series={series} indicators={selectedMeta} mode={selectedMeta.length > 1 ? "index" : mode} />
                    ) : null}
                  </div>
                </div>

                <div className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">Live air quality</p>
                      <p className="card__meta">Present-day readings, not part of the historical dataset</p>
                    </div>
                  </div>
                  <LivePanel country={country} />
                </div>
              </div>
            </section>

            <section className="section" aria-labelledby="map-heading">
              <div className="section__head">
                <div>
                  <p className="section__eyebrow">03 — Geography</p>
                  <h2 className="section__title" id="map-heading">
                    Where {primaryMeta?.label ?? "the indicator"} lands
                  </h2>
                </div>
                <div className="field" style={{ minWidth: 220 }}>
                  <label className="field__label" htmlFor="map-year">
                    Map year · {mapYear}
                  </label>
                  <input
                    id="map-year"
                    type="range"
                    min={meta.years.min}
                    max={meta.years.max}
                    step={1}
                    value={mapYear}
                    onChange={(event) => setMapYear(Number(event.target.value))}
                  />
                </div>
              </div>
              <div className="grid grid--2">
                <div className="card">
                  <div className="card__head">
                    <p className="card__title">Global comparison</p>
                    <span className="badge badge--quiet">cross-section</span>
                  </div>
                  {snapshotState === "loading" ? (
                    <ChartSkeleton />
                  ) : snapshotState === "error" ? (
                    <ErrorState
                      title="Map data unavailable"
                      message={snapshotError ?? "Unknown error"}
                      onRetry={() => setMapYear((year) => year)}
                    />
                  ) : (
                    <WorldMap
                      snapshot={snapshot}
                      indicator={primaryMeta}
                      year={mapYear}
                      selectedCountry={country}
                      onSelect={setCountry}
                    />
                  )}
                </div>

                <div className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">Ranking</p>
                      <p className="card__meta">Same indicator, same year</p>
                    </div>
                  </div>
                  {rankState === "error" ? (
                    <ErrorState title="Ranking unavailable" message={rankError ?? "Unknown error"} />
                  ) : (
                    <RankingPanel
                      rank={rank}
                      meta={meta}
                      indicatorLabel={primaryMeta?.label ?? ""}
                      year={mapYear}
                      continent={continent}
                      onContinent={setContinent}
                      order={order}
                      onOrder={setOrder}
                      selectedCountry={country}
                      onSelect={setCountry}
                    />
                  )}
                </div>
              </div>
            </section>

            <section className="section" aria-labelledby="model-heading">
              <div className="section__head">
                <div>
                  <p className="section__eyebrow">04 — Model</p>
                  <h2 className="section__title" id="model-heading">
                    Backtest, then forecast
                  </h2>
                </div>
                <p className="section__hint">
                  The last years of the series are held out, the model is scored on them, then refit on everything to
                  project forward. Accuracy numbers always describe unseen years.
                </p>
              </div>
              <div className="card">
                <PredictionPanel country={country} indicators={selectedMeta} models={meta.models} />
              </div>
            </section>

            <section className="section" aria-labelledby="insights-heading">
              <div className="section__head">
                <div>
                  <p className="section__eyebrow">05 — Reading</p>
                  <h2 className="section__title" id="insights-heading">
                    What the numbers say
                  </h2>
                </div>
              </div>
              <div className="grid grid--2">
                <div className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">Computed observations</p>
                      <p className="card__meta">Arithmetic over the selected rows, reproducible from the data</p>
                    </div>
                  </div>
                  <InsightsPanel
                    country={country}
                    indicators={selectedMeta}
                    start={range.start}
                    end={range.end}
                    aiConfigured={meta.ai.configured}
                    aiModel={meta.ai.model}
                  />
                </div>

                <div className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">Download</p>
                      <p className="card__meta">Reports carry the provenance block and model caveats</p>
                    </div>
                  </div>
                  <ExportBar
                    country={country}
                    indicators={indicators}
                    start={range.start}
                    end={range.end}
                    algorithm={meta.models[1]?.key}
                  />
                  <div style={{ marginTop: 12 }}>
                    <p className="card__meta" style={{ marginBottom: 6 }}>
                      API surface used by this page
                    </p>
                    <div className="table-scroll">
                    <table className="table">
                      <tbody>
                        <tr>
                          <td style={{ textAlign: "left" }}>
                            <code>GET /api/meta</code>
                          </td>
                          <td style={{ textAlign: "left" }}>dataset index, indicators, models</td>
                        </tr>
                        <tr>
                          <td style={{ textAlign: "left" }}>
                            <code>GET /api/series</code>
                          </td>
                          <td style={{ textAlign: "left" }}>recorded values for a country</td>
                        </tr>
                        <tr>
                          <td style={{ textAlign: "left" }}>
                            <code>GET /api/global</code>
                          </td>
                          <td style={{ textAlign: "left" }}>cross-section for the map</td>
                        </tr>
                        <tr>
                          <td style={{ textAlign: "left" }}>
                            <code>POST /api/analyze</code>
                          </td>
                          <td style={{ textAlign: "left" }}>holdout backtest and forecast</td>
                        </tr>
                        <tr>
                          <td style={{ textAlign: "left" }}>
                            <code>GET /api/live/air-quality</code>
                          </td>
                          <td style={{ textAlign: "left" }}>live readings from Open-Meteo</td>
                        </tr>
                      </tbody>
                    </table>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <Footer meta={meta} />
          </>
        ) : null}
      </main>
    </div>
  );
}
