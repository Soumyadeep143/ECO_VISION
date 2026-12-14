/** A compact trend line for a stat card. Decorative: the same numbers appear as text. */
export function Sparkline({
  values,
  tone = "moss",
  height = 34,
  variant = "line",
}: {
  values: (number | null)[];
  tone?: "moss" | "sky" | "clay";
  height?: number;
  /** "points" draws the recorded values with no connecting line. */
  variant?: "line" | "points";
}) {
  const points = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (points.length < 2) return <div className="sparkline sparkline--empty" aria-hidden="true" />;

  const width = 120;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = width / (points.length - 1);

  const coords = points.map((value, index) => {
    const x = index * step;
    const y = height - ((value - min) / span) * (height - 4) - 2;
    return [x, y] as const;
  });

  const line = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  const id = `spark-${tone}`;

  if (variant === "points") {
    const inset = 2;
    const spanX = width - inset * 2;
    const stepX = spanX / Math.max(1, points.length - 1);
    return (
      <svg
        className="sparkline sparkline--points"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        {/* Zero-length segments with a round cap, and a non-scaling stroke, so
            the dots stay circular when the viewBox is stretched to the card. */}
        <path
          d={points
            .map((value, index) => {
              const x = inset + index * stepX;
              const y = height - ((value - min) / span) * (height - 4) - 2;
              return `M${x.toFixed(2)} ${y.toFixed(2)}l0.01 0`;
            })
            .join(" ")}
          stroke={`var(--${tone})`}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  return (
    <svg
      className={`sparkline sparkline--${tone}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={coords[coords.length - 1][0]} cy={coords[coords.length - 1][1]} r="2.2" fill="currentColor" />
    </svg>
  );
}
