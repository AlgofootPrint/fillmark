"use client";

import { useState } from "react";
import type { DrillOutcome, Snapshot } from "@/lib/drills";
import { bps, short, usd } from "@/lib/format";

type Item = { id: string; title: string; fault: string; expected: string };
type RunState = { status: "idle" } | { status: "running" } | { status: "done"; out: DrillOutcome } | { status: "error"; message: string };

export function DrillsView({ drills }: { drills: Item[] }) {
  const [runs, setRuns] = useState<Record<string, RunState>>({});
  const run = async (id: string) => {
    setRuns((r) => ({ ...r, [id]: { status: "running" } }));
    try {
      const res = await fetch(`/api/drills?id=${id}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setRuns((r) => ({ ...r, [id]: { status: "done", out: j } }));
    } catch (e) {
      setRuns((r) => ({ ...r, [id]: { status: "error", message: (e as Error).message } }));
    }
  };
  const runAll = async () => {
    for (const d of drills) await run(d.id);
  };
  const done = Object.values(runs).filter((r) => r.status === "done") as { status: "done"; out: DrillOutcome }[];
  const passed = done.filter((r) => r.out.pass).length;

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", margin: "8px 0 24px" }}>
        <button className="btn" type="button" onClick={runAll}>
          Run all {drills.length} drills
        </button>
        <span className="muted num" aria-live="polite" style={{ fontSize: 14 }}>
          {done.length ? `${passed}/${done.length} passed` : "Not run yet"}
        </span>
      </div>
      <ol className="plain" style={{ display: "grid", gap: 16, listStyle: "none", padding: 0, margin: 0 }}>
        {drills.map((d, i) => {
          const st = runs[d.id] ?? { status: "idle" };
          return (
            <li key={d.id} className="panel" id={d.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
                <div style={{ maxWidth: 720, minWidth: 0, overflowWrap: "anywhere" }}>
                  <div className="eyebrow">Drill {String(i + 1).padStart(2, "0")}</div>
                  <h3 style={{ marginBottom: 6 }}>{d.title}</h3>
                  <p style={{ margin: "0 0 4px", fontSize: 14.5 }}>
                    <strong>Fault:</strong> {d.fault}
                  </p>
                  <p className="muted" style={{ margin: 0, fontSize: 14.5 }}>
                    <strong style={{ color: "var(--ink-2)" }}>Expected:</strong> {d.expected}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {st.status === "done" && <span className={`badge ${st.out.pass ? "badge-ok pass-glow" : "badge-leak"}`}>{st.out.pass ? "pass" : "fail"}</span>}
                  <button className="btn btn-ghost btn-small" type="button" onClick={() => run(d.id)} disabled={st.status === "running"}>
                    {st.status === "running" ? "Running…" : st.status === "done" ? "Run again" : "Run drill"}
                  </button>
                </div>
              </div>
              {st.status === "error" && <p className="notice err" style={{ marginTop: 16 }}>{st.message}</p>}
              {st.status === "done" && <Result out={st.out} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Result({ out }: { out: DrillOutcome }) {
  return (
    <div className="grid-2" style={{ marginTop: 20, animation: "rise 240ms var(--ease-out) both" }}>
      <div>
        <div className="table-scroll">
          <table className="mini-table drill-table">
            <thead>
              <tr>
                <th scope="col"> </th>
                <th scope="col" className="r">Healthy</th>
                <th scope="col" className="r">This drill</th>
              </tr>
            </thead>
            <tbody>
              <Cmp label="Swaps priced" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? `${s.priced}/${s.swaps}` : "—")} />
              <Cmp label="Total cost" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? usd(s.totalCostUsd) : "—")} />
              <Cmp label="Weighted cost" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? bps(s.weightedBps) : "—")} />
              <Cmp label="Matched by Coingecko" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? String(s.reconciled) : "—")} />
              <Cmp label="Partial / unavailable" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? `${s.partial} / ${s.unavailable}` : "—")} />
              <Cmp label="Off-pool fees" a={out.healthy} b={out.drilled} f={(s) => (s.ok ? usd(s.offPoolUsd) : "—")} />
              {!out.drilled.ok && (
                <tr>
                  <td>Error</td>
                  <td className="r muted">—</td>
                  <td className="r leak" style={{ fontSize: 13, whiteSpace: "normal", overflowWrap: "anywhere" }}>{out.drilled.error}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {out.focus && (
          <p style={{ fontSize: 13.5, marginTop: 12 }} className="muted">
            Swap <a className="num" href={`https://solscan.io/tx/${out.focus.signature}`} target="_blank" rel="noreferrer">{short(out.focus.signature, 8)}</a>:{" "}
            <span className="gain">{out.focus.before}</span> → <span className="leak">{out.focus.after}</span>
          </p>
        )}
      </div>
      <ul className="plain" style={{ display: "grid", gap: 10, alignContent: "start" }}>
        {out.checks.map((c) => (
          <li key={c.label} style={{ display: "grid", gridTemplateColumns: "20px 1fr", gap: 8, fontSize: 14.5 }}>
            <span aria-hidden className={c.pass ? "gain" : "leak"} style={{ fontFamily: "var(--f-mono)" }}>{c.pass ? "✓" : "✗"}</span>
            <span>
              <span className="sr-only">{c.pass ? "Pass: " : "Fail: "}</span>
              {c.label}
              <span className="muted num" style={{ display: "block", fontSize: 12.5, wordBreak: "break-word" }}>{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cmp({ label, a, b, f }: { label: string; a: Snapshot; b: Snapshot; f: (s: Snapshot) => string }) {
  const va = f(a);
  const vb = f(b);
  return (
    <tr>
      <td>{label}</td>
      <td className="r num">{va}</td>
      <td className={`r num ${va !== vb ? "leak" : ""}`}>{vb}</td>
    </tr>
  );
}
