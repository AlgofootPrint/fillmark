import Link from "next/link";
import { demoExpected, study } from "@/lib/evidence";
import { DRILLS } from "@/lib/drills";
import { bps, usd } from "@/lib/format";

export const metadata = { title: "For judges — Slipmark" };
export const dynamic = "force-dynamic";

export default function Judges() {
  const s = study()?.summary;
  const d = demoExpected();
  const steps: { do: React.ReactNode; see: React.ReactNode; proves: string }[] = [
    {
      do: <Link href="/apps">Open the app cost index</Link>,
      see: "Every major Solana trading app measured on recent real swaps with the same method: exact third-party fees (read from the transactions), in-pool execution vs the block before, sample sizes and a no-app baseline.",
      proves: "Usefulness · Coingecko data at work",
    },
    {
      do: <Link href="/report?demo=1">Open the demo report</Link>,
      see: d ? (
        <>
          <span className="num">{usd(d.totalCostUsd)}</span> of execution cost across <span className="num">{d.priced}</span> real mainnet swaps (
          <span className="num">{bps(d.weightedBps)}</span>), <span className="num">{usd(d.offPoolUsd)}</span> of it taken before trades reached a pool.
          Recorded data, replayed byte for byte.
        </>
      ) : (
        "The recorded demo report"
      ),
      proves: "Usefulness · Design",
    },
    {
      do: "In the demo ledger, open any row",
      see: "The arithmetic with real numbers, the exact Coingecko candle and pool behind each mark, the indexed hops matched by tx hash, and a Solscan link.",
      proves: "Coingecko data at work · Solana",
    },
    {
      do: <Link href="/drills">Run all failure drills</Link>,
      see: `${DRILLS.length} faults injected into the real pipeline (index outage, stale candles, missing hop, tampered amounts, RPC down, default-pool trap). Every check should pass.`,
      proves: "Execution",
    },
    {
      do: (
        <>
          <code>npm install && npm test</code> with no API keys
        </>
      ),
      see: "Unit tests on real mainnet transactions, every drill, and a replay test that reproduces the demo summary exactly.",
      proves: "Execution (runs from the README)",
    },
    {
      do: <Link href="/findings">Read the findings</Link>,
      see: s ? (
        <>
          <span className="num">{s.swaps}</span> swaps from <span className="num">{s.wallets.withSwaps}</span> wallets. Coingecko&apos;s default pool priced{" "}
          <span className="num">{s.coverage.baseline.pct}%</span>; Slipmark priced <span className="num">{s.coverage.slipmark.pct}%</span>.
        </>
      ) : (
        "The multi-wallet study (not generated in this build)"
      ),
      proves: "Coingecko data at work",
    },
    {
      do: (
        <>
          Audit your own wallet, or call <code>/api/verify?sig=…&amp;wallet=…</code>
        </>
      ),
      see: "A live recompute of any swap, with every input in the JSON. Needs a server-side Coingecko key.",
      proves: "Solana · Coingecko data",
    },
    {
      do: (
        <a href="/api/health" target="_blank" rel="noreferrer">
          /api/health
        </a>
      ),
      see: "Live or replay mode, Coingecko and Solana RPC reachability and latency.",
      proves: "Execution",
    },
  ];

  const criteria: { name: string; quote: string; evidence: React.ReactNode[] }[] = [
    {
      name: "Usefulness",
      quote: "A real problem for a specific user. Would someone use it next week?",
      evidence: [
        "Active Solana traders cannot see what bots, front-ends and thin pools take from them; wallets show balances, not execution quality. Advertised app fees contradict each other across review sites; /apps measures them from real swaps.",
        s
          ? `In the study, ${s.offPoolFeeRate.over0_5pct} of ${s.offPoolFeeRate.n} reconciled swaps paid over 0.5% before reaching a pool (75th percentile ${s.offPoolFeeRate.p75Pct}%), on top of in-pool impact. Across ${s.swaps} swaps, execution cost ${s.executionCost.weightedBps} bps of volume.`
          : "Off-pool fees are visible per swap.",
        "Next-week use: re-audit after a trading session, compare bots by fee, and check the size guard before the next order.",
      ],
    },
    {
      name: "Coingecko data at work",
      quote: "The data drives the product, and it's used well.",
      evidence: [
        "Pool OHLCV (minute) is the arrival benchmark for both legs of every swap.",
        "The wallet trade index independently reconciles every fill by tx hash, which is what splits off-pool fees from in-pool cost.",
        "Token trades (range) are used to scan same-block, same-pool activity for sandwich patterns. Tokens multi drives symbols, liquidity and the size guard.",
        "We audit the data too: pools are ranked by 24h volume because the default most-liquid-pool pick can be an inflated pool. See the default-pool drill and the findings.",
        "The wallet trade index also confirms value that never reached a pool beyond the wallet's own fee transfers. That turned out to be mostly the venue's own fee, so /apps ranks apps only on the fee they visibly take and reports the rest per venue (Coingecko-confirmed), instead of blaming apps for venue fees.",
      ],
    },
    {
      name: "Execution",
      quote: "It works end to end, and a judge can run it from the README.",
      evidence: [
        "Live mode audits any wallet. Replay mode serves the recorded demo with no keys.",
        <>
          A real seal on Solana mainnet, signed by the audited wallet and attested by Slipmark: 
          <a href="/seal/5tAeRqaiyW7TugMYpWKJEZtwNicBUjtd4SfPwUT243U5xYWibwm3KDnossZoMNXiNgZFz95yAfZpXE97g6KE2epp">open the seal</a> (10 priced swaps, $1.65 · 88 bps).
        </>,
        `${DRILLS.length} failure drills plus unit tests run offline. Missing data is never zero-filled.`,
        "Every number in the UI links to its source: Solscan, the Coingecko pool and the candle timestamp.",
      ],
    },
    {
      name: "Solana integration",
      quote: "Meaningful use of Solana: onchain data, wallets, payments, programs, Actions or Blinks.",
      evidence: [
        "Decodes raw mainnet transactions (v0 and v1, lookup tables) through RPC and nets every token account the wallet owns, independent of route or DEX.",
        "Separates network fees, Jito tips and refundable rent, and merges wrapped SOL. Read-only wallet connect via injected Solana wallets.",
        "A Solana Action (Blink) at /audit: shared on X, one tap passes the viewer's wallet and opens their report, with no transaction to sign (spec headers, actions.json, tested).",
        "Seal: the audited wallet signs a Memo transaction recording its execution score, co-signed by Slipmark's Ed25519 attestor over exactly those numbers; /seal/<tx> reads it back from mainnet and checks the wallet signer and the attestation (forged memos fail, tested). Attestor public key (Ed25519, SPKI DER, base64): MCowBQYDK2VwAyEAXVNjHjdOdZblQhQEMUqzZ60UjIsRRDq5SFkPUn/xQl8=. Live on mainnet: a real seal (10 priced swaps, $1.65 · 88 bps) at slipmark.vercel.app/seal/5tAeRqaiyW…, verified as signed by the audited wallet and attested by Slipmark. Also a transaction-type Blink at /seal.",
      ],
    },
    {
      name: "Design and demo",
      quote: "Clear UX and a clear 3-minute story.",
      evidence: [
        "One headline number, then the breakdown, then every swap with a proof drawer.",
        "Measurements are shown as segmented level meters, never as slider-like controls. Mobile and dark mode are supported, and reduced motion is respected.",
      ],
    },
  ];

  return (
    <div className="wrap">
      <section className="section-head" style={{ paddingTop: 56 }}>
        <div>
          <div className="eyebrow">For judges · Trading & Financial Markets</div>
          <h1 className="display" style={{ fontSize: "clamp(40px,5.5vw,68px)", lineHeight: 1, margin: "10px 0 0" }}>
            Slipmark, for judges.
          </h1>
        </div>
        <p>
          Slipmark measures what every Solana swap really cost against the Coingecko market price the minute before it executed, then
          independently reconciles the fill with Coingecko&apos;s own trade index. Everything below links to live evidence, never to a mock-up.
        </p>
      </section>

      <h2 className="display" style={{ fontSize: 30, margin: "0 0 12px" }}>Do this, you should see</h2>
      <div className="table-scroll">
        <table className="endpoint-table judges-table">
          <thead>
            <tr>
              <th scope="col">Do this</th>
              <th scope="col">You should see</th>
              <th scope="col">Criterion</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((st, i) => (
              <tr key={i}>
                <td style={{ fontFamily: "var(--f-ui)", fontSize: 14.5, color: "var(--ink)" }}>{st.do}</td>
                <td>{st.see}</td>
                <td className="muted" style={{ whiteSpace: "nowrap", fontSize: 13 }}>{st.proves}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="section">
        <h2 className="display" style={{ fontSize: 30, margin: "0 0 16px" }}>Each criterion, and its evidence</h2>
        <div className="stack">
          {criteria.map((c) => (
            <div key={c.name} className="panel">
              <div className="eyebrow">{c.name}</div>
              <p style={{ fontFamily: "var(--f-display)", fontSize: 20, margin: "6px 0 10px" }}>&ldquo;{c.quote}&rdquo;</p>
              <ul style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)", fontSize: 15 }}>
                {c.evidence.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="section grid-2">
        <div>
          <div className="eyebrow">Limitations</div>
          <ul style={{ paddingLeft: 18, color: "var(--ink-2)", fontSize: 15 }}>
            <li>Totals use a minute-close mark. Each swap in the ledger is priced against the trades in the block before it when Coingecko indexed one; only swaps without one fall back to the noisier minute close, and are labelled &ldquo;min&rdquo;.</li>
            <li>When Coingecko misses a hop or never indexed a swap, the split comes from the transaction&apos;s own transfers. That off-pool figure is a floor (fees taken inside a program are invisible) and stays out of the verified totals. Amount conflicts between the two sources are left unsplit on purpose.</li>
            <li>Sandwich flags are checked against Solana&apos;s block order: confirmed only when the other trader&apos;s trades land either side of yours, dropped otherwise. That proves the shape, not intent.</li>
            <li>The ~1% size guard is a constant-product estimate. Concentrated-liquidity pools are usually deeper near the price.</li>
            <li>Live audits read the latest 120 transactions (300 with &ldquo;Scan deeper&rdquo;). The 30-day window is the limit of Coingecko&apos;s trade index.</li>
          </ul>
        </div>
        <div>
          <div className="eyebrow">Reproduce</div>
          <pre className="calc" style={{ marginTop: 8 }}>{`npm install
npm test                 # offline: parser, math, drills, replay
npm run dev              # demo works with no keys
# live: add COINGECKO_API_KEY to .env.local
npm run study            # re-run the findings study`}</pre>
        </div>
      </section>
    </div>
  );
}
