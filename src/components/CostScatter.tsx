"use client";

import type { SwapAssessment } from "@/lib/tca/compute";
import { bps, usd } from "@/lib/format";

const W = 1000;
const H = 300;
const M = { l: 56, r: 16, t: 16, b: 36 };

export function CostScatter({ rows, onSelect, focus }: { rows: SwapAssessment[]; onSelect: (sig: string) => void; focus: string | null }) {
  const pts = rows.filter((r) => r.priced && r.totalCostBps !== null && r.sold.valueUsd! > 0);
  if (pts.length < 2) return <p className="muted">Not enough priced swaps to chart.</p>;

  const xs = pts.map((r) => Math.log10(r.sold.valueUsd!));
  const x0 = Math.floor(Math.min(...xs));
  const x1 = Math.ceil(Math.max(...xs)) === x0 ? x0 + 1 : Math.ceil(Math.max(...xs));
  const ys = pts.map((r) => r.totalCostBps!).sort((a, b) => a - b);
  const q = (p: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor(p * (ys.length - 1))))];
  let yMax = Math.max(50, q(0.95) * 1.15);
  let yMin = Math.min(-25, q(0.05) * 1.15);
  const niceStep = (span: number) => [10, 25, 50, 100, 250, 500, 1000, 2500].find((s) => span / s <= 6) ?? 5000;
  const step = niceStep(yMax - yMin);
  yMax = Math.ceil(yMax / step) * step;
  yMin = Math.floor(yMin / step) * step;

  const sx = (v: number) => M.l + ((v - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (v: number) => M.t + (1 - (Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * (H - M.t - M.b);
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const xTicks: number[] = [];
  for (let e = x0; e <= x1; e++) xTicks.push(e);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Scatter of ${pts.length} swaps: trade size against cost in basis points`} style={{ marginTop: 12 }}>
      <g className="grid">
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} className={v === 0 ? "zero" : undefined} />
            <text x={M.l - 8} y={sy(v) + 3.5} textAnchor="end">{v === 0 ? "mark" : `${v > 0 ? "+" : ""}${v}`}</text>
          </g>
        ))}
        {xTicks.map((e) => (
          <text key={e} x={sx(e)} y={H - 12} textAnchor="middle">{usd(10 ** e).replace(".00", "")}</text>
        ))}
      </g>
      <text x={M.l} y={10} style={{ fontSize: 10 }}>bps</text>
      {pts.map((r) => {
        const cx = sx(Math.log10(r.sold.valueUsd!));
        const cy = sy(r.totalCostBps!);
        const clipped = r.totalCostBps! > yMax || r.totalCostBps! < yMin;
        const color = r.sandwich ? "var(--ink)" : r.totalCostBps! > 0 ? "var(--leak)" : "var(--gain)";
        const isFocus = focus === r.signature;
        return (
          <g key={r.signature}>
            <line x1={cx} x2={cx} y1={sy(0)} y2={cy} stroke={color} strokeOpacity={isFocus ? 0.9 : 0.25} />
            <circle
              cx={cx}
              cy={cy}
              r={isFocus ? 8 : 5.5}
              fill={clipped ? "var(--card)" : color}
              stroke={color}
              strokeWidth={clipped ? 2 : 1.5}
              style={{ cursor: "pointer" }}
              tabIndex={0}
              role="button"
              aria-label={`${r.sold.symbol} to ${r.bought.symbol}, ${usd(r.sold.valueUsd)}, ${bps(r.totalCostBps)}`}
              onClick={() => onSelect(r.signature)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(r.signature)}
            >
              <title>{`${r.sold.symbol} → ${r.bought.symbol} · ${usd(r.sold.valueUsd)} · ${bps(r.totalCostBps, true)}${clipped ? " (off scale)" : ""}`}</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}
