import type { Meta, RankResponse } from "../types";
import { formatValue } from "../lib/format";

export function RankingPanel({
  rank,
  meta,
  indicatorLabel,
  flagged,
  flaggedNote,
  year,
  continent,
  onContinent,
  order,
  onOrder,
  selectedCountry,
  onSelect,
}: {
  rank: RankResponse | null;
  meta: Meta;
  indicatorLabel: string;
  flagged?: boolean;
  flaggedNote?: string | null;
  year: number;
  continent: string | null;
  onContinent: (value: string | null) => void;
  order: "desc" | "asc";
  onOrder: (value: "desc" | "asc") => void;
  selectedCountry: string;
  onSelect: (country: string) => void;
}) {
  const rows = rank?.rows ?? [];
  const max = rows.length ? Math.max(...rows.map((row) => Math.abs(row.value))) : 1;

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select
          className="select"
          aria-label="Filter ranking by continent"
          value={continent ?? ""}
          onChange={(event) => onContinent(event.target.value || null)}
          style={{ flex: "1 1 140px" }}
        >
          <option value="">All continents</option>
          {meta.continents.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <div className="seg" role="group" aria-label="Ranking order">
          <button type="button" className="seg__button" aria-pressed={order === "desc"} onClick={() => onOrder("desc")}>
            Highest
          </button>
          <button type="button" className="seg__button" aria-pressed={order === "asc"} onClick={() => onOrder("asc")}>
            Lowest
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="state__body">No countries have a value for this selection.</p>
      ) : (
        <div className="rank-list">
          {rows.map((row) => (
            <button
              type="button"
              key={row.country}
              className="rank-row"
              aria-current={row.country === selectedCountry}
              onClick={() => onSelect(row.country)}
              title={`${row.country} · ${formatValue(row.value)}`}
            >
              <span className="rank-row__bar" style={{ width: `${Math.max(3, (Math.abs(row.value) / max) * 100)}%` }} />
              <span className="rank-row__index">{row.rank}</span>
              <span className="rank-row__name">{row.country}</span>
              <span className="rank-row__value">{formatValue(row.value)}</span>
            </button>
          ))}
        </div>
      )}
      <p className="chart-note">
        {rank ? `${rank.total} countries ranked by ${indicatorLabel}, ${year}.` : "Loading ranking…"}
      </p>
      {flagged ? (
        <p className="chart-note chart-note--strong">
          This ranking orders the recorded values of a flagged column, not a trend: {flaggedNote}
        </p>
      ) : null}
    </div>
  );
}
