export interface IndicatorMeta {
  quality?: IndicatorQuality;
  key: string;
  label: string;
  group: string;
  unit?: string | null;
  unit_note?: string | null;
  environmental: boolean;
  observations: number;
  min: number | null;
  max: number | null;
  countries: number;
}

export interface IndicatorQuality {
  distinct_value_ratio: number;
  countries_with_history: number;
  countries_constant: number;
  share_constant: number;
  verdict: "usable" | "flagged";
  note: string | null;
}

export interface DatasetQuality {
  empty_cells: number;
  cells: number;
  years_covered: number;
  no_missing_values: boolean;
  note: string;
  flagged_indicators: string[];
  indicators: Record<string, IndicatorQuality>;
}

export interface DatasetVerification {
  checked_on: string;
  against: string;
  method: string;
  matches: { column: string; series: string; finding: string }[];
  unmatched: { column: string; series: string; finding: string }[];
  conclusion: string;
}

export interface DatasetInfo {
  name: string;
  file: string;
  coverage: string;
  note: string;
  rows: number;
  country_count: number;
  warnings: string[];
  quality?: DatasetQuality;
  provenance?: {
    name: string;
    file: string;
    coverage: string;
    note: string;
    // Stated origin. The owner confirmed on 15 December 2026 that the dataset
    // is synthetic, so the dashboard states that instead of calling the file's
    // origin unverified.
    kind?: string;
    origin?: {
      kind: string;
      stated_by: string;
      stated_on: string;
      reference: string;
      detail: string;
      supersedes: string;
    };
    verification: DatasetVerification;
  };
}

export interface ModelMeta {
  key: string;
  label: string;
  family: string;
  extrapolates: boolean;
}

export interface Meta {
  countries: string[];
  continents: string[];
  indicators: IndicatorMeta[];
  years: { min: number; max: number; all: number[] };
  dataset: DatasetInfo;
  models: ModelMeta[];
  model_requirements?: { min_observations: number; max_horizon: number; note: string };
  ai: { configured: boolean; model: string | null; note: string | null };
  live: { provider: string; dataset: string; url: string; note: string; endpoint: string };
  rate_limit?: {
    per_minute: number;
    write_per_minute: number;
    scope: string;
    note: string;
  };
  api_version: string;
}

export interface SeriesResponse {
  country: string;
  continent: string | null;
  years: number[];
  series: Record<string, (number | null)[]>;
  counts: Record<string, number>;
  provenance: { name: string; file: string; coverage: string; note: string };
}

export interface CompareCountry {
  country: string;
  continent: string | null;
  values: (number | null)[];
  observations: number;
  sufficient: boolean;
  first: { year: number; value: number } | null;
  latest: { year: number; value: number } | null;
  change: { absolute: number; percent: number | null; from_year: number; to_year: number } | null;
}

export interface CountryIndicator {
  key: string;
  label: string;
  group: string;
  unit: string | null;
  observations: number;
  years_available: number;
  coverage: number;
  missing_years: number[];
  first: { year: number; value: number } | null;
  latest: { year: number; value: number } | null;
  change: { absolute: number; percent: number | null; from_year: number; to_year: number } | null;
}

export interface CountryProfile {
  country: string;
  continent: string | null;
  years: number[];
  indicators: CountryIndicator[];
}

export interface CompareResponse {
  indicator: string;
  indicator_label: string;
  group: string;
  unit: string | null;
  years: number[];
  countries: CompareCountry[];
  provenance: { name: string; file: string; coverage: string; note: string };
}

export interface GlobalSnapshot {
  indicator: string;
  year: number;
  rows: { country: string; continent: string; value: number }[];
  missing: string[];
  value_range: { min: number; max: number } | null;
}

export interface RankResponse {
  indicator: string;
  year: number;
  continent: string | null;
  order: string;
  total: number;
  rows: { country: string; continent: string; value: number; rank: number }[];
}

export interface ModelMetrics {
  r2: number | null;
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  n: number;
}

export interface AnalyzeResult {
  country: string;
  indicator: string;
  algorithm: string;
  algorithm_label: string;
  extrapolates: boolean;
  observed: { years: number[]; values: number[] };
  fitted: { years: number[]; values: number[] };
  forecast: {
    years: number[];
    values: number[];
    lower: number[];
    upper: number[];
    interval_method: string;
  };
  metrics: {
    train: ModelMetrics;
    test: ModelMetrics;
    n_observations: number;
    n_train: number;
    n_test: number;
    test_years: number[];
  };
  caveats: string[];
}

export interface AnalyzeResponse {
  country: string;
  algorithm: string;
  algorithm_label: string;
  horizon: number;
  results: AnalyzeResult[];
  failures: { indicator: string; error: string }[];
}

export interface InsightFact {
  label: string;
  value: string;
  detail: string;
}

export interface Insight {
  indicator: string;
  label: string;
  facts: InsightFact[];
  summary: string;
}

export interface InsightsResponse {
  country: string;
  range: { start: number | null; end: number | null };
  insights: Insight[];
}

export interface LiveAirQuality {
  country: string;
  location: {
    name: string;
    country: string;
    country_code: string;
    latitude: number;
    longitude: number;
    timezone: string;
  };
  current: Record<string, number | null>;
  units: Record<string, string>;
  observed_at: string;
  fetched_at: string;
  source: { provider: string; dataset: string; url: string; note: string };
  cached: boolean;
  stale?: boolean;
  stale_reason?: string | null;
  age_seconds?: number | null;
  /** False when the provider refused and nothing was cached: a state, not an error. */
  available?: boolean;
  reason?: string;
}

export interface AiSummary {
  configured: boolean;
  model: string;
  text: string;
  generated_at: string;
  disclosure: string;
}

export type LoadState = "idle" | "loading" | "ready" | "error" | "empty";
