import { describe, expect, it } from "vitest";
import { applyBlockMark, assess, median, reconcile, sandwichOrder, summarize, type IndexedTrade, type TokenMeta } from "../src/lib/tca/compute";
import { findSandwich } from "../src/lib/audit";
import type { ParsedSwap } from "../src/lib/types";

const SOL = "So11111111111111111111111111111111111111112";
const MEME = "MEMEmint111111111111111111111111111111111111";
const swap = (over: Partial<ParsedSwap> = {}): ParsedSwap => ({
  signature: "sigA",
  slot: 1,
  blockTime: 1_800_000_030,
  sold: { mint: SOL, raw: "2020000000", decimals: 9, amount: 2.02 },
  bought: { mint: MEME, raw: "1000000000", decimals: 6, amount: 1000 },
  feeLamports: 50_000,
  tipLamports: 0,
  rentLamports: 2_039_280,
  venues: ["Jupiter"],
  programs: [],
  feeTransfers: [],
  accountKeys: [],
  ...over,
});
const arrival = (p: number) => ({ priceUsd: p, candleTs: 1_799_999_940, staleSec: 30, pool: "P", poolName: "X / SOL", source: "test" });
const meta = new Map<string, TokenMeta>([
  [SOL, { symbol: "SOL", name: "Solana", image: null, coingeckoId: "solana", priceUsd: 200, reserveUsd: 1e9 }],
  [MEME, { symbol: "MEME", name: "Meme", image: null, coingeckoId: null, priceUsd: 0.39, reserveUsd: 50_000 }],
]);

describe("implementation shortfall vs arrival price", () => {
  it("prices both legs at the prior-minute Coingecko close", () => {
    // 2.02 SOL @ $200 = $404 in; 1000 MEME @ $0.39 = $390 out → $14 market cost (≈346.5 bps)
    const a = assess(swap(), meta, arrival(200), arrival(0.39), arrival(200), null);
    expect(a.sold.valueUsd).toBeCloseTo(404, 6);
    expect(a.bought.valueUsd).toBeCloseTo(390, 6);
    expect(a.marketCostUsd).toBeCloseTo(14, 6);
    expect(a.marketCostBps).toBeCloseTo(346.53, 1);
    expect(a.networkFeeUsd).toBeCloseTo(0.01, 6);
    expect(a.totalCostUsd).toBeCloseTo(14.01, 6);
    expect(a.side).toBe("buy");
  });

  it("refundable rent is reported but never counted as cost", () => {
    const a = assess(swap(), meta, arrival(200), arrival(0.39), arrival(200), null);
    expect(a.rentSol).toBeCloseTo(0.00203928, 8);
    expect(a.totalCostUsd).toBeCloseTo(14.01, 6);
  });

  it("an unpriced leg makes the swap unpriced — excluded from totals, never zero-filled", () => {
    const a = assess(swap(), meta, arrival(200), { error: "No Coingecko candle before this trade" }, arrival(200), null);
    expect(a.priced).toBe(false);
    expect(a.totalCostUsd).toBeNull();
    expect(a.unpricedReason).toMatch(/MEME/);
    const s = summarize([a], [], 200);
    expect(s.priced).toBe(0);
    expect(s.unpriced).toBe(1);
    expect(s.totalCostUsd).toBe(0);
    expect(s.weightedBps).toBeNull();
  });

  it("favourable drift shows as negative cost rather than being clipped", () => {
    const a = assess(swap(), meta, arrival(200), arrival(0.41), arrival(200), null);
    expect(a.marketCostUsd!).toBeLessThan(0);
  });
});

describe("reconciliation with Coingecko's trade index", () => {
  const row = (o: Partial<IndexedTrade>): IndexedTrade => ({
    tx_hash: "sigA", pool_address: "POOL1", pool_dex: "pumpswap", from_token_address: SOL, to_token_address: MEME,
    from_token_amount: "2.0", to_token_amount: "1000", price_from_in_usd: "200", price_to_in_usd: "0.39", block_number: 10, ...o,
  });

  it("splits cost into off-pool fees and in-pool execution that sum to the market cost", () => {
    const rec = reconcile(swap(), [row({})], 200, 0.39);
    expect(rec.status).toBe("matched");
    if (rec.status !== "matched") return;
    expect(rec.offPoolUsd).toBeCloseTo(4, 6); // 0.02 SOL never reached the pool
    expect(rec.inPoolUsd).toBeCloseTo(10, 6); // 2 SOL × $200 − 1000 × $0.39
    expect(rec.offPoolUsd + rec.inPoolUsd).toBeCloseTo(14, 6);
  });

  it("multi-hop routes net out the intermediate asset", () => {
    const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const rec = reconcile(swap(), [
      row({ to_token_address: USDC, to_token_amount: "400" }),
      row({ pool_address: "POOL2", from_token_address: USDC, from_token_amount: "400" }),
    ], 200, 0.39);
    expect(rec.status).toBe("matched");
    if (rec.status === "matched") expect(rec.hops).toBe(2);
  });

  it("a route with a hop missing from the index is partial, never a negative 'fee' (real case: token→X→cbBTC→SOL)", () => {
    const CBBTC = "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij";
    const X = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
    const sell = swap({ sold: { mint: MEME, raw: "1045937", decimals: 0, amount: 1045937 }, bought: { mint: SOL, raw: "4606953750", decimals: 9, amount: 4.60695375 } });
    const rec = reconcile(sell, [
      row({ from_token_address: MEME, from_token_amount: "996568.96", to_token_address: X, to_token_amount: "0.00552991" }),
      row({ pool_address: "P2", from_token_address: X, from_token_amount: "0.00552991", to_token_address: CBBTC, to_token_amount: "0.00553239" }),
      row({ pool_address: "P3", from_token_address: MEME, from_token_amount: "49368.23", to_token_address: SOL, to_token_amount: "0.219362878" }),
    ], 0.00028, 60);
    expect(rec.status).toBe("partial");
    if (rec.status === "partial") expect(rec.note).toMatch(/missing from Coingecko's index/);
  });

  it("a swap Coingecko did not index is reported as not-indexed", () => {
    expect(reconcile(swap(), [row({ tx_hash: "other" })], 200, 0.39).status).toBe("not-indexed");
  });

  it("an index outage is reported as unavailable, not as a mismatch", () => {
    expect(reconcile(swap(), null, 200, 0.39).status).toBe("unavailable");
  });
});

describe("sandwich pattern", () => {
  const t = (hash: string, from: string, kind: string, block = 100, pool = "P") => ({ tx_hash: hash, tx_from_address: from, kind, block_number: block, pool_address: pool });
  it("flags one address buying and selling around us in the same block and pool", () => {
    const r = findSandwich("me", "W", ["P"], [t("a", "BOT", "buy"), t("me", "W", "buy"), t("b", "BOT", "sell")]);
    expect(r?.attacker).toBe("BOT");
  });
  it("does not flag unrelated traders or other blocks", () => {
    expect(findSandwich("me", "W", ["P"], [t("a", "X", "buy"), t("me", "W", "buy"), t("b", "Y", "sell")])).toBeNull();
    expect(findSandwich("me", "W", ["P"], [t("a", "BOT", "buy", 99), t("me", "W", "buy"), t("b", "BOT", "sell", 101)])).toBeNull();
    expect(findSandwich("me", "W", ["P"], [t("a", "BOT", "buy", 100, "Q"), t("me", "W", "buy"), t("b", "BOT", "sell", 100, "Q")])).toBeNull();
  });
});

describe("sandwich order in the block", () => {
  const t = (hash: string, from: string, kind: string) => ({ tx_hash: hash, tx_from_address: from, kind, block_number: 100, pool_address: "P" });
  const flag = findSandwich("me", "W", ["P"], [t("a", "BOT", "buy"), t("me", "W", "buy"), t("b", "BOT", "sell")])!;
  it("keeps the attacker's same-direction trade as the front-run and the opposite one as the back-run", () => {
    expect(flag.frontTx).toBe("a");
    expect(flag.backTx).toBe("b");
    expect(flag.order).toBe("unverified");
  });
  it("is a sandwich only when Solana's block order brackets our transaction", () => {
    expect(sandwichOrder(flag, "me", ["x", "a", "me", "y", "b"])).toBe("bracketed");
    expect(sandwichOrder(flag, "me", ["me", "a", "b"])).toBe("not-bracketed");
    expect(sandwichOrder(flag, "me", ["b", "me", "a"])).toBe("not-bracketed");
    expect(sandwichOrder(flag, "me", ["a", "b"])).toBe("unknown");
  });
});

describe("routes Coingecko can't close fall back to the transaction's own transfers", () => {
  const app = { id: "axiom", name: "Axiom", labelled: true, source: null, feeLamports: 20_200_000, recipients: [], program: null, tokenFees: [], matchedBy: "fee-wallet" as const, ownCutLamports: 20_200_000 };
  const idx = (o: Partial<IndexedTrade>): IndexedTrade => ({
    tx_hash: "sigA", pool_address: "POOL1", pool_dex: "pumpswap", from_token_address: SOL, to_token_address: MEME,
    from_token_amount: "2.0", to_token_amount: "1000", price_from_in_usd: "200", price_to_in_usd: "0.39", block_number: 10, ...o,
  });
  it("a missing hop is split onchain: off-pool = fee transfers, in-pool = the rest, kept out of the verified totals", () => {
    const X = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
    const a = assess({ ...swap(), app }, meta, arrival(200), arrival(0.39), arrival(200), [idx({ to_token_address: X, to_token_amount: "5" })]);
    expect(a.reconciliation.status).toBe("onchain");
    if (a.reconciliation.status !== "onchain") return;
    expect(a.reconciliation.why).toMatch(/missing from Coingecko|do not cover both legs/);
    expect(a.reconciliation.offPoolUsd).toBeCloseTo(4.04, 6); // 0.0202 SOL × $200
    expect(a.reconciliation.offPoolUsd + a.reconciliation.inPoolUsd).toBeCloseTo(a.marketCostUsd!, 9);
    const s = summarize([a], [], 200);
    expect(s.reconciled).toBe(0);
    expect(s.offPoolUsd).toBe(0);
    expect(s.onchainSplit.n).toBe(1);
  });
  it("an amount disagreement stays partial: it is a conflict between sources, not a gap", () => {
    const a = assess({ ...swap(), app }, meta, arrival(200), arrival(0.39), arrival(200), [idx({ to_token_amount: "1500" })]);
    expect(a.reconciliation.status).toBe("partial");
  });
  it("a swap Coingecko never indexed is split onchain too", () => {
    const a = assess({ ...swap(), app }, meta, arrival(200), arrival(0.39), arrival(200), [idx({ tx_hash: "other" })]);
    expect(a.reconciliation.status).toBe("onchain");
  });
});

describe("per-swap cost uses the block-before price when there is one", () => {
  it("falls back to the minute mark without a block mark, switches to execution with one", () => {
    const a = assess(swap(), meta, arrival(200), arrival(0.39), arrival(200), null);
    applyBlockMark(a, null);
    expect(a.costBasis).toBe("minute");
    expect(a.swapCostUsd).toBeCloseTo(a.totalCostUsd!, 9);
    // The meme traded at $0.395 in the block before: 2.02 × 200 − 1000 × 0.395 = $9 execution + $0.01 network.
    applyBlockMark(a, { mint: MEME, priceUsd: 0.395, block: 9, ageSec: 1, tx: "t", pool: "P", prints: 3 });
    expect(a.costBasis).toBe("block");
    expect(a.swapCostUsd).toBeCloseTo(9.01, 6);
    expect(a.swapCostBps).toBeCloseTo((9.01 / 404) * 1e4, 6);
    expect(a.totalCostUsd).toBeCloseTo(14.01, 6); // totals keep the minute mark
  });
});

describe("helpers", () => {
  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});
