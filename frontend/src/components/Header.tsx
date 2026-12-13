import type { DatasetInfo } from "../types";

const REPO_URL = "https://github.com/Soumyadeep143/ECO_VISION";

export function Header({
  dataset,
  theme,
  onToggleTheme,
}: {
  dataset: DatasetInfo | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a className="brand" href="#top">
          <span className="brand__mark" aria-hidden="true">
            <svg width="19" height="19" viewBox="0 0 32 32" fill="none">
              <path d="M16 26c0-6.5 3.2-10.8 9.6-11.9-1 7.5-4.3 10.8-9.6 11.9z" fill="#CFF3E2" />
              <path d="M16 26c0-5.4-2.7-9.2-8-10.2.5 6.9 3.7 9.9 8 10.2z" fill="#8FE3BB" />
              <circle cx="16" cy="8.6" r="2.7" fill="#EAF6EE" />
            </svg>
          </span>
          <span>
            <span className="brand__title">EcoVision</span>
            <span className="brand__sub" style={{ display: "block" }}>
              Environmental &amp; economic trends
            </span>
          </span>
        </a>

        <span className="topbar__spacer" />

        <div className="topbar__meta">
          {dataset ? (
            <>
              <span className="chip" title={dataset.file}>
                <span className="chip__dot" aria-hidden="true" />
                {dataset.country_count} countries · {dataset.rows.toLocaleString("en-US")} rows
              </span>
              <span className="chip chip--quiet">{dataset.coverage}</span>
            </>
          ) : (
            <span className="chip chip--quiet">loading dataset…</span>
          )}
          <a className="chip chip--quiet" href={REPO_URL} target="_blank" rel="noreferrer noopener">
            Source
          </a>
          <button
            type="button"
            className="icon-button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
