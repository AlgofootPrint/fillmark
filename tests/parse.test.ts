import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { parseSwap, type RpcTx } from "../src/lib/solana/parse";
import { WSOL_MINT } from "../src/lib/types";

const DIR = "tests/fixtures/tx";
const load = (prefix: string) => {
  const f = readdirSync(DIR).find((x) => x.startsWith(prefix))!;
  const { wallet, tx } = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as { wallet: string; tx: RpcTx };
  return { wallet, tx, sig: f.replace(".json", "") };
};
const all = readdirSync(DIR).map((f) => ({ sig: f.replace(".json", ""), ...JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) }));

describe("parseSwap on real mainnet transactions", () => {
  it("classifies every recorded transaction without throwing", () => {
    const reasons = new Map<string, number>();
    for (const { sig, wallet, tx } of all) {
      const r = parseSwap(tx, wallet, sig);
      expect(Boolean(r.swap) !== Boolean(r.skipped)).toBe(true);
      const k = r.swap ? "swap" : r.skipped!.reason;
      reasons.set(k, (reasons.get(k) ?? 0) + 1);
    }
    expect(reasons.get("swap")).toBeGreaterThanOrEqual(40);
  });

  it("every detected swap has two distinct assets and positive amounts", () => {
    for (const { sig, wallet, tx } of all) {
      const s = parseSwap(tx, wallet, sig).swap;
      if (!s) continue;
      expect(s.sold.mint).not.toBe(s.bought.mint);
      expect(s.sold.amount).toBeGreaterThan(0);
      expect(s.bought.amount).toBeGreaterThan(0);
      expect(BigInt(s.sold.raw)).toBeGreaterThan(0n);
    }
  });

  it("SOL legs conserve lamports: Δbalance = −sold − fee − tips − rent (buys) ", () => {
    for (const { sig, wallet, tx } of all) {
      const s = parseSwap(tx, wallet, sig).swap;
      if (!s || s.sold.mint !== WSOL_MINT) continue;
      const keys = (tx as RpcTx).transaction.message.accountKeys.map((k) => k.pubkey);
      const w = keys.indexOf(wallet);
      const hasPersistentWsol = [...(tx.meta.preTokenBalances ?? []), ...(tx.meta.postTokenBalances ?? [])].some(
        (b: { owner?: string; mint: string }) => b.owner === wallet && b.mint === WSOL_MINT,
      );
      if (hasPersistentWsol) continue;
      const delta = tx.meta.postBalances[w] - tx.meta.preBalances[w];
      expect(delta).toBe(-Number(s.sold.raw) - s.feeLamports - s.tipLamports - s.rentLamports);
    }
  });

  it("decodes a known PumpSwap buy routed through Jupiter, including the 1% off-pool fee in the SOL leg", () => {
    const { wallet, tx, sig } = load("4GLAaHTx");
    const s = parseSwap(tx, wallet, sig).swap!;
    expect(s.sold.mint).toBe(WSOL_MINT);
    expect(s.sold.amount).toBeCloseTo(2.02, 6); // 2 SOL into the pool + 0.02 SOL fee paid outside it
    expect(s.bought.mint.startsWith("EqFSGH")).toBe(true);
    expect(s.rentLamports).toBeGreaterThan(0); // new token account: refundable, not a trading cost
    expect(s.venues).toContain("Jupiter");
  });

  it("decodes a known sell into SOL", () => {
    const { wallet, tx, sig } = load("5GZ8Kfc");
    const s = parseSwap(tx, wallet, sig).swap!;
    expect(s.bought.mint).toBe(WSOL_MINT);
    expect(s.bought.amount).toBeCloseTo(1.62244, 4);
  });
});

describe("parseSwap negative paths", () => {
  it("fee-distribution airdrop (one asset in, nothing out) is not a swap", () => {
    const { wallet, tx, sig } = load("2owMbdR6");
    expect(parseSwap(tx, wallet, sig).skipped?.reason).toBe("not-a-swap");
  });

  it("native deposit (SOL out, nothing in) is not a swap", () => {
    const { wallet, tx, sig } = load("39cpXdZ8");
    expect(parseSwap(tx, wallet, sig).skipped?.reason).toBe("not-a-swap");
  });

  it("missing transaction is reported, not guessed", () => {
    expect(parseSwap(null, "x", "sig").skipped?.reason).toBe("not-found");
  });

  it("failed transaction is skipped but its burned fee is kept", () => {
    const { wallet, tx, sig } = load("4GLAaHTx");
    const failed = structuredClone(tx);
    failed.meta!.err = { InstructionError: [3, { Custom: 6001 }] };
    const r = parseSwap(failed, wallet, sig);
    expect(r.skipped?.reason).toBe("failed");
    expect(r.skipped?.feeLamports).toBe(tx.meta!.fee);
  });

  it("transaction for a different wallet yields nothing for this wallet", () => {
    const { tx, sig } = load("4GLAaHTx");
    expect(parseSwap(tx, "11111111111111111111111111111111", sig).skipped?.reason).toBe("not-a-swap");
  });

  it("three-asset change is flagged multi-asset, never forced into a swap", () => {
    const { wallet, tx, sig } = load("4GLAaHTx");
    const t = structuredClone(tx);
    t.meta!.postTokenBalances = [
      ...(t.meta!.postTokenBalances ?? []),
      { accountIndex: 999, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", owner: wallet, uiTokenAmount: { amount: "5000000", decimals: 6 } },
    ];
    expect(parseSwap(t, wallet, sig).skipped?.reason).toBe("multi-asset");
  });
});
