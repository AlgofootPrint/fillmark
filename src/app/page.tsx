import Link from "next/link";
import { WalletForm } from "@/components/WalletForm";
import { appIndex, study } from "@/lib/evidence";
import { DRILLS } from "@/lib/drills";
import { SectionRule } from "@/components/Ruler";
import { Meter } from "@/components/Meter";

function WorkedExample() {
  // Illustrative arithmetic for the explainer — labelled as such, not a user's data.
  return (
    <figure className="hero-figure bracket" aria-labelledby="ex-cap" style={{ margin: 0 }}>
      <div className="eyebrow">How to read a fill · worked example</div>
      <div className="ex-readout">
        <div>
          <span className="ex-label">Mark</span>
          <span className="ex-val num">$0.3900</span>
          <span className="ex-note">Coingecko close, the minute before</span>
        </div>
        <div>
          <span className="ex-label">Fill</span>
          <span className="ex-val num">$0.4040</span>
          <span className="ex-note">what you actually paid per token</span>
        </div>
      </div>
      <div className="ex-meter">
        <Meter value={347} max={500} cells={20} size="md" label="Cost 347 bps of a 500 bps scale" />
        <span className="num">347 bps</span>
      </div>
      <figcaption id="ex-cap" style={{ marginTop: 12, fontSize: 14.5, color: "var(--ink-2)" }}>
        <span className="num">2.02 SOL</span> in, <span className="num">1,000</span> tokens out. At the mark that is{" "}
        <span className="num">$404.00</span> for <span className="num">$390.00</span> of tokens — a{" "}
        <strong className="num">$14.00</strong> gap, <span className="num">347 bps</span>. Fillmark does this for every swap, then
        asks Coingecko&apos;s trade index how much of the gap ever reached a pool.
      </figcaption>
    </figure>
  );
}

const ENDPOINTS = [
  ["/onchain/networks/solana/pools/{pool}/ohlcv/minute", "Arrival price — the close of the minute before each swap, from the token's highest-volume pools."],
  ["/onchain/networks/solana/wallets/{wallet}/trades", "Coingecko's independent record of the same trades, used to reconcile every fill and split off-pool fees from in-pool execution."],
  ["/onchain/networks/solana/tokens/{mint}/trades/range", "The last trades in the block before yours (the execution benchmark), and same-block trades scanned for sandwich patterns."],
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
      <section className="hero reveal dotgrid">
        <div>
          <div className="eyebrow">Execution intelligence for Solana</div>
          <h1 className="display">
            What your trading app <em>really costs.</em>
          </h1>
          <p className="hero-lede">
            Fillmark reads your onchain swaps, finds the fees your app took inside each transaction, and measures what the trade cost against the
            Coingecko price just before it landed. Every number links to its source. <Link href="/apps">Compare 9 apps measured on real swaps →</Link>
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
            <h3>Price it twice</h3>
            <p>
              Both legs are valued at the Coingecko close of the minute <em>before</em> the swap, and again at the last trades in the block before
              it. The difference is market drift; what remains is execution. No recent price means unpriced, never zero.
            </p>
          </div>
          <div className="step">
            <div className="eyebrow">03 · Proof</div>
            <h3>Find the fee, then check it</h3>
            <p>
              The app&apos;s fee is read from the transaction itself: every lamport sent to someone other than the market. Coingecko&apos;s
              independent trade index then confirms how much never reached a pool, and same-block trades expose sandwich patterns.
            </p>
          </div>
        </div>
      </section>

      <SectionRule />
      <section className="section" id="data">
        <div className="section-head">
          <div>
            <div className="eyebrow">Data</div>
            <h2 className="display">Coingecko data does the heavy lifting.</h2>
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
