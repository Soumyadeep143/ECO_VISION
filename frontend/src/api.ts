import type {
  AiSummary,
  AnalyzeResponse,
  GlobalSnapshot,
  InsightsResponse,
  LiveAirQuality,
  Meta,
  RankResponse,
  SeriesResponse,
} from "./types";

export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError("The API could not be reached. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

function query(params: Record<string, string | number | null | undefined>, indicators?: string[]): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
  });
  indicators?.forEach((indicator) => search.append("indicators", indicator));
  const rendered = search.toString();
  return rendered ? `?${rendered}` : "";
}

export const getMeta = () => request<Meta>("/api/meta");

export const getSeries = (country: string, indicators: string[], start: number, end: number) =>
  request<SeriesResponse>(`/api/series${query({ country, start, end }, indicators)}`);

export const getGlobal = (indicator: string, year: number) =>
  request<GlobalSnapshot>(`/api/global${query({ indicator, year })}`);

export const getRank = (indicator: string, year: number, continent: string | null, limit = 12) =>
  request<RankResponse>(`/api/rank${query({ indicator, year, continent, limit })}`);

export const postAnalyze = (body: {
  country: string;
  indicators: string[];
  algorithm: string;
  horizon: number;
}) =>
  request<AnalyzeResponse>("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const postInsights = (body: { country: string; indicators: string[]; start: number; end: number }) =>
  request<InsightsResponse>("/api/insights", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const postAiSummary = (body: { country: string; indicators: string[]; start: number; end: number }) =>
  request<AiSummary>("/api/ai-summary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const getLiveAirQuality = (country: string) =>
  request<LiveAirQuality>(`/api/live/air-quality${query({ country })}`);

export const exportUrl = (
  kind: "csv" | "png" | "pdf" | "json",
  params: { country: string; indicators: string[]; start: number; end: number; algorithm?: string },
) =>
  `${API_BASE}/api/export/${kind}${query(
    { country: params.country, start: params.start, end: params.end, algorithm: params.algorithm },
    params.indicators,
  )}`;
