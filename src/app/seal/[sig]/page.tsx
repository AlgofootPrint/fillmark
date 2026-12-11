import Link from "next/link";
import { getTransaction } from "@/lib/solana/rpc";
import { attestorPublicKey, parseMemo } from "@/lib/seal";
import { bps, day, short, usd } from "@/lib/format";
import { Meter } from "@/components/Meter";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sealed execution score — Fillmark" };

/** Reads a seal straight from Solana: the memo, who signed it, and whether its digest matches its numbers. */
export default async function SealPage({ params }: { params: Promise<{ sig: string }> }) {
  const { sig } = await params;
  let error: string | null = null;
  let memo: string | null = null;
  let signers: string[] = [];
  let blockTime: number | null = null;
  try {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) throw new Error("That is not a Solana transaction signature.");
    const tx = await getTransaction(sig);
    if (!tx) throw new Error("Transaction not found on Solana (it may still be confirming).");
    blockTime = tx.blockTime;
    signers = tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey);
    const ix = tx.transaction.message.instructions.find((i) => i.program === "spl-memo");
    memo = typeof ix?.parsed === "string" ? ix.parsed : null;
    if (!memo) throw new Error("This transaction has no memo.");
  } catch (e) {
    error = (e as Error).message;
  }
  const seal = memo ? parseMemo(memo) : null;
  const signedByWallet = seal ? signers.includes(seal.payload.w) : false;

  return (
    <div className="wrap" style={{ padding: "56px 0", maxWidth: 820 }}>
      <div className="eyebrow">Sealed on Solana</div>
      {!seal ? (
        <>
          <h1 className="display" style={{ fontSize: 44, margin: "12px 0 16px" }}>No Fillmark seal here.</h1>
          <p className="notice err">{error ?? "The memo is not a Fillmark seal."}</p>
        </>
      ) : (
        <>
          <h1 className="display" style={{ fontSize: "clamp(40px,6vw,64px)", lineHeight: 1, margin: "12px 0 20px" }}>
            {usd(seal.payload.cost)} execution cost.
          </h1>
          <div className="panel bracket" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              <span className={`badge ${signedByWallet ? "badge-ok" : "badge-leak"}`}>{signedByWallet ? "signed by the audited wallet" : "not signed by this wallet"}</span>
              <span className={`badge ${seal.attested ? "badge-ok" : "badge-leak"}`}>{seal.attested ? "attested by Fillmark" : "not attested by Fillmark"}</span>
              <span className={`badge ${seal.digestValid ? "badge-muted" : "badge-leak"}`}>{seal.digestValid ? "digest self-consistent" : "digest mismatch"}</span>
            </div>
            {seal.payload.bps !== null && <Meter value={seal.payload.bps} max={1000} cells={20} size="md" label={`${seal.payload.bps} bps of a 1000 bps scale`} />}
            <dl className="seal-dl">
              <dt>Wallet</dt>
              <dd className="num">
                <Link href={`/report?wallet=${seal.payload.w}`}>{short(seal.payload.w, 8)}</Link>
              </dd>
              <dt>Swaps covered</dt>
              <dd>{day(seal.payload.from)} – {day(seal.payload.to)}</dd>
              <dt>Priced swaps</dt>
              <dd className="num">{seal.payload.n}</dd>
              <dt>Volume</dt>
              <dd className="num">{usd(seal.payload.vol)}</dd>
              <dt>Cost vs mark</dt>
              <dd className="num">{usd(seal.payload.cost)} · {bps(seal.payload.bps)}</dd>
              <dt>App fees</dt>
              <dd className="num">{usd(seal.payload.fee)}</dd>
              <dt>Execution</dt>
              <dd className="num">{seal.payload.exec === null ? "—" : usd(seal.payload.exec)}</dd>
              <dt>Digest</dt>
              <dd className="num">{seal.digest}</dd>
              <dt>Sealed</dt>
              <dd>{blockTime ? new Date(blockTime * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—"}</dd>
              <dt>Transaction</dt>
              <dd className="num">
                <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{short(sig, 10)}</a>
              </dd>
            </dl>
          </div>
          <p className="muted" style={{ fontSize: 14 }}>
            Two signatures make this a proof. The wallet&apos;s transaction signature shows it published the memo. Fillmark&apos;s Ed25519 attestation (
            <code>a=</code> in the memo) shows Fillmark computed exactly these numbers; it verifies against the attestor public key{" "}
            <code style={{ wordBreak: "break-all" }}>{attestorPublicKey() ?? "not configured"}</code>. The digest alone is only a self-check anyone could
            compute.
          </p>
        </>
      )}
    </div>
  );
}
