import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, getGlobal, getMeta, getRank, getSeries } from "./api";
import type { GlobalSnapshot, Meta, RankResponse, SeriesResponse } from "./types";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { FilterBar } from "./components/FilterBar";
import { StatCards } from "./components/StatCards";
import { RankingPanel } from "./components/RankingPanel";
import { LivePanel } from "./components/LivePanel";
import { InsightsPanel } from "./components/InsightsPanel";
import { ExportBar } from "./components/ExportBar";
import { ComparePanel } from "./components/ComparePanel";
import { CountryDetail } from "./components/CountryDetail";
import { DataCaveat } from "./components/DataCaveat";
import { SavedViews } from "./components/SavedViews";
import { FieldNotes } from "./components/FieldNotes";
import { Method } from "./components/Method";
import { Footer } from "./components/Footer";
import { Reveal } from "./components/Reveal";
import { LazyMount } from "./components/LazyMount";
import { ColdStartNotice } from "./components/ColdStartNotice";
import { buildUrlState, readUrlState } from "./lib/urlState";
import { ChartSkeleton, EmptyState, ErrorState, StatSkeleton } from "./components/StateViews";

// Heavy chart and map libraries load on demand, so the first paint is HTML,
// fonts and one photograph rather than a charting runtime.
const TrendChart = lazy(() => import("./components/TrendChart").then((module) => ({ default: module.TrendChart })));
const WorldMap = lazy(() => import("./components/WorldMap").then((module) => ({ default: module.WorldMap })));
const PredictionPanel = lazy(() =>
  import("./components/PredictionPanel").then((module) => ({ default: module.PredictionPanel })),
);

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

function SectionHead({
  index,
  eyebrow,
  title,
  hint,
  id,
  children,
}: {
  index: string;
  eyebrow: string;
  title: string;
  hint?: string;
  id: string;
  children?: ReactNode;
}) {
  return (
    <Reveal className="section__head">
      <div>
        <p className="section__eyebrow">
          <span className="section__index" aria-hidden="true">
            {index}
          </span>
          {eyebrow}
        </p>
        <h2 className="section__title" id={id}>
          {title}
        </h2>
      </div>
      {hint ? <p className="section__hint">{hint}</p> : children}
    </Reveal>
  );
}

export default function App() {
  const { theme, toggle } = useTheme();

  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaState, setMetaState] = useState<LoadState>("loading");
  const [metaError, setMetaError] = useState<string | null>(null);

  // A link carries the selection, so a shared view opens on what was shared.
  const initialUrl = useMemo(() => readUrlState(window.location.search), []);

  const [country, setCountry] = useState(initialUrl.country ?? "India");
  const [indicators, setIndicators] = useState<string[]>(initialUrl.indicators ?? ["co2_pcap_cons"]);
  const [range, setRange] = useState({ start: initialUrl.start ?? 1998, end: initialUrl.end ?? 2018 });

  const [series, setSeries] = useState<SeriesResponse | null>(null);
  const [seriesState, setSeriesState] = useState<LoadState>("idle");
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [mode, setMode] = useState<"raw" | "index">("raw");

  const [mapYear, setMapYear] = useState(2018);
  const [snapshot, setSnapshot] = useState<GlobalSnapshot | null>(null);
  const [snapshotState, setSnapshotState] = useState<LoadState>("idle");
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [compareCountries, setCompareCountries] = useState<string[]>(initialUrl.compare ?? ["India", "China"]);
  const [compareIndicator, setCompareIndicator] = useState<string>(initialUrl.compareIndicator ?? "co2_pcap_cons");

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
      setRange(() => {
        const start = Math.max(payload.years.min, Math.min(initialUrl.start ?? payload.years.min, payload.years.max));
        const end = Math.max(payload.years.min, Math.min(initialUrl.end ?? payload.years.max, payload.years.max));
        return start < end ? { start, end } : { start: payload.years.min, end: payload.years.max };
      });
      setMapYear(payload.years.max);
      setCountry((current) => (payload.countries.includes(current) ? current : payload.countries[0] ?? current));
      setIndicators((current) => {
        const known = current.filter((key) => payload.indicators.some((entry) => entry.key === key));
        return known.length ? known.slice(0, 3) : [payload.indicators[0].key];
      });
      setCompareCountries((current) => {
        const known = current.filter((name) => payload.countries.includes(name));
        return known.length >= 2 ? known.slice(0, 4) : payload.countries.slice(0, 2);
      });
      setCompareIndicator((current) =>
        payload.indicators.some((entry) => entry.key === current) ? current : payload.indicators[0].key,
      );
    } catch (caught) {
      setMetaError(caught instanceof ApiError ? caught.message : "The dashboard could not load its dataset index.");
      setMetaState("error");
    }
  }, [initialUrl]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const currentSearch = useMemo(
    () =>
      buildUrlState({
        country,
        indicators,
        start: range.start,
        end: range.end,
        compare: compareCountries,
        compareIndicator,
      }),
    [country, indicators, range.start, range.end, compareCountries, compareIndicator],
  );

  // Keep the address bar on the current selection without adding history entries.
  useEffect(() => {
    if (metaState !== "ready") return;
    const search = currentSearch;
    const next = `${window.location.pathname}${search}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, "", next);
  }, [metaState, currentSearch]);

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
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header dataset={meta?.dataset ?? null} theme={theme} onToggleTheme={toggle} />
      <ColdStartNotice />

      <main className="shell" id="main">
        <Hero meta={meta} country={country} onCountry={setCountry} />

        {metaState === "loading" ? (
          <>
            <div className="console console--placeholder" aria-hidden="true">
              <div className="skeleton" style={{ height: 52, borderRadius: 12 }} />
            </div>
            <div className="grid grid--stats" aria-busy="true">
              <StatSkeleton />
              <StatSkeleton />
              <StatSkeleton />
            </div>
          </>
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

            <section className="section" id="overview" aria-labelledby="overview-heading">
              <SectionHead
                index="01"
                eyebrow="Snapshot"
                title={`${country}, ${range.start}–${range.end}`}
                hint="Latest recorded value in the selected range, with the change since the first recorded year. Missing years are skipped, never filled in."
                id="overview-heading"
              />
              {seriesState === "loading" ? (
                <div className="grid grid--stats" aria-busy="true">
                  <StatSkeleton />
                  <StatSkeleton />
                </div>
              ) : (
                <StatCards indicators={selectedMeta} series={series} />
              )}
            </section>

            <DataCaveat meta={meta} />

            <section className="section" id="trend" aria-labelledby="trend-heading">
              <SectionHead
                index="02"
                eyebrow="Trend"
                title="The recorded series"
                hint="Observed values only. A gap in the record is drawn as a gap."
                id="trend-heading"
              >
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
              </SectionHead>

              <div className="grid grid--2 grid--trend">
                <Reveal className="card card--chart">
                  <div className="card__head">
                    <div>
                      <p className="card__title">{selectedMeta.map((indicator) => indicator.label).join(" · ")}</p>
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
                      <LazyMount fallback={<ChartSkeleton />}>
                        <Suspense fallback={<ChartSkeleton />}>
                          <TrendChart
                            series={series}
                            indicators={selectedMeta}
                            mode={selectedMeta.length > 1 ? "index" : mode}
                          />
                        </Suspense>
                      </LazyMount>
                    ) : null}
                  </div>
                </Reveal>

                <Reveal className="card" delay={60}>
                  <div className="card__head">
                    <div>
                      <p className="card__title">Live air quality</p>
                      <p className="card__meta">Present-day readings, not part of the historical dataset</p>
                    </div>
                  </div>
                  <LivePanel country={country} />
                </Reveal>
              </div>
            </section>

            <section className="section" id="geography" aria-labelledby="map-heading">
              <SectionHead
                index="03"
                eyebrow="Geography"
                title={`Where ${primaryMeta?.label ?? "the indicator"} lands`}
                id="map-heading"
              >
                <div className="field field--year-slider">
                  <label className="field__label" htmlFor="map-year">
                    Map year <span className="field__hint">{mapYear}</span>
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
              </SectionHead>

              <div className="grid grid--map">
                <Reveal className="card card--map">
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
                    <LazyMount fallback={<ChartSkeleton variant="map" />}>
                      <Suspense fallback={<ChartSkeleton variant="map" />}>
                        <WorldMap
                          compared={compareCountries}
                          snapshot={snapshot}
                          indicator={primaryMeta}
                          year={mapYear}
                          selectedCountry={country}
                          onSelect={setCountry}
                        />
                      </Suspense>
                    </LazyMount>
                  )}
                </Reveal>

                <Reveal className="card card--rank" delay={60}>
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
                      flagged={primaryMeta?.quality?.verdict === "flagged"}
                      flaggedNote={primaryMeta?.quality?.note ?? null}
                      year={mapYear}
                      continent={continent}
                      onContinent={setContinent}
                      order={order}
                      onOrder={setOrder}
                      selectedCountry={country}
                      onSelect={setCountry}
                    />
                  )}
                </Reveal>
              </div>
            </section>

            <section className="section" id="compare" aria-labelledby="compare-heading">
              <SectionHead
                index="04"
                eyebrow="Compare"
                title="One indicator, several countries"
                hint="The same indicator across up to four countries on the dataset's own year axis. A country missing a year shows a gap, not a borrowed value."
                id="compare-heading"
              />
              <Reveal className="card">
                <ComparePanel
                  meta={meta}
                  countries={compareCountries}
                  onCountries={setCompareCountries}
                  indicator={compareIndicator}
                  onIndicator={setCompareIndicator}
                  start={range.start}
                  end={range.end}
                />
              </Reveal>
            </section>

            <section className="section" id="detail" aria-labelledby="detail-heading">
              <SectionHead
                index="05"
                eyebrow="Detail"
                title="One country, every indicator"
                hint="The whole record for the selected country in the selected years, with the years that carry no value named rather than filled."
                id="detail-heading"
              />
              <Reveal className="card">
                <CountryDetail country={country} start={range.start} end={range.end} meta={meta} />
              </Reveal>
            </section>

            <section className="section" id="model" aria-labelledby="model-heading">
              <SectionHead
                index="06"
                eyebrow="Model"
                title="Backtest, then forecast"
                hint="The last years of the series are held out, the model is scored on them, then refit on everything to project forward. Accuracy numbers always describe unseen years."
                id="model-heading"
              />
              <Reveal className="card">
                <LazyMount fallback={<ChartSkeleton />} rootMargin="800px 0px">
                  <Suspense fallback={<ChartSkeleton />}>
                    <PredictionPanel country={country} indicators={selectedMeta} models={meta.models} />
                  </Suspense>
                </LazyMount>
              </Reveal>
            </section>

            <section className="section" id="reading" aria-labelledby="reading-heading">
              <SectionHead
                index="07"
                eyebrow="Reading"
                title="What the numbers say"
                hint="Arithmetic over the selected rows, reproducible from the data, with a downloadable copy of the same figures."
                id="reading-heading"
              />
              <div className="grid grid--2">
                <Reveal className="card">
                  <div className="card__head">
                    <div>
                      <p className="card__title">Computed observations</p>
                      <p className="card__meta">Every figure below is arithmetic over the selected rows</p>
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
                </Reveal>

                <Reveal className="card" delay={60}>
                  <div className="card__head">
                    <div>
                      <p className="card__title">Download</p>
                      <p className="card__meta">Reports carry the provenance block and model caveats</p>
                    </div>
                  </div>
                  <SavedViews currentSearch={currentSearch} />
                  <ExportBar
                    country={country}
                    indicators={indicators}
                    start={range.start}
                    end={range.end}
                    algorithm={meta.models[1]?.key}
                  />
                  <div className="api-block">
                    <p className="card__meta">API surface used by this page</p>
                    <dl className="api-list">
                      <div>
                        <dt>
                          <code>GET /api/meta</code>
                        </dt>
                        <dd>dataset index, indicators, models</dd>
                      </div>
                      <div>
                        <dt>
                          <code>GET /api/series</code>
                        </dt>
                        <dd>recorded values for a country</dd>
                      </div>
                      <div>
                        <dt>
                          <code>GET /api/global</code>
                        </dt>
                        <dd>cross-section for the map</dd>
                      </div>
                      <div>
                        <dt>
                          <code>POST /api/analyze</code>
                        </dt>
                        <dd>holdout backtest and forecast</dd>
                      </div>
                      <div>
                        <dt>
                          <code>GET /api/live/air-quality</code>
                        </dt>
                        <dd>live readings from Open-Meteo</dd>
                      </div>
                    </dl>
                  </div>
                </Reveal>
              </div>
            </section>

            <FieldNotes />

            <section className="section" id="method" aria-labelledby="method-heading">
              <SectionHead
                index="08"
                eyebrow="Method"
                title="Provenance and limits"
                hint="What this dashboard can and cannot tell you, stated where it can be checked."
                id="method-heading"
              />
              <Reveal>
                <Method meta={meta} />
              </Reveal>
            </section>

          </>
        ) : null}
      </main>
      {meta ? <Footer meta={meta} /> : null}
    </div>
  );
}
