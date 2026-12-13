import type { Meta } from "../types";

export function Footer({ meta }: { meta: Meta }) {
  return (
    <footer className="footer">
      <details>
        <summary style={{ cursor: "pointer", color: "var(--ink-soft)" }}>Indicator coverage in the bundled dataset</summary>
        <div className="table-scroll">
        <table className="table" style={{ marginTop: 10 }}>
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
                <td style={{ textAlign: "left" }}>{indicator.label}</td>
                <td style={{ textAlign: "left" }}>{indicator.group}</td>
                <td>{indicator.countries}</td>
                <td>{indicator.observations.toLocaleString()}</td>
                <td>{indicator.min === null ? "—" : indicator.min.toLocaleString()}</td>
                <td>{indicator.max === null ? "—" : indicator.max.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </details>

      <div className="footer__row">
        <span>
          Data: <code>{meta.dataset.file}</code> · {meta.dataset.coverage} · {meta.dataset.note}
        </span>
        <span>
          API <code>/api/health</code> · <code>/api/meta</code>
        </span>
      </div>
      <div className="footer__row">
        <span>
          EcoVision <span title="Frontend build version">v{__APP_VERSION__}</span> · rebuilt December 2026 · React, Vite,
          Flask, scikit-learn
        </span>
        <a href="https://github.com/Soumyadeep143/ECO_VISION" target="_blank" rel="noreferrer noopener">
          Repository
        </a>
      </div>
    </footer>
  );
}
