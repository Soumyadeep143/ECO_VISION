import type { Meta } from "../types";

/**
 * Everything a reader needs to judge the numbers: where they came from, what the
 * models actually do, and the limits that are easy to miss. Written from the
 * API's own metadata rather than from memory.
 */
export function Method({ meta }: { meta: Meta }) {
  return (
    <div className="method">
      <article className="method__card">
        <h3 className="method__title">Where the data comes from</h3>
        <p className="method__text">
          One bundled file, <code>{meta.dataset.file}</code>, shipped inside the API image. It covers{" "}
          {meta.dataset.coverage} and holds {meta.dataset.rows.toLocaleString("en-US")} rows for{" "}
          {meta.dataset.country_count} countries across {meta.indicators.length} indicators.
        </p>
        <ul className="method__list">
          <li>Missing years are gaps, not zeros: charts break the line and tables print a dash.</li>
          <li>No imputation, smoothing or gap filling is applied anywhere in the pipeline.</li>
          <li>
            Units: the source file documents none for its columns, so each indicator carries that statement in the UI
            instead of a unit invented here.
          </li>
          <li>Country names are matched to the 110m basemap where possible; the rest are listed, not hidden.</li>
        </ul>
        {meta.dataset.quality ? (
          <>
            <h4 className="method__title" style={{ fontSize: 14, marginTop: 14 }}>
              What the file itself looks like
            </h4>
            <p className="method__text">
              {meta.dataset.quality.empty_cells === 0
                ? `The file contains no missing cells: 0 of ${meta.dataset.quality.cells.toLocaleString("en-US")} values are empty across ${meta.dataset.quality.years_covered} years. Gaps are drawn wherever they exist, but with this dataset none exist, so any completion happened before the file arrived.`
                : `${meta.dataset.quality.empty_cells.toLocaleString("en-US")} of ${meta.dataset.quality.cells.toLocaleString("en-US")} values are empty; they are drawn as gaps and never filled in.`}
            </p>
            {meta.dataset.quality.flagged_indicators.length ? (
              <ul className="method__list">
                {meta.dataset.quality.flagged_indicators.map((key) => {
                  const entry = meta.dataset.quality?.indicators[key];
                  const label = meta.indicators.find((indicator) => indicator.key === key)?.label ?? key;
                  return (
                    <li key={key}>
                      <strong>{label}</strong> is flagged and marked in the indicator list:{" "}
                      {entry
                        ? `${entry.countries_constant} of ${entry.countries_with_history} countries report one value for every year they cover, so a trend line from it would be an artefact.`
                        : "its values repeat too heavily to support a trend."}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        ) : null}

        {meta.dataset.provenance ? (
          <>
            <h4 className="method__title" style={{ fontSize: 14, marginTop: 14 }}>
              What was checked, and what could not be
            </h4>
            <p className="method__text">
              Spot checked against the {meta.dataset.provenance.verification.against} on{" "}
              {meta.dataset.provenance.verification.checked_on}: {meta.dataset.provenance.verification.method}.
            </p>
            <ul className="method__list">
              {meta.dataset.provenance.verification.matches.map((entry) => (
                <li key={entry.column}>
                  <strong>{entry.column}</strong> matches {entry.series}: {entry.finding}.
                </li>
              ))}
              {meta.dataset.provenance.verification.unmatched.map((entry) => (
                <li key={entry.column}>
                  <strong>{entry.column}</strong> does not match {entry.series}. {entry.finding}
                </li>
              ))}
            </ul>
            <p className="method__text">{meta.dataset.provenance.verification.conclusion}</p>
          </>
        ) : null}
      </article>

      <article className="method__card">
        <h3 className="method__title">What the models do</h3>
        <p className="method__text">
          Every model is scored twice: first on held-out years it never saw, then refit on the full series to project
          forward. The accuracy figures on this page are always the held-out ones.
        </p>
        <ul className="method__list">
          {meta.model_requirements ? (
            <li>
              A series needs at least {meta.model_requirements.min_observations} observations before any model is
              fitted; below that the API refuses the request rather than fitting a line to a handful of points.
            </li>
          ) : null}
          {meta.models.map((model) => (
            <li key={model.key}>
              <strong>{model.label}</strong> · {model.family}
              {model.extrapolates ? " · can project beyond the observed range" : " · fits within the observed range"}
            </li>
          ))}
        </ul>
      </article>

      <article className="method__card">
        <h3 className="method__title">Known limits</h3>
        <ul className="method__list">
          <li>
            The series stop at {meta.years.max}. Anything after that on this page is either a model projection or a
            live reading, and it says which.
          </li>
          <li>
            Live air quality is a model grid point at the country centroid, not a monitoring station, so it describes a
            representative point rather than a city.
          </li>
          <li>
            {meta.ai.configured
              ? `The narrative summary is generated by ${meta.ai.model} and shown unedited; the computed figures above it are the analysis.`
              : "No language model is configured on this deployment, so no AI narrative is produced or faked."}
          </li>
          <li>
            Map boundaries are Natural Earth 1:110m admin-0 in its de-facto representation: they follow effective
            control rather than official claims, and the page takes no position on disputed territory. Areas with
            competing claims are hatched from Natural Earth&apos;s 1:10m disputed-areas layer, simplified to the same
            scale; the hatching marks that claims differ and nothing more. India&apos;s official depiction, for example,
            includes all of Jammu and Kashmir and Aksai Chin, which this basemap hatches and draws under Pakistan and
            China. The map is a locator, not an authority on borders.
          </li>
          <li>Photographs and satellite frames illustrate the systems being measured. They are never used as data.</li>
          {meta.rate_limit ? (
            <li>
              The public API allows {meta.rate_limit.per_minute} requests per minute per client, and{" "}
              {meta.rate_limit.write_per_minute} for model requests; past that it answers 429 with Retry-After. The
              counters live in one API process, so they reset on deploy and are not shared between instances. This is a
              real limit for one instance, not a global quota.
            </li>
          ) : null}
        </ul>
      </article>
    </div>
  );
}
