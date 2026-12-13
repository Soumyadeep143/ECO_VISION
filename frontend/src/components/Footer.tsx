import type { Meta } from "../types";

export function Footer({ meta }: { meta: Meta }) {
  return (
    <footer className="footer">
      <details className="footer__details">
        <summary>Indicator coverage in the bundled dataset</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Indicator coverage table">
          <table className="table table--stack">
            <caption className="sr-only">
              Every indicator in the bundled dataset with its group, country count, observation count and range.
            </caption>
            <thead>
              <tr>
                <th scope="col">Indicator</th>
                <th scope="col">Group</th>
                <th scope="col">Countries</th>
                <th scope="col">Observations</th>
                <th scope="col">Min</th>
                <th scope="col">Max</th>
              </tr>
            </thead>
            <tbody>
              {meta.indicators.map((indicator) => (
                <tr key={indicator.key}>
                  <th scope="row" data-label="Indicator">
                    {indicator.label}
                  </th>
                  <td data-label="Group">{indicator.group}</td>
                  <td data-label="Countries">{indicator.countries}</td>
                  <td data-label="Observations">{indicator.observations.toLocaleString("en-US")}</td>
                  <td data-label="Min">{indicator.min === null ? "—" : indicator.min.toLocaleString("en-US")}</td>
                  <td data-label="Max">{indicator.max === null ? "—" : indicator.max.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div className="footer__grid">
        <div>
          <p className="footer__title">Data</p>
          <p className="footer__text">
            <code>{meta.dataset.file}</code> · {meta.dataset.coverage}
          </p>
          <p className="footer__text">{meta.dataset.note}</p>
        </div>
        <div>
          <p className="footer__title">Live readings</p>
          <p className="footer__text">
            {meta.live.provider} · {meta.live.dataset}
          </p>
          <p className="footer__text">{meta.live.note}</p>
        </div>
        <div>
          <p className="footer__title">Imagery</p>
          <p className="footer__text">
            Earth: NASA / Apollo 17. Deforestation: NASA STS-46. Photographs: CC0, credited in the field notes.
          </p>
          <p className="footer__text">Illustrative only; no image is used as a data source.</p>
        </div>
        <div>
          <p className="footer__title">Build</p>
          <p className="footer__text">
            EcoVision v{__APP_VERSION__} · API {meta.api_version}
          </p>
          <p className="footer__text">
            <a href="https://github.com/Soumyadeep143/ECO_VISION" target="_blank" rel="noreferrer noopener">
              Repository
            </a>{" "}
            ·{" "}
            <a href="/api/health" target="_blank" rel="noreferrer noopener">
              API health
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
