import type {
  AiSummary,
  CompareResponse,
  CountryProfile,
  AnalyzeResponse,
  GlobalSnapshot,
  InsightsResponse,
  LiveAirQuality,
  Meta,
  RankResponse,
  SeriesResponse,
} from "./types";

export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

/** The API runs on a free instance that sleeps when it has been idle. */
const SLOW_AFTER_MS = 4000;
const REQUEST_TIMEOUT_MS = 75000;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type SlowListener = (active: boolean) => void;
const slowListeners = new Set<SlowListener>();
let slowRequests = 0;

/** Subscribe to "a request has been waiting a while" so the UI can say why. */
export function subscribeSlowRequests(listener: SlowListener): () => void {
  slowListeners.add(listener);
  listener(slowRequests > 0);
  return () => {
    slowListeners.delete(listener);
  };
}

function markSlow(active: boolean) {
  slowRequests = Math.max(0, slowRequests + (active ? 1 : -1));
  slowListeners.forEach((listener) => listener(slowRequests > 0));
}

async function once<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const slowTimer = window.setTimeout(() => markSlow(true), SLOW_AFTER_MS);
  const timeoutTimer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let slow = false;

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, { ...init, signal: controller.signal });
    } catch (error) {
      slow = slowRequests > 0;
      if ((error as Error)?.name === "AbortError") {
        throw new ApiError(
          "The API did not answer within 75 seconds. It runs on a free instance that sleeps when idle, so the first request can take up to a minute to wake it.",
          0,
        );
      }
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
  } finally {
    window.clearTimeout(slowTimer);
    window.clearTimeout(timeoutTimer);
    if (slow) markSlow(false);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await once<T>(path, init);
  } catch (error) {
    // One retry for a network-level failure: a sleeping free instance drops the
    // first connection while it starts. A 4xx is a real answer and is not retried.
    if (error instanceof ApiError && error.status === 0) {
      return once<T>(path, init);
    }
    throw error;
  }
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

export const getCompare = (indicator: string, countries: string[], start: number, end: number) => {
  const search = new URLSearchParams({ indicator, start: String(start), end: String(end) });
  countries.forEach((country) => search.append("country", country));
  return request<CompareResponse>(`/api/compare?${search.toString()}`);
};

export const compareExportUrl = (indicator: string, countries: string[], start: number, end: number) => {
  const search = new URLSearchParams({ indicator, start: String(start), end: String(end) });
  countries.forEach((country) => search.append("country", country));
  return `${API_BASE}/api/export/compare?${search.toString()}`;
};

export const getCountry = (country: string, start: number, end: number) =>
  request<CountryProfile>(`/api/country/${encodeURIComponent(country)}?start=${start}&end=${end}`);

export const countryExportUrls = (country: string, start: number, end: number) => {
  const query = `country=${encodeURIComponent(country)}&start=${start}&end=${end}`;
  return {
    csv: `${API_BASE}/api/export/csv?${query}`,
    png: `${API_BASE}/api/export/png?${query}&indicator=co2_pcap_cons`,
  };
};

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
