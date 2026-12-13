import { useCallback, useEffect, useState } from "react";
import { ApiError, postAiSummary, postInsights } from "../api";
import type { AiSummary, IndicatorMeta, InsightsResponse } from "../types";
import { formatTimestamp } from "../lib/format";
import { ErrorState, Skeleton, StatusLine } from "./StateViews";

export function InsightsPanel({
  country,
  indicators,
  start,
  end,
  aiConfigured,
  aiModel,
}: {
  country: string;
  indicators: IndicatorMeta[];
  start: number;
  end: number;
  aiConfigured: boolean;
  aiModel: string | null;
}) {
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const [ai, setAi] = useState<AiSummary | null>(null);
  const [aiState, setAiState] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [aiError, setAiError] = useState<string | null>(null);

  const keys = indicators.map((indicator) => indicator.key);
  const keySignature = keys.join(",");

  const load = useCallback(async () => {
    if (!keys.length) return;
    setState("loading");
    setError(null);
    try {
      const payload = await postInsights({ country, indicators: keys, start, end });
      setData(payload);
      setState("ready");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Insights could not be computed.");
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, keySignature, start, end]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setAi(null);
    setAiState("idle");
    setAiError(null);
  }, [country, keySignature, start, end]);

  async function generate() {
    setAiState("loading");
    setAiError(null);
    try {
      const payload = await postAiSummary({ country, indicators: keys, start, end });
      setAi(payload);
      setAiState("ready");
    } catch (caught) {
      setAiError(caught instanceof ApiError ? caught.message : "The AI narrative could not be generated.");
      setAiState("error");
    }
  }

  return (
    <div className="insight-list">
      {state === "loading" ? (
        <div style={{ display: "grid", gap: 10 }} aria-busy="true">
          <Skeleton className="skeleton--title" />
          <Skeleton className="skeleton--line" />
          <Skeleton className="skeleton--stat" />
        </div>
      ) : state === "error" ? (
        <ErrorState title="Insights unavailable" message={error ?? "Unknown error"} onRetry={() => void load()} />
      ) : data ? (
        data.insights.map((insight) => (
          <div className="insight" key={insight.indicator}>
            <div className="insight__head">
              <span className="insight__label">{insight.label}</span>
              <span className="badge badge--quiet">computed</span>
            </div>
            <p className="insight__summary">{insight.summary}</p>
            {insight.facts.length ? (
              <div className="fact-grid">
                {insight.facts.map((fact) => (
                  <div className="fact-card" key={fact.label}>
                    <span className="fact-card__label">{fact.label}</span>
                    <span className="fact-card__value">{fact.value}</span>
                    <span className="fact-card__detail">{fact.detail}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ))
      ) : null}

      <hr className="divider" />

      {aiConfigured ? (
        <div className="ai-block">
          <div className="insight__head">
            <span className="insight__label">Narrative summary</span>
            <span className="badge badge--model">Gemini · {aiModel}</span>
          </div>
          {ai ? (
            <>
              <p className="ai-block__text">{ai.text}</p>
              <p className="ai-block__note">
                {ai.disclosure} Generated {formatTimestamp(ai.generated_at)}. Numbers in it come from the same series
                shown above.
              </p>
            </>
          ) : (
            <p className="ai-block__note">
              Sends only the selected series and the computed figures above to the model, then shows the reply
              unedited.
            </p>
          )}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="button" onClick={() => void generate()} disabled={aiState === "loading"}>
              {aiState === "loading" ? "Writing…" : ai ? "Regenerate" : "Generate narrative"}
            </button>
            <StatusLine busy={aiState === "loading"} error={aiState === "error"}>
              {aiState === "error" ? aiError : null}
            </StatusLine>
          </div>
        </div>
      ) : (
        <div className="ai-block">
          <div className="insight__head">
            <span className="insight__label">Narrative summary</span>
            <span className="badge badge--quiet">not configured</span>
          </div>
          <p className="ai-block__note">
            This deployment has no <code>GEMINI_API_KEY</code>, so no AI-written paragraph is produced or faked. The
            computed figures above are the full analysis. Set the variable on the API service to enable it.
          </p>
        </div>
      )}
    </div>
  );
}
