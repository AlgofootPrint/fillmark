import Link from "next/link";
import { study } from "@/lib/evidence";
import { bps, short, usd } from "@/lib/format";

export const metadata = { title: "Findings — Fillmark" };
export const dynamic = "force-dynamic";

export default function Findings() {
  const st = study();
  if (!st) {
    return (
      <div className="wrap" style={{ padding: "72px 0" }}>
        <div className="eyebrow">Findings</div>
        <h1 className="display" style={{ fontSize: 48 }}>No study bundled with this build.</h1>
        <p className="muted">Run <code>npm run study</code> with a Coingecko key to generate study/results.json.</p>
      </div>
    );
  }
  const s = st.summary;
  const verdict = (a: number | null, b: number | null) =>
    a === null || b === null ? "inconclusive" : b > a + 1 ? "Fillmark better" : Math.abs(a - b) <= 1 ? "no meaningful difference" : "baseline better";
  const rows = [
    {
      metric: "Swaps with a fresh arrival price (≤30 min)",
      base: `${s.coverage.baseline.priced}/${s.coverage.baseline.of} (${s.coverage.baseline.pct}%)`,
      ours: `${s.coverage.fillmark.priced}/${s.coverage.fillmark.of} (${s.coverage.fillmark.pct}%)`,
      n: s.swaps,
      verdict: verdict(s.coverage.baseline.pct, s.coverage.fillmark.pct),
    },
    {
      metric: "Swaps priced only because of pool choice",
      base: "—",
      ours: `${s.coverage.rescuedByPoolChoice} gained · ${s.coverage.lostByPoolChoice} lost`,
      n: s.swaps,
      verdict: s.coverage.rescuedByPoolChoice > s.coverage.lostByPoolChoice ? "Fillmark better" : "inconclusive",
    },
    {
      metric: "Median gap between the two marks, where both exist",
      base: "—",
      ours: s.markAgreement.medianAbsDiffPct === null ? "—" : `${s.markAgreement.medianAbsDiffPct}% · ${s.markAgreement.legsOver1pct} legs >1% apart`,
      n: s.markAgreement.legsCompared,
      verdict: "agreement check",
    },
  ];

  return (
    <div className="wrap">
      <section className="section-head" style={{ paddingTop: 56 }}>
        <div>
          <div className="eyebrow">Findings · {new Date(st.finishedAt).toUTCString().slice(5, 22)} UTC</div>
          <h1 className="display" style={{ fontSize: "clamp(38px,5vw,62px)", lineHeight: 1.02, margin: "10px 0 0" }}>
            What {s.swaps} real swaps say.
          </h1>
        </div>
        <p>
          We ran Fillmark on {s.wallets.withSwaps} active Solana wallets ({st.maxTxPerWallet} most recent transactions each) and, on the same swaps,
          the obvious alternative: let Coingecko&apos;s token OHLCV pick each token&apos;s &ldquo;most liquid pool&rdquo;. Every swap row is in{" "}
          <code>study/results.json</code> and can be recomputed at <code>/api/verify</code>.
        </p>
      </section>

      <section className="grid-2-wide" style={{ marginBottom: 16 }}>
        <div className="panel">
          <div className="eyebrow">Baseline vs. Fillmark</div>
          <h3>Pool choice decides whether a swap can be measured</h3>
          <div className="table-scroll">
            <table className="mini-table stack-sm">
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  <th scope="col" className="r">Default pool</th>
                  <th scope="col" className="r">Fillmark</th>
                  <th scope="col" className="r">n</th>
                  <th scope="col">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.metric}>
                    <td data-label="Metric">{r.metric}</td>
                    <td data-label="Default pool" className="r num">{r.base}</td>
                    <td data-label="Fillmark" className="r num">{r.ours}</td>
                    <td data-label="n" className="r num">{r.n}</td>
                    <td data-label="Verdict" className="muted" style={{ fontSize: 13 }}>{r.verdict}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 12 }}>
            Why: Coingecko&apos;s default ranks pools by reported reserve. For SOL it picked a MONERO/SOL pool reporting about $1.9B in reserves, with
            candles up to two hours apart (observed 10 Dec 2026). Fillmark ranks a token&apos;s pools by 24h volume and falls back through the top
            three.
          </p>
        </div>
        <div className="panel">
          <div className="eyebrow">Off-pool fees</div>
          <h3>
            {s.offPoolFeeRate.over0_5pct} of {s.offPoolFeeRate.n} swaps paid over 0.5%
          </h3>
          <p className="panel-sub">
            The share of each swap that left the wallet but never reached a pool, measured on the {s.offPoolFeeRate.n} swaps whose full route Coingecko
            indexed. Most swaps pay nothing off-pool (median {s.offPoolFeeRate.medianPct}%). The ones that do are usually bot or front-end fees.
          </p>
          <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "8px 16px", margin: 0, fontSize: 14.5 }}>
            <dt>75th percentile</dt>
            <dd className="num" style={{ margin: 0 }}>{s.offPoolFeeRate.p75Pct ?? "—"}%</dd>
            <dt>Swaps paying &gt;0.5% off-pool</dt>
            <dd className="num" style={{ margin: 0 }}>{s.offPoolFeeRate.over0_5pct}/{s.offPoolFeeRate.n}</dd>
            <dt>All-in execution cost</dt>
            <dd className="num" style={{ margin: 0 }}>{bps(s.executionCost.weightedBps)} of {usd(s.executionCost.volumeUsd)}</dd>
            <dt>Sandwich patterns</dt>
            <dd className="num" style={{ margin: 0 }}>{s.sandwichPatterns}</dd>
          </dl>
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="eyebrow">Reconciliation with Coingecko&apos;s trade index</div>
        <h3>How often the independent record closes the loop</h3>
        <div className="decomp" role="img" aria-label={`Matched ${s.reconciliation.matched}, partial ${s.reconciliation.partial}, not indexed ${s.reconciliation.notIndexed}`}>
          <span style={{ width: `${(s.reconciliation.matched / s.swaps) * 100}%`, background: "var(--gain)" }} />
          <span style={{ width: `${(s.reconciliation.partial / s.swaps) * 100}%`, background: "var(--warn)" }} />
          <span style={{ width: `${(s.reconciliation.notIndexed / s.swaps) * 100}%`, background: "var(--rule-strong)" }} />
        </div>
        <ul className="plain decomp-legend">
          <li><span className="sw" style={{ background: "var(--gain)" }} /> <span>Matched: route closed and amounts consistent</span><span className="num">{s.reconciliation.matched}</span></li>
          <li><span className="sw" style={{ background: "var(--warn)" }} /> <span>Partial ({s.reconciliation.partialMissingHop} with a hop missing from the index)</span><span className="num">{s.reconciliation.partial}</span></li>
          <li><span className="sw" style={{ background: "var(--rule-strong)" }} /> <span>Not indexed</span><span className="num">{s.reconciliation.notIndexed}</span></li>
        </ul>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="eyebrow">Per wallet</div>
        <h3>Open any of them</h3>
        <div className="table-scroll">
          <table className="mini-table wallet-table">
            <thead>
              <tr>
                <th scope="col">Wallet</th>
                <th scope="col" className="r">Swaps</th>
                <th scope="col" className="r">Priced</th>
                <th scope="col" className="r">Cost</th>
                <th scope="col" className="r">Weighted</th>
              </tr>
            </thead>
            <tbody>
              {st.wallets.map((w) => (
                <tr key={w.wallet}>
                  <td data-label="Wallet" className="num">
                    <Link href={`/report?wallet=${w.wallet}`}>{short(w.wallet, 6)}</Link>
                  </td>
                  {w.error ? (
                    <td colSpan={4} className="muted" style={{ fontSize: 13 }}>{w.error}</td>
                  ) : (
                    <>
                      <td data-label="Swaps" className="r num">{w.swaps}</td>
                      <td data-label="Priced" className="r num">{w.priced}</td>
                      <td data-label="Cost" className={`r num ${(w.totalCostUsd ?? 0) > 0 ? "leak" : "gain"}`}>{usd(w.totalCostUsd, { sign: true })}</td>
                      <td data-label="Weighted" className="r num">{bps(w.weightedBps)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="eyebrow">Caveats</div>
        <ul style={{ paddingLeft: 18, color: "var(--ink-2)", fontSize: 15 }}>
          <li>
            The sample is small and not random. Wallets are fee payers of recent Jupiter, PumpSwap and Meteora DLMM transactions; wallets with 100
            transactions in under three hours were excluded as automated. Treat this as evidence that the method works, not as a market-wide estimate.
          </li>
          <li>Both methods use the same swaps, the same arrival rule and the same 30-minute staleness limit. Only the pool choice differs.</li>
          <li>Negative costs are real: when the price moved in the trader&apos;s favour within the minute, the fill beat the mark.</li>
          <li>Re-run with <code>npm run study</code>. Live data changes, so a re-run will not match these numbers exactly.</li>
        </ul>
      </section>
    </div>
  );
}
