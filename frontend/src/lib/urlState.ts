/**
 * The dashboard's selection lives in the URL, so a view can be bookmarked,
 * shared and reloaded without losing what the reader was looking at. Unknown
 * values are dropped against the API's own metadata rather than trusted.
 */
export interface UrlState {
  country?: string;
  indicators?: string[];
  start?: number;
  end?: number;
  compare?: string[];
  compareIndicator?: string;
}

export interface ShareableState {
  country: string;
  indicators: string[];
  start: number;
  end: number;
  compare: string[];
  compareIndicator: string;
}

function year(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1900 && value <= 2100 ? value : undefined;
}

export function readUrlState(search: string): UrlState {
  const params = new URLSearchParams(search);
  const indicators = params.getAll("indicator").map((key) => key.trim()).filter(Boolean);
  const compare = (params.get("compare") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  return {
    country: params.get("country")?.trim() || undefined,
    indicators: indicators.length ? indicators : undefined,
    start: year(params.get("start")),
    end: year(params.get("end")),
    compare: compare.length ? compare : undefined,
    compareIndicator: params.get("compare_indicator")?.trim() || undefined,
  };
}

export function buildUrlState(state: ShareableState): string {
  const params = new URLSearchParams();
  params.set("country", state.country);
  state.indicators.forEach((key) => params.append("indicator", key));
  params.set("start", String(state.start));
  params.set("end", String(state.end));
  if (state.compare.length >= 2) params.set("compare", state.compare.join(","));
  params.set("compare_indicator", state.compareIndicator);
  return `?${params.toString()}`;
}
