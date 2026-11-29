export function FlowChart({ points }: { points: { date: string; received: number; sent: number }[] }) {
  if (points.length === 0) return null;
  const max = Math.max(1, ...points.map((point) => Math.max(point.received, point.sent)));
  const width = Math.max(points.length * 18, 120);
  const height = 96;
  return (
    <figure className="chart-surface rounded-3xl border border-line p-5">
      <figcaption className="mb-3 flex items-center justify-between text-xs text-muted">
        <span>Money in and out</span>
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1"><i className="chart-series-a inline-block h-2 w-2 rounded-sm" /> In</span>
          <span className="inline-flex items-center gap-1"><i className="chart-series-b inline-block h-2 w-2 rounded-sm" /> Out</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full" role="img" aria-label="Collections and payouts">
        <line className="chart-grid" x1="0" y1={height - 14} x2={width} y2={height - 14} strokeWidth="1" />
        {points.map((point, index) => {
          const x = index * 18 + 2;
          const inH = (point.received / max) * (height - 22);
          const outH = (point.sent / max) * (height - 22);
          return (
            <g key={`${point.date}-${index}`}>
              <rect className="chart-series-a" x={x} y={height - 14 - inH} width="6" height={Math.max(inH, point.received ? 1 : 0)} rx="1" />
              <rect className="chart-series-b" x={x + 7} y={height - 14 - outH} width="6" height={Math.max(outH, point.sent ? 1 : 0)} rx="1" />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
