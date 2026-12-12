"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AuditEvent, Report } from "@/lib/audit";
import { bps, day, short, usd } from "@/lib/format";
import { WalletForm } from "./WalletForm";
import { CostScatter } from "./CostScatter";
import { Ledger } from "./Ledger";
import { SizeGuardPanel, TokenTable } from "./Panels";
import { HeadlineRuler } from "./Ruler";
import { SealButton } from "./SealButton";
import { SinceLast } from "./SinceLast";
import { DemoVideo } from "./DemoVideo";

const STAGES = [
  { id: "signatures", label: "Reading transaction history from Solana" },
  { id: "transactions", label: "Decoding balance changes in every transaction" },
  { id: "tokens", label: "Fetching token data from Coingecko" },
  { id: "prices", label: "Loading minute-by-minute Coingecko prices" },
  { id: "reconcile", label: "Reconciling fills with Coingecko's trade index" },
  { id: "mev", label: "Scanning same-block trades for sandwich patterns" },
];

type State =
  | { phase: "idle" }
  | { phase: "running"; stage: string; detail?: string; progress?: { done: number; total: number }; seen: string[] }
  | { phase: "done"; report: Report }
  | { phase: "error"; message: string; code?: string };

export function ReportView() {
  const params = useSearchParams();
  const wallet = params.get("wallet") ?? "";
  const demo = params.get("demo") === "1";
  const deep = params.get("deep") === "1";
  const [state, setState] = useState<State>({ phase: "idle" });
  const started = useRef("");

  useEffect(() => {
    const key = demo ? "demo" : `${wallet}:${deep ? 300 : 120}`;
    if (!key || started.current === key) return;
    started.current = key;
    const ctrl = new AbortController();
    setState({ phase: "running", stage: "signatures", seen: [] });
    (async () => {
      try {
        const res = await fetch(demo ? "/api/audit?demo=1" : `/api/audit?wallet=${encodeURIComponent(wallet)}${deep ? "&max=300" : ""}`, { signal: ctrl.signal });
        if (!res.body) throw new Error("No response from the audit service.");
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as AuditEvent;
            setState((prev) => reduce(prev, ev));
          }
        }
        if (buf.trim()) setState((prev) => reduce(prev, JSON.parse(buf) as AuditEvent));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ phase: "error", message: (e as Error).message });
      }
    })();
    return () => ctrl.abort();
  }, [wallet, demo, deep]);

  if (!wallet && !demo) {
    return (
      <div className="wrap" style={{ padding: "72px 0" }}>
        <div className="eyebrow">Execution report</div>
        <h1 className="display" style={{ fontSize: 48, margin: "12px 0 24px" }}>Which wallet should we audit?</h1>
        <div style={{ maxWidth: 640 }}>
          <WalletForm />
        </div>
      </div>
    );
  }
  if (state.phase === "error") return <ErrorView message={state.message} code={state.code} wallet={wallet} />;
  if (state.phase !== "done") return <Progress state={state} wallet={demo ? "recorded demo wallet" : wallet} />;
  return <ReportBody report={state.report} demo={demo} />;
}

function reduce(prev: State, ev: AuditEvent): State {
  if (ev.type === "result") return { phase: "done", report: ev.report };
  if (ev.type === "error") return { phase: "error", message: ev.message, code: ev.code };
  const seen = prev.phase === "running" ? prev.seen : [];
  if (ev.type === "stage") {
    return { phase: "running", stage: ev.stage, detail: ev.detail, seen: seen.includes(ev.stage) ? seen : [...seen, ev.stage] };
  }
  if (prev.phase === "running" && ev.type === "progress") return { ...prev, progress: { done: ev.done, total: ev.total } };
  return prev;
}

function Progress({ state, wallet }: { state: State; wallet: string }) {
  const running = state.phase === "running" ? state : null;
  const current = running?.stage ?? "signatures";
  const idx = STAGES.findIndex((s) => s.id === current);
  const pct = running?.progress && running.progress.total ? running.progress.done / running.progress.total : 0;
  const overall = Math.min(1, (Math.max(0, idx) + pct) / STAGES.length);
  return (
    <div className="wrap">
      <section className="progress" aria-live="polite" aria-busy="true">
        <div>
          <div className="eyebrow">Auditing</div>
          <h1 className="display">Measuring every fill.</h1>
          <p className="wallet-id muted">{wallet}</p>
          <p className="muted" style={{ fontSize: 15 }}>
            A wallet with a hundred transactions takes about a minute on the public Solana RPC. Every number on the next screen will link back to its
            source.
          </p>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overall * 100)} aria-label="Audit progress">
            <span style={{ width: `${Math.max(4, overall * 100)}%` }} />
          </div>
        </div>
        <ol className="log plain" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {STAGES.map((s, i) => {
            const cls = i < idx ? "done" : i === idx ? "on" : "";
            return (
              <li key={s.id} className={cls}>
                <span className="tick" aria-hidden />
                <span>{i === idx && running?.detail ? running.detail : s.label}</span>
                <span className="num muted" style={{ fontSize: 13 }}>
                  {i === idx && running?.progress ? `${running.progress.done}/${running.progress.total}` : ""}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function ErrorView({ message, code, wallet }: { message: string; code?: string; wallet: string }) {
  const title =
    code === "no-swaps" || code === "no-activity"
      ? "Nothing to measure yet."
      : code === "bad-address"
        ? "That address doesn't look right."
        : code === "replay-miss"
          ? "This deployment is running on recorded data."
          : "The audit could not finish.";
  return (
    <div className="wrap" style={{ padding: "72px 0", maxWidth: 760 }}>
      <div className="eyebrow">Execution report</div>
      <h1 className="display" style={{ fontSize: "clamp(36px,5vw,56px)", lineHeight: 1.02, margin: "12px 0 20px" }}>{title}</h1>
      <p className="notice err" role="alert">{message}</p>
      <div style={{ marginTop: 32 }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Try another wallet</div>
        <WalletForm />
      </div>
    </div>
  );
}

function ReportBody({ report, demo }: { report: Report; demo: boolean }) {
  const s = report.summary;
  const [focus, setFocus] = useState<string | null>(null);
  const sym = (m: string) => report.tokens[m]?.symbol;
  const decRows = report.rows.filter((r) => r.priced && r.executionUsd !== null && r.executionUsd !== undefined);
  const decNetwork = decRows.reduce((a, r) => a + (r.networkFeeUsd ?? 0) + (r.tipUsd ?? 0), 0);
  const parts = useMemo(
    () => [
      { key: "fee", label: "App fees, sent straight from your wallet to the app's fee wallets", value: Math.max(0, s.appFeeUsd), color: "var(--leak)" },
      { key: "in", label: "In-pool execution: price impact, LP fees, MEV", value: Math.max(0, s.inPoolUsd2), color: "var(--pool-fill)" },
      { key: "net", label: "Network fees and Jito tips", value: decNetwork, color: "var(--ink-2)" },
    ],
    [s.appFeeUsd, s.inPoolUsd2, decNetwork],
  );
  const partsTotal = parts.reduce((a, p) => a + p.value, 0);
  const recipients = useMemo(() => {
    const m = new Map<string, { to: string; lamports: number; usd: number; swaps: number; app: string }>();
    for (const r of report.rows) {
      const solPx = r.app.feeLamports > 0 && r.appFeeUsd ? r.appFeeUsd / (r.app.feeLamports / 1e9) : 0;
      for (const f of r.app.recipients) {
        const cur = m.get(f.to) ?? { to: f.to, lamports: 0, usd: 0, swaps: 0, app: r.app.name };
        cur.lamports += f.lamports;
        cur.usd += (f.lamports / 1e9) * solPx;
        cur.swaps++;
        m.set(f.to, cur);
      }
    }
    return [...m.values()].sort((a, b) => b.usd - a.usd).slice(0, 6);
  }, [report.rows]);
  const recTotal = recipients.reduce((a, r) => a + r.usd, 0);
  const positive = s.totalCostUsd > 0;

  return (
    <div className="wrap">
      <header className="report-head">
        <div>
          <div className="eyebrow">Execution report · {day(report.window.from)} – {day(report.window.to)}</div>
          <div className="wallet-id" style={{ marginTop: 6 }}>
            <a href={`https://solscan.io/account/${report.wallet}`} target="_blank" rel="noreferrer">{report.wallet}</a>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {report.mode === "replay" ? (
            <span className="badge badge-replay" title="Served from recorded Solana and Coingecko responses so it reproduces exactly">Recorded replay</span>
          ) : (
            <span className="badge badge-live">Live</span>
          )}
          <span className="badge badge-muted">{report.scanned} txs scanned</span>
          {report.mode === "live" && report.scanned >= 120 && report.scanned < 300 && (
            <a className="btn btn-ghost btn-small" href={`/report?wallet=${encodeURIComponent(report.wallet)}&deep=1`} title="Re-run over the latest 300 transactions (slower, more API calls). Coingecko's trade index still limits it to 30 days.">
              Scan deeper · 300 txs
            </a>
          )}
          <a className="attribution" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by Coingecko API</a>
        </div>
      </header>

      {demo && <DemoVideo />}

      <ActiveIndex />
      <nav className="report-index" aria-label="Report sections">
        {[
          ["summary", "Summary"],
          ["breakdown", "Breakdown"],
          ...(recipients.length ? [["fees", "Who took your fee"]] : []),
          ["ledger", "Every swap"],
          ["chart", "Size vs cost"],
          ["tokens", "Tokens & size guard"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
      </nav>

      <section className="headline reveal dotgrid" id="summary" aria-labelledby="headline-figure">
        <div>
          <div className="eyebrow">Implementation shortfall vs. Coingecko arrival price</div>
          <p id="headline-figure" className={`headline-figure ${positive ? "" : "neutral"}`} aria-label={usd(s.totalCostUsd)}>
            <CountUp value={s.totalCostUsd} />
          </p>
          <p className="headline-sub">
            across <strong>{s.priced}</strong> priced swap{s.priced === 1 ? "" : "s"} worth <strong className="num">{usd(s.volumeUsd)}</strong> — that is{" "}
            <strong className="num">{bps(s.weightedBps)}</strong> of everything you traded. Median swap: <span className="num">{bps(s.medianBps)}</span>.
          </p>
          {s.decomposed > 0 && (
            <p className="headline-split">
              Of that, <strong className="num">{usd(s.driftUsd, { sign: true })}</strong> was the market moving before your trades landed, and{" "}
              <strong className="num leak">{usd(s.executionUsd)}</strong> was execution: <span className="num">{usd(s.appFeeUsd)}</span> in app fees and{" "}
              <span className="num">{usd(s.inPoolUsd2)}</span> inside the pools
              {s.decomposed < s.priced ? ` (split measured on ${s.decomposed} of ${s.priced} swaps)` : ""}.
            </p>
          )}
          <HeadlineRuler atMarkUsd={s.volumeUsd} receivedUsd={s.volumeUsd - s.totalCostUsd} />
          <SinceLast report={report} />
          <SealButton wallet={report.wallet} replay={report.mode === "replay"} />
          {s.unpriced > 0 && (
            <p className="muted" style={{ fontSize: 14, marginTop: 12 }}>
              {s.unpriced} more swap{s.unpriced === 1 ? "" : "s"} had no reliable Coingecko price and are excluded, not counted as zero.
            </p>
          )}
        </div>
        <div className="kpis bracket">
          <Kpi label="App fees" value={usd(s.byApp.reduce((x, b) => x + b.appFeeUsd, 0))} note={`${bps(s.byApp.reduce((x, b) => x + b.appFeeUsd, 0) / Math.max(1e-9, s.volumeUsd) * 1e4)} · measured from transfers`} tone="leak" />
          <Kpi label="In-pool execution" value={usd(s.inPoolUsd2)} note="vs the block before yours" />
          <Kpi label="Market drift" value={usd(s.driftUsd, { sign: true })} note="minute mark → block before yours" />
          <Kpi label="Verified by Coingecko" value={`${s.reconciled}/${s.swaps}`} note={s.onchainSplit?.n ? `+ ${s.onchainSplit.n} split from onchain transfers` : s.notIndexed ? `${s.notIndexed} not in index` : "matched by tx hash"} tone="gain" />
          <Kpi label="Network + tips" value={usd(s.networkFeeUsd + s.tipUsd)} note={s.failedTxs ? `+ ${usd(s.failedFeeUsd)} on ${s.failedTxs} failed swaps` : "base + priority fees"} />
          <Kpi label="Sandwich patterns" value={`${s.sandwichFlags} of ${s.swaps}`} note={s.sandwichFlags ? `${s.sandwichConfirmed ?? 0} confirmed by block order` : "same pool, checked against block order"} tone={s.sandwichFlags ? "leak" : undefined} />
        </div>
      </section>

      <section className="grid-2-wide" id="breakdown" style={{ marginBottom: 16, scrollMarginTop: 120 }}>
        <div className="panel">
          <div className="eyebrow">Where the gap goes</div>
          <h3>{partsTotal > 0 ? "What execution cost you" : "Cost breakdown"}</h3>
          <p className="panel-sub">
            Measured against the last Coingecko-indexed trade in the block before each swap, so market drift is excluded. App fees are the SOL your
            wallet sent to the app&apos;s fee wallets inside the same transaction.
            {s.feeCheck.n > 0 &&
              ` Cross-check: on the ${s.feeCheck.n} swaps Coingecko also indexed, your transfers account for ${usd(s.feeCheck.transfersUsd)} of ${usd(s.feeCheck.offPoolUsd)} that never reached a pool.`}
            {s.hiddenFeeUsd > 0.005 &&
              ` The other ${usd(s.hiddenFeeUsd)} was taken inside a program, usually the venue's own fee (launchpads charge protocol and creator fees), sometimes a router fee or token tax. Its recipient isn't visible, so it stays inside the in-pool figure.`}
          </p>
          {partsTotal > 0 ? (
            <>
              <div className="decomp" role="img" aria-label={parts.map((p) => `${p.label} ${usd(p.value)}`).join(", ")}>
                {parts.map((p, i) => (
                  <span key={p.key} style={{ width: `${(p.value / partsTotal) * 100}%`, background: p.color, animationDelay: `${i * 80}ms` }} />
                ))}
              </div>
              <ul className="plain decomp-legend">
                {parts.map((p) => (
                  <li key={p.key}>
                    <span className="sw" style={{ background: p.color }} aria-hidden />
                    <span>{p.label}</span>
                    <span className="num">{usd(p.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="notice">No swap had a block-before price from Coingecko&apos;s trade index, so execution can&apos;t be separated from drift.</p>
          )}
        </div>
        <div className="panel">
          <div className="eyebrow">Cost by trade size</div>
          <h3>Bigger orders, bigger gaps?</h3>
          <table className="mini-table">
            <thead>
              <tr>
                <th scope="col">Size</th>
                <th scope="col" className="r">Swaps</th>
                <th scope="col" className="r">Median</th>
              </tr>
            </thead>
            <tbody>
              {s.bySize.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  <td className="r num">{b.swaps}</td>
                  <td className={`r num ${b.medianBps !== null && b.medianBps > 0 ? "leak" : ""}`}>{bps(b.medianBps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {recipients.length > 0 && (
        <section className="panel" id="fees" style={{ marginBottom: 16, scrollMarginTop: 120 }}>
          <div className="eyebrow">Who took your fee</div>
          <h3>{usd(recTotal)} went to {recipients.length} wallet{recipients.length === 1 ? "" : "s"} inside your swaps</h3>
          <p className="panel-sub">
            Every lamport below left your wallet inside a swap and went to an address that is not a pool. App names come from DefiLlama&apos;s public
            fee adapters; anything else is shown by address, not guessed.
          </p>
          <div className="table-scroll">
            <table className="mini-table stack-sm">
              <thead>
                <tr>
                  <th scope="col">Recipient</th>
                  <th scope="col">App</th>
                  <th scope="col" className="r">Swaps</th>
                  <th scope="col" className="r">Received</th>
                  <th scope="col" className="r">Share</th>
                </tr>
              </thead>
              <tbody>
                {recipients.map((r) => (
                  <tr key={r.to}>
                    <td data-label="Recipient" className="num">
                      <a href={`https://solscan.io/account/${r.to}`} target="_blank" rel="noreferrer">{r.to.slice(0, 6)}…{r.to.slice(-6)}</a>
                    </td>
                    <td data-label="App">{r.app}</td>
                    <td data-label="Swaps" className="r num">{r.swaps}</td>
                    <td data-label="Received" className="r num leak">{usd(r.usd)}</td>
                    <td data-label="Share" className="r num">{recTotal ? Math.round((r.usd / recTotal) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel" id="ledger" style={{ padding: 0, marginBottom: 16, scrollMarginTop: 120 }}>
        <div style={{ padding: "24px 24px 8px" }}>
          <div className="eyebrow">Ledger</div>
          <h3>Every swap, with its receipt</h3>
          <p className="panel-sub">Open any row to see the exact Coingecko candles, the arithmetic and the matched trade records.</p>
        </div>
        <Ledger rows={report.rows} focus={focus} setFocus={setFocus} symbolOf={sym} />
      </section>

      <section className="panel" id="chart" style={{ marginBottom: 16, scrollMarginTop: 120 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, alignItems: "baseline" }}>
          <div>
            <div className="eyebrow">Every swap, mark to fill</div>
            <h3>Trade size vs. cost</h3>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>Above the line you paid more than the market. Select a dot to open its proof.</span>
        </div>
        <CostScatter rows={report.rows} onSelect={setFocus} focus={focus} />
      </section>

      <section className="grid-2" id="tokens" style={{ marginBottom: 16, scrollMarginTop: 120 }}>
        <TokenTable report={report} />
        <SizeGuardPanel report={report} />
      </section>


      <section style={{ marginTop: 32 }} className="grid-2">
        <div>
          <details className="fold">
            <summary className="eyebrow">Notes and limits</summary>
          <ul style={{ paddingLeft: 18, color: "var(--ink-2)", fontSize: 14.5 }}>
            <li>Totals use the Coingecko close of the last full minute before each swap, from the token&apos;s highest-24h-volume pool. Each ledger row is priced against the trades in the block before yours when Coingecko indexed one (marked &ldquo;block&rdquo;), which removes the minute-candle noise; otherwise against the minute close (&ldquo;min&rdquo;).</li>
            <li>Refundable account rent is shown per swap but never counted as a cost.</li>
            <li>Sandwich flags start from Coingecko-indexed trades (one address buying and selling in your block and pool), then Solana&apos;s block order is checked: a flag is confirmed only if their trade lands before yours and the opposite trade after, and dropped if not. That shows the shape, not intent.</li>
            <li>When Coingecko misses a hop or never indexed a swap, it is split from the transaction&apos;s own transfers instead (&ldquo;onchain split&rdquo;). That off-pool figure is a floor and is kept out of the Coingecko-verified totals.</li>
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          </details>
        </div>
        <div>
          <details className="fold">
            <summary className="eyebrow">Data calls behind this report</summary>
          <table className="mini-table" style={{ marginTop: 8 }}>
            <tbody>
              {Object.entries(report.calls).map(([k, v]) => (
                <tr key={k}>
                  <td className="num" style={{ fontSize: 12, wordBreak: "break-all" }}>{k}</td>
                  <td className="r num">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </details>
          <p className="muted" style={{ fontSize: 13 }}>Wallet {short(report.wallet, 6)} · generated {new Date(report.asOf * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</p>
        </div>
      </section>
    </div>
  );
}

/** The gap "opens": the headline counts up from $0 once (skipped under reduced motion). */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() =>
    typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : value,
  );
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / dur));
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span aria-hidden>{usd(shown)}</span>;
}

/** Highlights the report-index chip of the section currently in view. */
function ActiveIndex() {
  useEffect(() => {
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".report-index a"));
    const ids = links.map((a) => a.getAttribute("href")!.slice(1));
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!vis) return;
        links.forEach((l) => l.toggleAttribute("aria-current", l.getAttribute("href") === `#${vis.target.id}`));
      },
      { rootMargin: "-130px 0px -55% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return null;
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "leak" | "gain" }) {
  return (
    <div className="kpi">
      <div className="eyebrow">{label}</div>
      <div className={`kpi-value ${tone ?? ""}`}>{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
