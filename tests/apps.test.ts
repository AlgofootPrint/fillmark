import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { parseSwap } from "../src/lib/solana/parse";
import { attributeApp, APPS } from "../src/lib/apps";
import { applyBlockMark, assess, blockBeforeMark, type TokenMeta, type TokenTrade } from "../src/lib/tca/compute";

const load = (prefix: string) => {
  const f = readdirSync("tests/fixtures/tx").find((x) => x.startsWith(prefix))!;
  const { wallet, tx } = JSON.parse(readFileSync(`tests/fixtures/tx/${f}`, "utf8"));
  return parseSwap(tx, wallet, f.replace(".json", "")).swap!;
};

describe("fee transfers measured from the transaction itself (real mainnet buy)", () => {
  const s = load("4GLAaHTx");
  it("finds exactly the 1% fee: 0.02 SOL on a 2.02 SOL buy, split across three recipients", () => {
    const total = s.feeTransfers.reduce((a, f) => a + f.lamports, 0);
    expect(total).toBe(20_000_000);
    expect(s.feeTransfers.map((f) => f.lamports).sort((a, b) => b - a)).toEqual([9_600_000, 6_400_000, 4_000_000]);
  });
  it("does not mistake the 2 SOL wrap into wSOL for a fee", () => {
    expect(s.feeTransfers.some((f) => f.lamports >= 1_000_000_000)).toBe(false);
  });
  it("attributes it as an unlabelled app with a 48/32/20 split, never guessing a brand", () => {
    const a = attributeApp(s);
    expect(a.labelled).toBe(false);
    expect(a.id.startsWith("unlabelled:")).toBe(true);
    expect(a.recipients.map((r) => Math.round(r.share * 100))).toEqual([48, 32, 20]);
  });
});

describe("app labels", () => {
  it("a transfer to a DefiLlama-listed fee wallet is labelled with its source", () => {
    const a = attributeApp({ programs: [], feeTransfers: [{ to: "AVUCZyuT35YSuj4RH7fwiyPu82Djn2Hfg7y2ND2XcnZH", lamports: 1000 }] });
    expect(a.name).toBe("Photon");
    expect(a.source).toMatch(/dimension-adapters/);
  });
  it("an app's own router program is enough to label it", () => {
    const a = attributeApp({ programs: [APPS[0].programs[0]], feeTransfers: [] });
    expect(a.id).toBe("axiom");
  });
  it("no third-party transfer means no app fee", () => {
    expect(attributeApp({ programs: [], feeTransfers: [] }).id).toBe("none");
  });
});

describe("block-before mark", () => {
  const MINT = "TOKEN";
  const tr = (tx: string, block: number, ts: number, price: number): TokenTrade => ({
    tx_hash: tx, block_number: block, block_timestamp: new Date(ts * 1000).toISOString(), pool_address: "P",
    from_token_address: "SOL", to_token_address: MINT, price_from_in_usd: "60", price_to_in_usd: String(price),
  });
  const T = 1_800_000_000;
  it("uses the latest trade in a strictly earlier block — never our own block", () => {
    const m = blockBeforeMark(MINT, "mine", 100, T, [tr("a", 98, T - 2, 1.0), tr("b", 99, T - 1, 1.1), tr("c", 100, T, 5), tr("mine", 100, T, 9)]);
    expect(m?.priceUsd).toBe(1.1);
    expect(m?.block).toBe(99);
  });
  it("refuses a mark older than two minutes", () => {
    expect(blockBeforeMark(MINT, "mine", 100, T, [tr("a", 50, T - 300, 1)])).toBeNull();
  });
  it("drift + execution always equals the market cost", () => {
    const SOL = "So11111111111111111111111111111111111111112";
    const meta = new Map<string, TokenMeta>();
    const swap = { signature: "x", slot: 100, blockTime: T, sold: { mint: SOL, raw: "1", decimals: 9, amount: 1 }, bought: { mint: MINT, raw: "1", decimals: 0, amount: 50 },
      feeLamports: 0, tipLamports: 0, rentLamports: 0, venues: [], programs: [], feeTransfers: [], accountKeys: [] };
    const ar = (p: number) => ({ priceUsd: p, candleTs: T - 120, staleSec: 60, pool: "P", poolName: "n", source: "s" });
    const a = assess(swap, meta, ar(60), ar(1.0), ar(60), null);
    applyBlockMark(a, { mint: MINT, priceUsd: 1.1, block: 99, ageSec: 1, tx: "b", pool: "P" });
    expect(a.marketCostUsd).toBeCloseTo(10, 9); // 60 − 50×1.0
    expect(a.executionUsd).toBeCloseTo(5, 9); // 60 − 50×1.1
    expect(a.driftUsd! + a.executionUsd!).toBeCloseTo(a.marketCostUsd!, 9);
  });
});

describe("block-before mark robustness", () => {
  const MINT = "TOKEN";
  const T = 1_800_000_000;
  const tr = (tx: string, block: number, price: number, anomalous = false): TokenTrade => ({
    tx_hash: tx, block_number: block, block_timestamp: new Date((T - (100 - block)) * 1000).toISOString(), pool_address: "P",
    from_token_address: "SOL", to_token_address: MINT, price_from_in_usd: "60", price_to_in_usd: String(price), is_anomalous: anomalous,
  });
  it("skips anomalous prints and takes the median of the last three", () => {
    const m = blockBeforeMark(MINT, "me", 100, T, [tr("a", 96, 1.0), tr("b", 97, 1.2), tr("c", 98, 1.1), tr("x", 99, 50, true)]);
    expect(m?.priceUsd).toBe(1.1);
    expect(m?.prints).toBe(3);
  });
});

describe("attribution precedence", () => {
  it("a labelled router program wins over another app's (shared or stale) fee wallet", () => {
    const a = attributeApp({
      programs: ["FLASHX8DrLbgeR8FcfNV1F5krxYcYMUdBkrP1EPBtxB9"],
      feeTransfers: [{ to: "9RYJ3qr5eU5xAooqVcbmdeusjcViL5Nkiq7Gske3tiKq", lamports: 1_000_000 } as never],
    });
    expect(a.id).toBe("axiom");
    expect(a.matchedBy).toBe("program");
    expect(a.ownCutLamports).toBe(0); // the BullX-listed wallet is not counted as Axiom's own cut
  });
});

describe("fee-wallet attribution needs the majority of the fee", () => {
  const BLOOM = "7HeD6sLLqAnKVRuSfc1Ko3BSPMNKWgGTiWLKXJF31vKM";
  it("a token amount to an app's wallet does not make the trade that app's", () => {
    const a = attributeApp({ programs: [], feeTransfers: [{ to: "2nyhqdwKcJZR2vcqCyrYsaPVdAnFoJjiksCXJ7hfEYgD", lamports: 1_000_000 }, { to: BLOOM, lamports: 100_000 }] as never });
    expect(a.id).not.toBe("bloom");
  });
  it("the app's wallet taking most of the fee does", () => {
    const a = attributeApp({ programs: [], feeTransfers: [{ to: BLOOM, lamports: 900_000 }, { to: "2nyhqdwKcJZR2vcqCyrYsaPVdAnFoJjiksCXJ7hfEYgD", lamports: 100_000 }] as never });
    expect(a.id).toBe("bloom");
  });
});
