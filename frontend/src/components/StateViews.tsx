import type { ReactNode } from "react";

export function Skeleton({ className }: { className?: string }) {
  return <div className={`skeleton ${className ?? ""}`} aria-hidden="true" />;
}

export function ChartSkeleton({ variant = "chart" }: { variant?: "chart" | "map" }) {
  return (
    <div style={{ display: "grid", gap: 10 }} aria-hidden="true">
      <Skeleton className="skeleton--title" />
      <Skeleton className={variant === "map" ? "skeleton--map" : "skeleton--chart"} />
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div style={{ display: "grid", gap: 10 }} aria-hidden="true">
      <Skeleton className="skeleton--line" />
      <Skeleton className="skeleton--stat" />
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="state state--error" role="alert">
      <p className="state__title">{title}</p>
      <p className="state__body">{message}</p>
      {onRetry ? (
        <button type="button" className="button" onClick={onRetry}>
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return (
    <div className="state">
      <p className="state__title">{title}</p>
      <p className="state__body">{message}</p>
      {children}
    </div>
  );
}

export function StatusLine({
  busy,
  error,
  children,
}: {
  busy?: boolean;
  error?: boolean;
  children?: ReactNode;
}) {
  if (!busy && !children) return null;
  return (
    <p className={`status-line${error ? " status-line--error" : ""}`} role="status" aria-live="polite">
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </p>
  );
}
