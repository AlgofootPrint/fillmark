"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type Injected = {
  connect: () => Promise<{ publicKey?: { toString(): string } } | void>;
  publicKey?: { toString(): string } | null;
  signAndSendTransaction?: (tx: unknown) => Promise<{ signature: string } | string>;
};

export function findWallet(): { name: string; provider: Injected } | null {
  const w = window as unknown as Record<string, unknown> & {
    phantom?: { solana?: Injected };
    solflare?: Injected & { isSolflare?: boolean };
    backpack?: Injected;
    solana?: Injected;
  };
  if (w.phantom?.solana) return { name: "Phantom", provider: w.phantom.solana };
  if (w.solflare?.isSolflare) return { name: "Solflare", provider: w.solflare };
  if (w.backpack) return { name: "Backpack", provider: w.backpack };
  if (w.solana) return { name: "Wallet", provider: w.solana };
  return null;
}

export function WalletForm({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const go = (addr: string) => router.push(`/report?wallet=${encodeURIComponent(addr)}`);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!BASE58.test(v)) {
      setError("Paste a Solana wallet address (base58, 32–44 characters).");
      return;
    }
    setError(null);
    go(v);
  };

  const connect = async () => {
    setError(null);
    const found = findWallet();
    if (!found) {
      setError("No Solana wallet extension found. Paste an address instead — Slipmark only reads public onchain data.");
      return;
    }
    try {
      setConnecting(true);
      const res = await found.provider.connect();
      const pk = (res && "publicKey" in res ? res.publicKey : undefined) ?? found.provider.publicKey;
      if (!pk) throw new Error("Wallet did not share an address.");
      go(pk.toString());
    } catch (e) {
      setError((e as Error).message || "Connection was cancelled.");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div>
      <form onSubmit={submit} noValidate>
        <label htmlFor="wallet" className="sr-only">
          Solana wallet address
        </label>
        <div className="field">
          <input
            id="wallet"
            name="wallet"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste any Solana wallet address"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "wallet-error" : undefined}
          />
          <button className="btn" type="submit">
            Audit my fills
          </button>
        </div>
      </form>
      {error && (
        <p id="wallet-error" className="field-error" role="alert">
          {error}
        </p>
      )}
      {!compact && (
        <div className="hero-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={connect} disabled={connecting}>
            {connecting ? "Waiting for wallet…" : "Connect wallet (read-only)"}
          </button>
          <a href="/report?demo=1" className="btn btn-ghost btn-small">
            Open the recorded demo
          </a>
        </div>
      )}
    </div>
  );
}
