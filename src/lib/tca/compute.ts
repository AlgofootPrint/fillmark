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
  | { status: "unavailable"; note: string }
  /**
   * Coingecko could not close the route (a hop is missing, or the tx is not indexed), so the split comes from the
   * transaction itself: transfers to third parties are off-pool, the rest of the market cost is in-pool. Off-pool is a
   * lower bound — fees taken inside a program are not visible as transfers.
   */
  | { status: "onchain"; why: string; pools: { address: string; dex: string }[]; offPoolUsd: number; inPoolUsd: number };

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
  sandwich?: Sandwich | null;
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
  /**
   * The per-swap cost to show: execution + network + tip at the block-before price when there is one (tight, no
   * minute-candle noise), otherwise the minute-mark total. Totals still use the minute mark for every swap.
   */
  swapCostUsd?: number | null;
  swapCostBps?: number | null;
  costBasis?: "block" | "minute";
  /**
   * Off-pool value Coingecko's index confirms beyond the wallet's own fee transfers — taken inside a program (usually the venue's own fee; sometimes a router fee) or on
   * the output side, recipient not visible in the wallet's transfers. Null unless the swap is reconciled.
   */
  hiddenFeeUsd: number | null;
}

export interface Sandwich {
  attacker: string;
  block: number;
  pool: string;
  /** The attacker's trade in your direction (front-run candidate) and the opposite one (back-run candidate). */
  frontTx?: string;
  backTx?: string;
  /**
   * "confirmed": Solana's block order puts the attacker's front-run before your transaction and the back-run after it.
   * "unverified": the block order could not be read, so this is the same-block, same-pool pattern only.
   */
  order?: "confirmed" | "unverified";
}

export interface BlockMark {
  mint: string;
  /** Number of prior trades the median was taken over (1–3). */
  prints?: number;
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
  is_anomalous?: boolean;
}

/**
 * Pre-trade price of `mint`: median of the last (up to 3) non-anomalous Coingecko-indexed trades, any pool and trader,
 * in blocks strictly before our swap's block and no more than 2 minutes earlier. A single print carries its own impact;
 * the median of a few is steadier.
 */
export function blockBeforeMark(mint: string, signature: string, slot: number, blockTime: number, trades: TokenTrade[]): BlockMark | null {
  const own = trades.find((t) => t.tx_hash === signature);
  const myBlock = own?.block_number ?? slot;
  const priceOf = (t: TokenTrade) => Number(t.from_token_address === mint ? t.price_from_in_usd : t.to_token_address === mint ? t.price_to_in_usd : NaN);
  const prior = trades
    .filter((t) => t.tx_hash !== signature && t.block_number < myBlock && !t.is_anomalous && priceOf(t) > 0)
    .filter((t) => blockTime - Math.floor(Date.parse(t.block_timestamp) / 1000) <= 120)
    .sort((a, b) => b.block_number - a.block_number)
    .slice(0, 3);
  if (!prior.length) return null;
  const prices = prior.map(priceOf).sort((a, b) => a - b);
  const priceUsd = prices[prices.length >> 1];
  const latest = prior[0];
  const ageSec = Math.max(0, blockTime - Math.floor(Date.parse(latest.block_timestamp) / 1000));
  return { mint, priceUsd, block: latest.block_number, ageSec, tx: latest.tx_hash, pool: latest.pool_address, prints: prior.length };
}

/** Split market cost into drift (before your block) and execution (at the block-before price). */
export function applyBlockMark(a: SwapAssessment, mark: BlockMark | null): void {
  a.blockMark = mark;
  a.swapCostUsd = a.totalCostUsd;
  a.swapCostBps = a.totalCostBps;
  a.costBasis = "minute";
  if (!mark || !a.priced || a.side === "swap" || a.marketCostUsd === null) {
    a.executionUsd = null;
    a.driftUsd = null;
    return;
  }
  const soldP = a.sold.mint === mark.mint ? mark.priceUsd : a.sold.arrival!.priceUsd;
  const boughtP = a.bought.mint === mark.mint ? mark.priceUsd : a.bought.arrival!.priceUsd;
  a.executionUsd = a.sold.amount * soldP - a.bought.amount * boughtP;
  a.driftUsd = a.marketCostUsd - a.executionUsd;
  if (a.networkFeeUsd !== null) {
    a.swapCostUsd = a.executionUsd + a.networkFeeUsd + (a.tipUsd ?? 0);
    a.swapCostBps = (a.swapCostUsd / a.sold.valueUsd!) * 1e4;
    a.costBasis = "block";
  }
}

/**
 * Is the flagged pattern a real sandwich shape? `order` is the block's transaction signatures in execution order.
 * Bracketed = the attacker's same-direction trade lands before yours and the opposite trade after it.
 */
export function sandwichOrder(s: Sandwich, signature: string, order: string[]): "bracketed" | "not-bracketed" | "unknown" {
  const me = order.indexOf(signature);
  const f = s.frontTx ? order.indexOf(s.frontTx) : -1;
  const b = s.backTx ? order.indexOf(s.backTx) : -1;
  if (me < 0 || f < 0 || b < 0) return "unknown";
  return f < me && me < b ? "bracketed" : "not-bracketed";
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
  const app: AppAttribution =
    swap.app ?? { id: "none", name: "No app fee", labelled: false, source: null, feeLamports: 0, recipients: [], program: null, tokenFees: [], matchedBy: null, ownCutLamports: 0 };
  // Token-side fees are valued at the arrival mark of the leg they came from; a fee in a token we can't price leaves the fee unpriced.
  const tokenFeeUsd = app.tokenFees.reduce<number | null>((sum, f) => {
    if (sum === null) return null;
    const p = f.mint === swap.sold.mint ? okS?.priceUsd : f.mint === swap.bought.mint ? okB?.priceUsd : undefined;
    return p === undefined ? null : sum + f.amount * p;
  }, 0);
  const appFeeUsd = okSol && tokenFeeUsd !== null ? (app.feeLamports / 1e9) * okSol.priceUsd + tokenFeeUsd : null;
  let recon = reconcile(swap, indexed, okS?.priceUsd ?? null, okB?.priceUsd ?? null);
  // Route Coingecko can't close: split from the transaction's own transfers instead of leaving it unsplit.
  // An amount mismatch stays "partial" on purpose: that is a disagreement between sources, not a gap.
  if (priced && appFeeUsd !== null && (recon.status === "not-indexed" || (recon.status === "partial" && /missing from Coingecko|do not cover both legs/.test(recon.note)))) {
    recon = {
      status: "onchain",
      why: recon.status === "partial" ? recon.note : "Coingecko has no indexed trade for this transaction",
      pools: recon.status === "partial" ? recon.pools : [],
      offPoolUsd: appFeeUsd,
      inPoolUsd: marketCostUsd! - appFeeUsd,
    };
  }
  const hiddenFeeUsd =
    recon.status === "matched" && appFeeUsd !== null ? Math.max(0, recon.offPoolUsd - appFeeUsd > Math.max(0.01, 0.05 * Math.max(appFeeUsd, 0)) ? recon.offPoolUsd - appFeeUsd : 0) : null;
  return {
    app,
    appFeeUsd,
    hiddenFeeUsd,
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
    reconciliation: recon,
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
  /** Swaps Coingecko could not close, split from onchain transfers instead (off-pool is a lower bound). */
  onchainSplit: { n: number; offPoolUsd: number; inPoolUsd: number };
  /** Sandwich flags whose front-run and back-run Solana's block order confirms land either side of your transaction. */
  sandwichConfirmed: number;
  /** Off-pool value beyond the wallet's own fee transfers (router / output-side fees), reconciled swaps only. */
  hiddenFeeUsd: number;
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
    sandwichConfirmed: rows.filter((r) => r.sandwich?.order === "confirmed").length,
    onchainSplit: (() => {
      const o = priced.filter((r) => r.reconciliation.status === "onchain");
      const v = (k: "offPoolUsd" | "inPoolUsd") => o.reduce((s, r) => s + (r.reconciliation.status === "onchain" ? r.reconciliation[k] : 0), 0);
      return { n: o.length, offPoolUsd: v("offPoolUsd"), inPoolUsd: v("inPoolUsd") };
    })(),
    decomposed: dec.length,
    driftUsd,
    executionUsd,
    appFeeUsd: decFee,
    inPoolUsd2: executionUsd - decFee,
    hiddenFeeUsd: priced.reduce((s, r) => s + (r.hiddenFeeUsd ?? 0), 0),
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
