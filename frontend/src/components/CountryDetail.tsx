import { useCallback, useEffect, useState } from "react";
import { ApiError, getCountry, countryExportUrls } from "../api";
import type { CountryProfile, Meta } from "../types";
import { formatDelta, formatPercent, formatValue } from "../lib/format";
import { ChartSkeleton, ErrorState } from "./StateViews";

/**
 * One country's whole record on one screen, served by a single request.
 *
 * Every row states how many of the years in the range carry a value and which
 * ones do not, so a complete-looking line and an incomplete one are told apart
 * without opening the data.
 */
export function CountryDetail({
  country,
  start,
  end,
  meta,
}: {
  country: string;
  start: number;
  end: number;
  meta: Meta;
}) {
  const [profile, setProfile] = useState<CountryProfile | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setError(null);
    try {
      const payload = await getCountry(country, start, end);
      setProfile(payload);
      setState("ready");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "This country's record could not be loaded.");
      setState("error");
    }
  }, [country, start, end]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") return <ChartSkeleton />;
  if (state === "error") {
    return <ErrorState title="Country record unavailable" message={error ?? "Unknown error"} onRetry={() => void load()} />;
  }
  if (!profile) return null;

  const exports = countryExportUrls(country, start, end);
  const flagged = new Set(meta.dataset.quality?.flagged_indicators ?? []);

  return (
    <div className="detail">
      <div className="detail__head">
        <div>
          <p className="detail__title">
            {profile.country}
            {profile.continent ? <span className="detail__continent"> · {profile.continent}</span> : null}
          </p>
          <p className="chart-note">
            {profile.years.length ? `${profile.years[0]}–${profile.years[profile.years.length - 1]}` : "no years"} ·{" "}
            {profile.indicators.length} indicators · every value below comes from `/api/country`
          </p>
        </div>
        <div className="detail__exports">
          <a className="button button--quiet" href={exports.csv} target="_blank" rel="noreferrer noopener">
            Download CSV
          </a>
          <a className="button button--quiet" href={exports.png} target="_blank" rel="noreferrer noopener">
            Download chart
          </a>
        </div>
      </div>

      <div className="table-scroll" tabIndex={0} role="region" aria-label={`${profile.country} indicator table`}>
        <table className="table table--stack">
          <caption className="sr-only">
            Every indicator for {profile.country} in the selected years, with the latest recorded value, the change since
            the first recorded year, and how many of the years carry a value
          </caption>
          <thead>
            <tr>
              <th scope="col">Indicator</th>
              <th scope="col">Latest</th>
              <th scope="col">Change</th>
              <th scope="col">Years recorded</th>
              <th scope="col">Missing</th>
            </tr>
          </thead>
          <tbody>
            {profile.indicators.map((indicator) => (
              <tr key={indicator.key}>
                <th scope="row" data-label="Indicator">
                  {indicator.label}
                  {flagged.has(indicator.key) ? (
                    <span className="detail__flag" title="This column repeats one value for many countries, so it is not plottable as a trend">
                      {" "}
                      flagged
                    </span>
                  ) : null}
                </th>
                <td data-label="Latest">
                  {indicator.latest ? `${formatValue(indicator.latest.value)} (${indicator.latest.year})` : "—"}
                </td>
                <td data-label="Change">
                  {indicator.change ? (
                    <>
                      {formatDelta(indicator.change.absolute)}
                      {indicator.change.percent !== null ? ` (${formatPercent(indicator.change.percent)})` : ""} since{" "}
                      {indicator.change.from_year}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td data-label="Years recorded">
                  {indicator.observations} of {indicator.years_available}
                </td>
                <td data-label="Missing">
                  {indicator.missing_years.length ? indicator.missing_years.join(", ") : "none"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="chart-note">
        Missing years are listed rather than filled. A flagged indicator is still shown because the country may have
        real variation in it, but the column as a whole cannot carry a trend comparison.
      </p>
    </div>
  );
}
