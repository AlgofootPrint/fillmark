import Link from "next/link";
import { WalletForm } from "@/components/WalletForm";
import { HeadlineRuler } from "@/components/Ruler";
import { demoExpected } from "@/lib/evidence";
import { bps, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Audit my fills — Slipmark",
  description: "Shareable Blink: audit any Solana wallet's execution quality against Coingecko arrival prices.",
};

/** The shareable URL. In Blink-aware clients it unfurls into the "Audit my fills" action; in a browser it is a plain audit form. */
export default function AuditPage() {
  return (
    <div className="wrap" style={{ padding: "72px 0", maxWidth: 720 }}>
      <div className="eyebrow">Audit my fills</div>
      <h1 className="display" style={{ fontSize: "clamp(38px,5vw,56px)", lineHeight: 1.02, margin: "12px 0 16px" }}>
        What did your swaps really cost?
      </h1>
      <p className="muted" style={{ fontSize: 17, margin: "0 0 28px" }}>
        Share this page on X and it becomes a Solana Blink: one tap passes the viewer&apos;s wallet address (no signature, no transaction) and opens their
        report.
      </p>
      <WalletForm />
      <SampleCard />
    </div>
  );
}

function SampleCard() {
  const d = demoExpected();
  if (!d) return null;
  return (
    <Link href="/report?demo=1" className="panel sample-card" style={{ display: "block", marginTop: 40, textDecoration: "none" }}>
      <div className="eyebrow">What you&apos;ll see · recorded demo wallet</div>
      <p className="display" style={{ fontSize: 56, lineHeight: 1, margin: "12px 0 6px", color: "var(--leak)" }}>{usd(d.totalCostUsd)}</p>
      <p className="muted" style={{ margin: 0 }}>
        across {d.priced} swaps worth {usd(d.volumeUsd)} — {bps(d.weightedBps)}. {usd(d.offPoolUsd)} never reached a pool.
      </p>
      <HeadlineRuler atMarkUsd={d.volumeUsd} receivedUsd={d.volumeUsd - d.totalCostUsd} />
      <span className="proof-cta">Open the full report →</span>
    </Link>
  );
}
