export function Sparkline({ values, tone = "moss" }: { values: (number | null)[]; tone?: "moss" | "sky" | "clay" }) {
  const clean = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (clean.length < 2) return <div className="sparkline" aria-hidden="true" />;

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || Math.abs(max) || 1;
  const step = clean.length > 1 ? 100 / (clean.length - 1) : 100;
  const points = clean.map((value, index) => {
    const x = index * step;
    const y = 30 - ((value - min) / span) * 26 - 2;
    return [Number(x.toFixed(2)), Number(y.toFixed(2))] as const;
  });
  const line = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`).join(" ");
  const area = `${line} L100 32 L0 32 Z`;
  const color = tone === "sky" ? "var(--sky)" : tone === "clay" ? "var(--clay)" : "var(--moss)";

  return (
    <svg className="sparkline" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="Trend sparkline">
      <path d={area} fill={color} opacity={0.12} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
