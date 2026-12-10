import { WalletForm } from "@/components/WalletForm";

export const metadata = {
  title: "Audit my fills — Fillmark",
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
    </div>
  );
}
