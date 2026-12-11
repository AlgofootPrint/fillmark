"use client";

import { useEffect, useRef, useState } from "react";
import type { Report } from "@/lib/audit";
import { bps, day, usd } from "@/lib/format";

/**
 * "Since your last check": each live report is remembered in this browser (per wallet, nothing leaves the device).
 * On the next check, Fillmark shows what changed: new swaps, what they cost, and which app took fees on them.
 */
interface Snapshot {
  at: number;
  to: number;
  weightedBps: number | null;
  sigs: string[];
}
const KEY = (w: string) => `fillmark:last:${w}`;

export function SinceLast({ report }: { report: Report }) {
  const [prev, setPrev] = useState<Snapshot | null>(null);
  const done = useRef<Report | null>(null);
  useEffect(() => {
    // Read the previous snapshot once per report, before overwriting it (effects can run twice in development).
    if (report.mode === "replay" || done.current === report) return;
    done.current = report;
    try {
      const raw = localStorage.getItem(KEY(report.wallet));
      if (raw) setPrev(JSON.parse(raw) as Snapshot);
      const snap: Snapshot = {
        at: Date.now(),
        to: report.window.to,
        weightedBps: report.summary.weightedBps,
        sigs: report.rows.map((r) => r.signature).slice(0, 400),
      };
      localStorage.setItem(KEY(report.wallet), JSON.stringify(snap));
    } catch {
      /* storage unavailable: feature simply stays off */
    }
  }, [report]);

  if (report.mode === "replay") return null;
  if (!prev)
    return (
      <p className="since since-first">
        <span className="since-dot" aria-hidden /> Saved on this device. Check this wallet again later and Fillmark shows what your new trades cost and
        which apps took fees on them.
      </p>
    );
  const seen = new Set(prev.sigs);
  const fresh = report.rows.filter((r) => !seen.has(r.signature) && r.blockTime >= prev.to && r.priced);
  const cost = fresh.reduce((s, r) => s + (r.totalCostUsd ?? 0), 0);
  const vol = fresh.reduce((s, r) => s + (r.sold.valueUsd ?? 0), 0);
  const byApp = new Map<string, number>();
  for (const r of fresh) if ((r.appFeeUsd ?? 0) > 0) byApp.set(r.app.name, (byApp.get(r.app.name) ?? 0) + (r.appFeeUsd ?? 0));
  const apps = [...byApp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const nowBps = report.summary.weightedBps;
  return (
    <section className="since panel" aria-label="Since your last check">
      <div className="eyebrow">Since your last check · {day(Math.floor(prev.at / 1000))}</div>
      {fresh.length === 0 ? (
        <p>No new priced swaps since then.</p>
      ) : (
        <p>
          <strong className="num">{fresh.length}</strong> new swap{fresh.length === 1 ? "" : "s"} worth <span className="num">{usd(vol)}</span> cost you{" "}
          <strong className={`num ${cost > 0 ? "leak" : ""}`}>{usd(cost)}</strong>
          {vol > 0 ? <> ({bps((cost / vol) * 1e4)})</> : null}
          {apps.length > 0 && <>. App fees: {apps.map(([n, v]) => `${n} ${usd(v)}`).join(" · ")}</>}.
        </p>
      )}
      {prev.weightedBps !== null && nowBps !== null && (
        <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
          {Math.abs(prev.weightedBps - nowBps) < 0.05 ? (
            <>Your all-window cost is unchanged at <span className="num">{bps(nowBps)}</span>.</>
          ) : (
            <>Your all-window cost moved from <span className="num">{bps(prev.weightedBps)}</span> to <span className="num">{bps(nowBps)}</span>.</>
          )}
        </p>
      )}
    </section>
  );
}
