"use client";

import { useEffect, useRef, useState } from "react";
import type { SwapAssessment } from "@/lib/tca/compute";
import { bps, compactUsd, usd } from "@/lib/format";

/** Trade size (log x) vs. cost in bps. Drawn at the container's real pixel width so every trade fits on any screen. */
export function CostScatter({ rows, onSelect, focus }: { rows: SwapAssessment[]; onSelect: (sig: string) => void; focus: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = rows.filter((r) => r.priced && r.totalCostBps !== null && r.sold.valueUsd! > 0);
  if (pts.length < 2) return <p className="muted">Not enough priced swaps to chart.</p>;

  const narrow = width < 640;
  const W = width;
  const H = narrow ? 300 : 320;
  const M = { l: narrow ? 44 : 56, r: narrow ? 16 : 28, t: 30, b: 34 };

  const xs = pts.map((r) => Math.log10(r.sold.valueUsd!));
  const x0 = Math.floor(Math.min(...xs));
  const x1 = Math.max(x0 + 1, Math.ceil(Math.max(...xs)));
  const ys = pts.map((r) => r.totalCostBps!).sort((a, b) => a - b);
  const q = (p: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor(p * (ys.length - 1))))];
  let yMax = Math.max(50, q(0.95) * 1.15);
  let yMin = Math.min(-25, q(0.05) * 1.15);
  const step = [10, 25, 50, 100, 250, 500, 1000, 2500].find((s) => (yMax - yMin) / s <= (narrow ? 5 : 6)) ?? 5000;
  yMax = Math.ceil(yMax / step) * step;
  yMin = Math.floor(yMin / step) * step;

  const sx = (v: number) => M.l + ((v - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (v: number) => M.t + (1 - (Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * (H - M.t - M.b);
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const xTicks: number[] = [];
  for (let e = x0; e <= x1; e++) xTicks.push(e);
  const offScale = pts.filter((r) => r.totalCostBps! > yMax || r.totalCostBps! < yMin).length;

  return (
    <div ref={ref} style={{ marginTop: 12 }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Scatter of all ${pts.length} priced swaps: trade size against cost in basis points`}>
        <text x={M.l} y={10} style={{ fontSize: 10.5 }}>bps vs mark</text>
        <g className="grid">
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} className={v === 0 ? "zero" : undefined} />
              <text x={M.l - 8} y={sy(v) + 3.5} textAnchor="end">{v === 0 ? "mark" : `${v > 0 ? "+" : ""}${v}`}</text>
            </g>
          ))}
          {xTicks.map((e, i) => (
            <text key={e} x={sx(e)} y={H - 10} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}>
              {narrow ? compactUsd(10 ** e) : usd(10 ** e).replace(".00", "")}
            </text>
          ))}
        </g>
        {pts.map((r) => {
          const cx = sx(Math.log10(r.sold.valueUsd!));
          const cy = sy(r.totalCostBps!);
          const clipped = r.totalCostBps! > yMax || r.totalCostBps! < yMin;
          const color = r.sandwich ? "var(--danger)" : r.totalCostBps! > 0 ? "var(--ink)" : "var(--green-ink)";
          const isFocus = focus === r.signature;
          const label = `${r.sold.symbol} to ${r.bought.symbol}, ${usd(r.sold.valueUsd)}, ${bps(r.totalCostBps)}${clipped ? ", off scale" : ""}`;
          return (
            <g
              key={r.signature}
              className="dot"
              tabIndex={0}
              role="button"
              aria-label={label}
              onClick={() => onSelect(r.signature)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(r.signature)}
              style={{ cursor: "pointer" }}
            >
              <title>{label}</title>
              <line x1={cx} x2={cx} y1={sy(0)} y2={cy} stroke={color} strokeOpacity={isFocus ? 0.9 : 0.25} />
              <circle cx={cx} cy={cy} r={12} fill="transparent" />
              <circle cx={cx} cy={cy} r={isFocus ? 8 : narrow ? 5 : 5.5} fill={clipped ? "var(--card)" : color} stroke={color} strokeWidth={clipped ? 2 : 1.5} />
            </g>
          );
        })}
      </svg>
      <p className="muted" style={{ fontSize: 12.5, margin: "6px 0 0" }}>
        All {pts.length} priced swaps shown.{offScale ? ` ${offScale} ${offScale === 1 ? "swap is" : "swaps are"} beyond the scale, drawn as ${offScale === 1 ? "a hollow dot" : "hollow dots"} at the edge.` : ""}
      </p>
    </div>
  );
}
