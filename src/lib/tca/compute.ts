import type { ParsedSwap } from "../types";
import type { AppAttribution } from "../apps";
import type { ArrivalPrice } from "./prices";

export interface TokenMeta {
  symbol: string;
  name: string;
  image: string | null;
  coingeckoId: string | null;
  priceUsd: number | null;
  /** Total liquidity across the token's pools tracked by Coingecko. */
  reserveUsd: number | null;
  topPool?: { address: string; name: string; reserveUsd: number | null; dex: string | null };
}

/** The subset of a Coingecko indexed trade we reconcile against. */
export interface IndexedTrade {
  tx_hash: string;
  pool_address: string;
  pool_dex: string;
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd: string;
  price_to_in_usd: string;
  block_number: number;
}

export type Reconciliation =
  | { status: "matched"; hops: number; intermediates: number; pools: { address: string; dex: string }[]; poolIn: number; poolOut: number; offPoolUsd: number; inPoolUsd: number }
  | { status: "partial"; hops: number; pools: { address: string; dex: string }[]; note: string }
  | { status: "not-indexed" }
  | { status: "unavailable"; note: string };

export interface PricedLeg {
  mint: string;
  symbol: string;
  amount: number;
  arrival: ArrivalPrice | null;
  valueUsd: number | null;
}

export interface SwapAssessment {
  signature: string;
  blockTime: number;
  venues: string[];
  side: "buy" | "sell" | "swap";
  sold: PricedLeg;
  bought: PricedLeg;
  priced: boolean;
  unpricedReason?: string;
  /** value in − value out, both marked at Coingecko arrival price. */
  marketCostUsd: number | null;
  marketCostBps: number | null;
  networkFeeUsd: number | null;
  tipUsd: number | null;
  totalCostUsd: number | null;
  totalCostBps: number | null;
  rentSol: number;
  reconciliation: Reconciliation;
  sandwich?: { attacker: string; block: number; pool: string } | null;
  /** Which app executed this swap (DefiLlama label or onchain fingerprint), with the fee it took. */
  app: AppAttribution;
  appFeeUsd: number | null;
  appFeeBps: number | null;
  /** Last Coingecko-indexed trade of the token in an earlier block — the tightest pre-trade price available. */
  blockMark?: BlockMark | null;
  /** Cost at the block-before price (app fee + in-pool impact/LP/MEV). Null when no block mark. */
  executionUsd?: number | null;
  /** Market move between the minute mark and the block before yours. marketCost = drift + execution. */
  driftUsd?: number | null;
}

export interface BlockMark {
  mint: string;
  priceUsd: number;
  block: number;
  ageSec: number;
  tx: string;
  pool: string;
}

export interface TokenTrade {
  tx_hash: string;
  block_number: number;
  block_timestamp: string;
  pool_address: string;
  from_token_address: string;
  to_token_address: string;
  price_from_in_usd: string;
  price_to_in_usd: string;
}

/** The last trade of `mint` (any pool, any trader) in a block strictly before our swap's block. */
export function blockBeforeMark(mint: string, signature: string, slot: number, blockTime: number, trades: TokenTrade[]): BlockMark | null {
  const own = trades.find((t) => t.tx_hash === signature);
  const myBlock = own?.block_number ?? slot;
  let best: TokenTrade | null = null;
  for (const t of trades) {
    if (t.tx_hash === signature || t.block_number >= myBlock) continue;
    if (!best || t.block_number > best.block_number) best = t;
  }
  if (!best) return null;
  const priceUsd = Number(best.from_token_address === mint ? best.price_from_in_usd : best.to_token_address === mint ? best.price_to_in_usd : NaN);
  if (!(priceUsd > 0)) return null;
  const ageSec = Math.max(0, blockTime - Math.floor(Date.parse(best.block_timestamp) / 1000));
  if (ageSec > 120) return null;
  return { mint, priceUsd, block: best.block_number, ageSec, tx: best.tx_hash, pool: best.pool_address };
}

/** Split market cost into drift (before your block) and execution (at the block-before price). */
export function applyBlockMark(a: SwapAssessment, mark: BlockMark | null): void {
  a.blockMark = mark;
  if (!mark || !a.priced || a.side === "swap" || a.marketCostUsd === null) {
    a.executionUsd = null;
    a.driftUsd = null;
    return;
  }
  const soldP = a.sold.mint === mark.mint ? mark.priceUsd : a.sold.arrival!.priceUsd;
  const boughtP = a.bought.mint === mark.mint ? mark.priceUsd : a.bought.arrival!.priceUsd;
  a.executionUsd = a.sold.amount * soldP - a.bought.amount * boughtP;
  a.driftUsd = a.marketCostUsd - a.executionUsd;
}

export const STABLES = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);
export const SOL_MINT = "So11111111111111111111111111111111111111112";

const BASE_ASSETS = new Set([SOL_MINT, ...STABLES]);

export function sideOf(swap: Pick<ParsedSwap, "sold" | "bought">): "buy" | "sell" | "swap" {
  const soldBase = BASE_ASSETS.has(swap.sold.mint);
  const boughtBase = BASE_ASSETS.has(swap.bought.mint);
  if (soldBase && !boughtBase) return "buy";
  if (!soldBase && boughtBase) return "sell";
  return "swap";
}

/** Reconcile our onchain parse with Coingecko's independent index of the same transaction. */
export function reconcile(swap: ParsedSwap, trades: IndexedTrade[] | null, ps: number | null, pb: number | null): Reconciliation {
  if (trades === null) return { status: "unavailable", note: "Coingecko wallet trade index not loaded" };
  const rows = trades.filter((t) => t.tx_hash === swap.signature);
  if (!rows.length) return { status: "not-indexed" };
  const pools = [...new Map(rows.map((r) => [r.pool_address, { address: r.pool_address, dex: r.pool_dex }])).values()];
  // Net flow per token across the indexed hops. A complete route leaves every intermediate token at ~zero.
  const net = new Map<string, { net: number; flow: number }>();
  const add = (m: string, d: number) => {
    const cur = net.get(m) ?? { net: 0, flow: 0 };
    cur.net += d;
    cur.flow += Math.abs(d);
    net.set(m, cur);
  };
  for (const r of rows) {
    add(r.from_token_address, -Number(r.from_token_amount));
    add(r.to_token_address, Number(r.to_token_amount));
  }
  const poolIn = -(net.get(swap.sold.mint)?.net ?? 0);
  const poolOut = net.get(swap.bought.mint)?.net ?? 0;
  if (!(poolIn > 0) || !(poolOut > 0)) {
    return { status: "partial", hops: rows.length, pools, note: "Indexed hops do not cover both legs of this swap" };
  }
  for (const [m, v] of net) {
    if (m === swap.sold.mint || m === swap.bought.mint) continue;
    if (Math.abs(v.net) > v.flow * 0.005) {
      return { status: "partial", hops: rows.length, pools, note: `A hop through ${m.slice(0, 4)}…${m.slice(-4)} is missing from Coingecko's index, so the route can't be closed` };
    }
  }
  // Off-pool fees are taken *from* the wallet, so each side must sit in a plausible band.
  const offIn = (swap.sold.amount - poolIn) / swap.sold.amount;
  const offOut = (poolOut - swap.bought.amount) / poolOut;
  if (offIn < -0.002 || offOut < -0.002 || offIn > 0.1 || offOut > 0.1) {
    return { status: "partial", hops: rows.length, pools, note: "Indexed amounts differ from the onchain amounts by more than a fee could explain" };
  }
  if (ps === null || pb === null) {
    return { status: "partial", hops: rows.length, pools, note: "Matched, but a leg is unpriced" };
  }
  const offPoolUsd = (swap.sold.amount - poolIn) * ps + (poolOut - swap.bought.amount) * pb;
  const inPoolUsd = poolIn * ps - poolOut * pb;
  const intermediates = [...net.keys()].filter((m) => m !== swap.sold.mint && m !== swap.bought.mint).length;
  return { status: "matched", hops: rows.length, intermediates, pools, poolIn, poolOut, offPoolUsd, inPoolUsd };
}

/**
 * Implementation shortfall vs. arrival price:
 *   cost = (sold × P_sold) − (bought × P_bought), both at the Coingecko close of the minute before execution.
 * Positive = you gave up value; negative = the fill beat the prior-minute price (favourable drift).
 */
export function assess(
  swap: ParsedSwap & { app?: AppAttribution },
  meta: Map<string, TokenMeta>,
  arrivalSold: ArrivalPrice | { error: string },
  arrivalBought: ArrivalPrice | { error: string },
  arrivalSol: ArrivalPrice | { error: string },
  indexed: IndexedTrade[] | null,
): SwapAssessment {
  const okS = "priceUsd" in arrivalSold ? arrivalSold : null;
  const okB = "priceUsd" in arrivalBought ? arrivalBought : null;
  const okSol = "priceUsd" in arrivalSol ? arrivalSol : null;
  const sym = (m: string) => meta.get(m)?.symbol ?? `${m.slice(0, 4)}…${m.slice(-4)}`;
  const sold: PricedLeg = { mint: swap.sold.mint, symbol: sym(swap.sold.mint), amount: swap.sold.amount, arrival: okS, valueUsd: okS ? swap.sold.amount * okS.priceUsd : null };
  const bought: PricedLeg = { mint: swap.bought.mint, symbol: sym(swap.bought.mint), amount: swap.bought.amount, arrival: okB, valueUsd: okB ? swap.bought.amount * okB.priceUsd : null };
  const priced = sold.valueUsd !== null && bought.valueUsd !== null && sold.valueUsd > 0;
  const marketCostUsd = priced ? sold.valueUsd! - bought.valueUsd! : null;
  const marketCostBps = priced ? (marketCostUsd! / sold.valueUsd!) * 1e4 : null;
  const networkFeeUsd = okSol ? (swap.feeLamports / 1e9) * okSol.priceUsd : null;
  const tipUsd = okSol ? (swap.tipLamports / 1e9) * okSol.priceUsd : null;
  const totalCostUsd = priced && networkFeeUsd !== null ? marketCostUsd! + networkFeeUsd + (tipUsd ?? 0) : null;
  const totalCostBps = totalCostUsd !== null ? (totalCostUsd / sold.valueUsd!) * 1e4 : null;
  let unpricedReason: string | undefined;
  if (!priced) unpricedReason = "error" in arrivalSold ? `${sold.symbol}: ${arrivalSold.error}` : "error" in arrivalBought ? `${bought.symbol}: ${arrivalBought.error}` : "Zero-value leg";
  const app: AppAttribution = swap.app ?? { id: "none", name: "No app fee", labelled: false, source: null, feeLamports: 0, recipients: [], program: null };
  const appFeeUsd = okSol ? (app.feeLamports / 1e9) * okSol.priceUsd : null;
  return {
    app,
    appFeeUsd,
    appFeeBps: appFeeUsd !== null && sold.valueUsd ? (appFeeUsd / sold.valueUsd) * 1e4 : null,
    signature: swap.signature,
    blockTime: swap.blockTime,
    venues: swap.venues,
    side: sideOf(swap),
    sold,
    bought,
    priced,
    unpricedReason,
    marketCostUsd,
    marketCostBps,
    networkFeeUsd,
    tipUsd,
    totalCostUsd,
    totalCostBps,
    rentSol: swap.rentLamports / 1e9,
    reconciliation: reconcile(swap, indexed, okS?.priceUsd ?? null, okB?.priceUsd ?? null),
  };
}

/* ---------------- Aggregates ---------------- */

export interface Summary {
  swaps: number;
  priced: number;
  unpriced: number;
  volumeUsd: number;
  marketCostUsd: number;
  networkFeeUsd: number;
  tipUsd: number;
  totalCostUsd: number;
  /** Volume-weighted cost in basis points. */
  weightedBps: number | null;
  medianBps: number | null;
  /** Cost that never reached a pool (bot/platform/aggregator fees), from reconciled swaps only. */
  offPoolUsd: number;
  inPoolUsd: number;
  reconciled: number;
  notIndexed: number;
  failedTxs: number;
  failedFeeUsd: number;
  sandwichFlags: number;
  /** Decomposition over swaps that have a block-before mark. */
  decomposed: number;
  driftUsd: number;
  executionUsd: number;
  appFeeUsd: number;
  inPoolUsd2: number;
  /** Fee transfers vs Coingecko-reconciled off-pool value, on swaps that have both. */
  feeCheck: { n: number; transfersUsd: number; offPoolUsd: number };
  byApp: { id: string; name: string; labelled: boolean; source: string | null; swaps: number; volumeUsd: number; appFeeUsd: number; appFeeBps: number | null; medianExecBps: number | null }[];
  byToken: { mint: string; symbol: string; swaps: number; volumeUsd: number; costUsd: number; bps: number | null }[];
  bySize: { label: string; min: number; max: number; swaps: number; medianBps: number | null }[];
  worst: string[]; // signatures, highest total cost first
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const SIZE_BUCKETS = [
  { label: "< $100", min: 0, max: 100 },
  { label: "$100–1k", min: 100, max: 1000 },
  { label: "$1k–10k", min: 1000, max: 10000 },
  { label: "$10k +", min: 10000, max: Infinity },
];

export function summarize(rows: SwapAssessment[], failed: { feeLamports: number }[], solUsd: number | null): Summary {
  const priced = rows.filter((r) => r.priced && r.totalCostUsd !== null);
  const volumeUsd = priced.reduce((s, r) => s + r.sold.valueUsd!, 0);
  const marketCostUsd = priced.reduce((s, r) => s + r.marketCostUsd!, 0);
  const networkFeeUsd = priced.reduce((s, r) => s + (r.networkFeeUsd ?? 0), 0);
  const tipUsd = priced.reduce((s, r) => s + (r.tipUsd ?? 0), 0);
  const totalCostUsd = marketCostUsd + networkFeeUsd + tipUsd;
  const matched = priced.filter((r) => r.reconciliation.status === "matched");
  const offPoolUsd = matched.reduce((s, r) => s + (r.reconciliation.status === "matched" ? r.reconciliation.offPoolUsd : 0), 0);
  const inPoolUsd = matched.reduce((s, r) => s + (r.reconciliation.status === "matched" ? r.reconciliation.inPoolUsd : 0), 0);

  const tokenMap = new Map<string, { mint: string; symbol: string; swaps: number; volumeUsd: number; costUsd: number }>();
  for (const r of priced) {
    const t = r.side === "sell" ? r.sold : r.bought; // attribute to the non-base asset
    const cur = tokenMap.get(t.mint) ?? { mint: t.mint, symbol: t.symbol, swaps: 0, volumeUsd: 0, costUsd: 0 };
    cur.swaps++;
    cur.volumeUsd += r.sold.valueUsd!;
    cur.costUsd += r.totalCostUsd!;
    tokenMap.set(t.mint, cur);
  }
  const failedFeeUsd = solUsd ? failed.reduce((s, f) => s + (f.feeLamports / 1e9) * solUsd, 0) : 0;
  const dec = priced.filter((r) => r.executionUsd !== null && r.executionUsd !== undefined);
  const driftUsd = dec.reduce((s, r) => s + r.driftUsd!, 0);
  const executionUsd = dec.reduce((s, r) => s + r.executionUsd!, 0);
  const decFee = dec.reduce((s, r) => s + (r.appFeeUsd ?? 0), 0);
  const both = matched.filter((r) => r.appFeeUsd !== null);
  const appMap = new Map<string, { id: string; name: string; labelled: boolean; source: string | null; swaps: number; volumeUsd: number; appFeeUsd: number; exec: number[] }>();
  for (const r of priced) {
    const cur = appMap.get(r.app.id) ?? { id: r.app.id, name: r.app.name, labelled: r.app.labelled, source: r.app.source, swaps: 0, volumeUsd: 0, appFeeUsd: 0, exec: [] };
    cur.swaps++;
    cur.volumeUsd += r.sold.valueUsd!;
    cur.appFeeUsd += r.appFeeUsd ?? 0;
    if (r.executionUsd !== null && r.executionUsd !== undefined) cur.exec.push((r.executionUsd / r.sold.valueUsd!) * 1e4);
    appMap.set(r.app.id, cur);
  }
  return {
    swaps: rows.length,
    priced: priced.length,
    unpriced: rows.length - priced.length,
    volumeUsd,
    marketCostUsd,
    networkFeeUsd,
    tipUsd,
    totalCostUsd,
    weightedBps: volumeUsd > 0 ? (totalCostUsd / volumeUsd) * 1e4 : null,
    medianBps: median(priced.map((r) => r.totalCostBps!)),
    offPoolUsd,
    inPoolUsd,
    reconciled: matched.length,
    notIndexed: rows.filter((r) => r.reconciliation.status === "not-indexed").length,
    failedTxs: failed.length,
    failedFeeUsd,
    sandwichFlags: rows.filter((r) => r.sandwich).length,
    decomposed: dec.length,
    driftUsd,
    executionUsd,
    appFeeUsd: decFee,
    inPoolUsd2: executionUsd - decFee,
    feeCheck: {
      n: both.length,
      transfersUsd: both.reduce((s, r) => s + (r.appFeeUsd ?? 0), 0),
      offPoolUsd: both.reduce((s, r) => s + (r.reconciliation.status === "matched" ? r.reconciliation.offPoolUsd : 0), 0),
    },
    byApp: [...appMap.values()]
      .map(({ exec, ...a }) => ({ ...a, appFeeBps: a.volumeUsd > 0 ? (a.appFeeUsd / a.volumeUsd) * 1e4 : null, medianExecBps: median(exec) }))
      .sort((a, b) => b.volumeUsd - a.volumeUsd),
    byToken: [...tokenMap.values()]
      .map((t) => ({ ...t, bps: t.volumeUsd > 0 ? (t.costUsd / t.volumeUsd) * 1e4 : null }))
      .sort((a, b) => b.costUsd - a.costUsd),
    bySize: SIZE_BUCKETS.map((b) => {
      const inB = priced.filter((r) => r.sold.valueUsd! >= b.min && r.sold.valueUsd! < b.max);
      return { ...b, max: Number.isFinite(b.max) ? b.max : -1, swaps: inB.length, medianBps: median(inB.map((r) => r.totalCostBps!)) };
    }),
    worst: [...priced].sort((a, b) => b.totalCostUsd! - a.totalCostUsd!).slice(0, 5).map((r) => r.signature),
  };
}
