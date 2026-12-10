"use client";

import { useState } from "react";
import { Transaction } from "@solana/web3.js";
import { findWallet } from "./WalletForm";

type State = { s: "idle" } | { s: "busy"; step: string } | { s: "done"; sig: string } | { s: "error"; msg: string };

/** Lets the audited wallet sign a Memo transaction that records this report's headline on Solana. */
export function SealButton({ wallet, replay }: { wallet: string; replay: boolean }) {
  const [st, setSt] = useState<State>({ s: "idle" });
  if (replay) {
    return (
      <p className="seal-note muted">
        <strong>Seal on Solana</strong> is available on a live audit of your own wallet: your wallet signs a memo with this report&apos;s numbers.
      </p>
    );
  }
  const seal = async () => {
    try {
      const found = findWallet();
      if (!found?.provider.signAndSendTransaction) throw new Error("No Solana wallet that can sign was found in this browser.");
      setSt({ s: "busy", step: "Connecting wallet" });
      const res = await found.provider.connect();
      const pk = ((res && "publicKey" in res ? res.publicKey : undefined) ?? found.provider.publicKey)?.toString();
      if (pk !== wallet) throw new Error("Connect the wallet this report audits. Only that wallet can seal its own score.");
      setSt({ s: "busy", step: "Preparing memo" });
      const r = await fetch("/api/seal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      const bytes = Uint8Array.from(atob(j.transaction), (c) => c.charCodeAt(0));
      setSt({ s: "busy", step: "Waiting for your signature" });
      const out = await found.provider.signAndSendTransaction(Transaction.from(bytes));
      const sig = typeof out === "string" ? out : out.signature;
      setSt({ s: "done", sig });
    } catch (e) {
      setSt({ s: "error", msg: (e as Error).message || "Cancelled." });
    }
  };
  return (
    <div className="seal-box">
      <button type="button" className="btn btn-ghost btn-small" onClick={seal} disabled={st.s === "busy"}>
        {st.s === "busy" ? `${st.step}…` : "Seal this score on Solana"}
      </button>
      <span className="muted" style={{ fontSize: 12.5 }}>Your wallet signs a memo. No funds move; one network fee.</span>
      {st.s === "done" && (
        <a href={`/seal/${st.sig}`} className="seal-ok">
          Sealed ✓ view it onchain →
        </a>
      )}
      {st.s === "error" && (
        <span className="field-error" role="alert">
          {st.msg}
        </span>
      )}
    </div>
  );
}
