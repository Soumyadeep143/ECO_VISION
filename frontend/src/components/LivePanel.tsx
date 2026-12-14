import { useCallback, useEffect, useState } from "react";
import { ApiError, getLiveAirQuality } from "../api";
import type { LiveAirQuality } from "../types";
import { eaqiBand, formatAge, formatObservationTime, formatTimestamp, formatValue } from "../lib/format";
import { ErrorState, Skeleton } from "./StateViews";

const POLLUTANTS: { key: string; label: string }[] = [
  { key: "pm2_5", label: "PM2.5" },
  { key: "pm10", label: "PM10" },
  { key: "nitrogen_dioxide", label: "NO₂" },
  { key: "sulphur_dioxide", label: "SO₂" },
  { key: "ozone", label: "O₃" },
  { key: "carbon_monoxide", label: "CO" },
];

export function LivePanel({ country }: { country: string }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<LiveAirQuality | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setError(null);
    try {
      const payload = await getLiveAirQuality(country);
      setData(payload);
      setState("ready");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Live data could not be loaded.");
      setState("error");
    }
  }, [country]);

  useEffect(() => {
    void load();
  }, [load]);

  // The unavailable payload carries no readings at all, so every read of
  // `current` has to tolerate its absence rather than crash the page.
  const aqi = data?.current?.european_aqi ?? null;
  const band = eaqiBand(aqi);

  return (
    <div className="live">
      <div className="live__head">
        <div>
          {state === "ready" && data?.available === false ? (
            <span className="badge badge--quiet">Not available</span>
          ) : state === "ready" && data?.stale ? (
            <span className="badge badge--warn">Stale</span>
          ) : state === "ready" ? (
            <span className="badge badge--live">
              <span className="badge__pulse" aria-hidden="true" />
              Live
            </span>
          ) : state === "error" ? (
            <span className="badge badge--quiet">Upstream unavailable</span>
          ) : (
            <span className="badge badge--quiet">
              <span className="spinner" aria-hidden="true" />
              Connecting
            </span>
          )}
          <p className="card__meta" style={{ marginTop: 6 }}>
            {data?.available === false
              ? "The live provider has not answered. Nothing is being estimated in its place."
              : `Model grid point ${data?.location?.latitude?.toFixed(2)}, ${data?.location?.longitude?.toFixed(2)} · country centroid of ${data?.location?.name ?? country}`}
          </p>
        </div>
        <button type="button" className="button button--quiet" onClick={() => void load()} disabled={state === "loading"}>
          Refresh
        </button>
      </div>

      {state === "loading" ? (
        <div style={{ display: "grid", gap: 10 }} aria-busy="true">
          <Skeleton className="skeleton--stat" />
          <Skeleton className="skeleton--line" />
        </div>
      ) : state === "error" ? (
        <ErrorState
          title="Live air quality unavailable"
          message={`${error ?? "The upstream provider did not answer."} The rest of the dashboard still works; nothing is being estimated in its place.`}
          onRetry={() => void load()}
        />
      ) : data && data.available === false ? (
        <div className="live__unavailable" role="status">
          <p>
            <strong>No live reading right now.</strong> {data.reason ?? "The provider did not answer."} The rest of the
            dashboard still works, and nothing is being estimated in its place.
          </p>
          <p className="source-line">
            <span>
              Source:{" "}
              <a href={data.source.url} target="_blank" rel="noreferrer noopener">
                {data.source.provider}
              </a>{" "}
              · {data.source.dataset}
            </span>
            <span>Checked {formatTimestamp(data.fetched_at)}</span>
          </p>
          <p className="chart-note">{data.source.note}</p>
        </div>
      ) : data ? (
        <>
          <div className="live__aqi">
            <span className="live__value">{aqi === null ? "—" : Math.round(aqi)}</span>
            <span className="live__band" data-tone={band.tone}>
              {band.label}
            </span>
          </div>
          <p className="chart-note">
            European AQI · US AQI {data.current.us_aqi ?? "—"} · measured{" "}
            {formatObservationTime(data.observed_at)} {data.location.timezone ? `(${data.location.timezone})` : ""}
          </p>

          {data.stale ? (
            <p className="live__stale" role="status">
              <strong>Stale reading.</strong> The provider is unavailable right now
              {data.stale_reason ? ` (${data.stale_reason})` : ""}. These are the last values we received, observed{" "}
              {formatObservationTime(data.observed_at)}, not a current measurement.
              {typeof data.age_seconds === "number" ? ` We received it ${formatAge(data.age_seconds)}.` : ""}
            </p>
          ) : null}

          <div className="pollutant-grid">
            {POLLUTANTS.map((pollutant) => (
              <div className="pollutant" key={pollutant.key}>
                <span className="pollutant__key">{pollutant.label}</span>
                <span className="pollutant__value">{formatValue(data.current[pollutant.key], 1)}</span>
                <span className="pollutant__unit">{data.units[pollutant.key] ?? ""}</span>
              </div>
            ))}
          </div>

          <p className="source-line">
            <span>
              Source:{" "}
              <a href={data.source.url} target="_blank" rel="noreferrer noopener">
                {data.source.provider}
              </a>{" "}
              · {data.source.dataset}
            </span>
            <span>Fetched {formatTimestamp(data.fetched_at)}</span>
          </p>
          <p className="chart-note">{data.source.note}</p>
        </>
      ) : null}
    </div>
  );
}
