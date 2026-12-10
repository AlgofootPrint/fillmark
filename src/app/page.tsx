import Link from "next/link";
import { WalletForm } from "@/components/WalletForm";
import { appIndex, study } from "@/lib/evidence";
import { DRILLS } from "@/lib/drills";
import { SectionRule } from "@/components/Ruler";

function WorkedExample() {
  // Illustrative arithmetic for the explainer — labelled as such, not a user's data.
  return (
    <figure className="hero-figure" aria-labelledby="ex-cap" style={{ margin: 0 }}>
      <div className="eyebrow">How to read a fill · worked example</div>
      <svg viewBox="0 0 360 120" className="chart" role="img" aria-label="The market mark at 0.3900 dollars and your fill at 0.4040 dollars, a gap of 347 basis points">
        <line x1="20" y1="70" x2="340" y2="70" stroke="var(--rule-strong)" />
        {Array.from({ length: 17 }, (_, i) => (
          <line key={i} x1={20 + i * 20} y1={i % 4 === 0 ? 62 : 66} x2={20 + i * 20} y2="70" stroke="var(--rule-strong)" />
        ))}
        <rect className="ex-tick" x="119" y="30" width="2.5" height="48" fill="var(--ink)" />
        <text x="120" y="22" textAnchor="middle" style={{ fill: "var(--ink)" }}>MARK $0.3900</text>
        <text x="120" y="96" textAnchor="middle">Coingecko close,</text>
        <text x="120" y="109" textAnchor="middle">minute before you</text>
        <rect className="ex-gap" x="121" y="68" width="138" height="4" rx="2" fill="var(--leak)" />
        <circle className="ex-dot" cx="260" cy="70" r="7" fill="var(--leak)" stroke="var(--card)" strokeWidth="2.5" />
        <text x="260" y="44" textAnchor="middle" style={{ fill: "var(--leak)" }}>FILL $0.4040</text>
        <text x="260" y="96" textAnchor="middle">what you actually</text>
        <text x="260" y="109" textAnchor="middle">paid per token</text>
      </svg>
      <figcaption id="ex-cap" style={{ marginTop: 12, fontSize: 14.5, color: "var(--ink-2)" }}>
        <span className="num">2.02 SOL</span> in, <span className="num">1,000</span> tokens out. At the mark that is{" "}
        <span className="num">$404.00</span> for <span className="num">$390.00</span> of tokens — a{" "}
        <strong className="leak num">$14.00</strong> gap, <span className="num">347 bps</span>. Fillmark does this for every swap, then
        asks Coingecko&apos;s trade index how much of the gap ever reached a pool.
      </figcaption>
    </figure>
  );
}

const ENDPOINTS = [
  ["/onchain/networks/solana/tokens/{mint}/ohlcv/minute", "Arrival price — the close of the minute before each swap, for both legs."],
  ["/onchain/networks/solana/wallets/{wallet}/trades", "Coingecko's independent record of the same trades, used to reconcile every fill and split off-pool fees from in-pool execution."],
  ["/onchain/networks/solana/tokens/{mint}/trades/range", "Every trade in the same block and pool — scanned for sandwich patterns around your swap."],
  ["/onchain/networks/solana/tokens/multi/{mints}?include=top_pools", "Symbols, logos, liquidity and deepest pool — powers the size guard for your next trade."],
];

function ProofStrip() {
  const s = study()?.summary;
  const idx = appIndex();
  if (!s) return null;
  const labelled = idx?.apps.filter((a) => a.priced >= 3 && a.id !== "none") ?? [];
  const items = [
    ...(idx && labelled.length
      ? [
          {
            big: `${labelled.length} apps`,
            small: `measured from ${idx.apps.reduce((t, a) => t + a.priced, 0)} real swaps: app fee, in-pool cost and network, side by side.`,
            href: "/apps",
            cta: "What apps really cost",
          },
        ]
      : []),
    {
      big: `${s.coverage.fillmark.pct}%`,
      small: `of ${s.swaps} real swaps priced at arrival. Coingecko's default pool managed ${s.coverage.baseline.pct}%.`,
      href: "/findings",
      cta: "See the study",
    },
    {
      big: `${s.offPoolFeeRate.over0_5pct}/${s.offPoolFeeRate.n}`,
      small: "reconciled swaps paid more than 0.5% before ever reaching a pool.",
      href: "/findings",
      cta: "Where it went",
    },
    {
      big: `${DRILLS.length} drills`,
      small: "break Coingecko, Solana and the data on purpose. Run them yourself, offline.",
      href: "/drills",
      cta: "Break it",
    },
  ];
  return (
    <section aria-label="Evidence" className="proof-strip">
      {items.map((it) => (
        <Link key={it.cta} href={it.href} className="proof-item">
          <span className="proof-big display">{it.big}</span>
          <span className="proof-small">{it.small}</span>
          <span className="proof-cta">{it.cta} →</span>
        </Link>
      ))}
    </section>
  );
}

export default function Home() {
  return (
    <div className="wrap">
      <section className="hero reveal">
        <div>
          <div className="eyebrow">Execution reports for Solana wallets</div>
          <h1 className="display">
            You saw one price.
            <br />
            You got <em>another.</em>
          </h1>
          <p className="hero-lede">
            Fillmark reads your onchain swaps and measures each one against the Coingecko market price at the moment you traded — slippage,
            price impact, bot fees, MEV and network costs, down to the basis point. Every number links to its source.
          </p>
          <WalletForm />
        </div>
        <WorkedExample />
      </section>

      <ProofStrip />

      <SectionRule />
      <section className="section" id="method">
        <div className="section-head">
          <div>
            <div className="eyebrow">Method</div>
            <h2 className="display">The mark, the fill, the proof.</h2>
          </div>
          <p>
            Transaction cost analysis is standard on trading desks: benchmark every execution against the arrival price. Fillmark brings it to
            any Solana wallet — no sign-up, no signing, nothing to trust blindly.
          </p>
        </div>
        <div className="steps">
          <div className="step">
            <div className="eyebrow">01 · Fill</div>
            <h3>Read what actually moved</h3>
            <p>
              We decode the wallet&apos;s transactions straight from Solana and net every balance it owns. Exactly one asset out and one in is a
              swap — Jupiter, Raydium, Pump.fun or a bot, it doesn&apos;t matter. Network fees, Jito tips and refundable rent are separated out.
            </p>
          </div>
          <div className="step">
            <div className="eyebrow">02 · Mark</div>
            <h3>Price it at arrival</h3>
            <p>
              Both legs are valued at the Coingecko close of the minute <em>before</em> the swap — never the candle your own trade moved. If
              there is no recent price, the swap is shown as unpriced, never counted as zero.
            </p>
          </div>
          <div className="step">
            <div className="eyebrow">03 · Proof</div>
            <h3>Reconcile with Coingecko</h3>
            <p>
              Coingecko independently indexes every DEX trade. We match each swap by transaction hash: what reached the pool versus what left your
              wallet reveals fees taken off-pool — and same-block trades expose sandwich patterns.
            </p>
          </div>
        </div>
      </section>

      <SectionRule />
      <section className="section" id="data">
        <div className="section-head">
          <div>
            <div className="eyebrow">Data</div>
            <h2 className="display">Four Coingecko endpoints do the heavy lifting.</h2>
          </div>
          <p>
            Solana provides the facts of what happened. Coingecko provides the market it happened in. Remove either and there is no report. We
            also check Coingecko&apos;s own data: pools are ranked by 24h volume, because the default &ldquo;most liquid pool&rdquo; can be an
            inflated pool with stale candles. <Link href="/drills#default-pool">See the drill →</Link>
          </p>
        </div>
        <div className="table-scroll">
          <table className="endpoint-table">
            <thead>
              <tr>
                <th scope="col">Coingecko API endpoint</th>
                <th scope="col">What Fillmark uses it for</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map(([p, d]) => (
                <tr key={p}>
                  <td>{p}</td>
                  <td>{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
