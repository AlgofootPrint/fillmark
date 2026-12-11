import { blockOrder, getTransaction, mapLimit, recentSignatures } from "./solana/rpc";
import { parseSwap } from "./solana/parse";
import { tokensMulti, tokenTradesAround, walletTrades, CoingeckoError } from "./coingecko/client";
import { DefaultPoolBook, PriceBook } from "./tca/prices";
import { applyBlockMark, assess, blockBeforeMark, IndexedTrade, Sandwich, sandwichOrder, SOL_MINT, STABLES, summarize, Summary, SwapAssessment, TokenMeta } from "./tca/compute";
import { attributeApp } from "./apps";
import type { ParsedSwap, SkippedTx } from "./types";
import { mode, ReplayMiss } from "./http";

export interface AuditOptions {
  wallet: string;
  maxTx?: number;
  windowDays?: number;
  /** Unix seconds; defaults to now. Fixed in replay so the result is reproducible. */
  asOf?: number;
  /** "volume" (default): highest-24h-volume pools. "default": Coingecko's own most-liquid-pool pick (baseline). */
  priceSource?: "volume" | "default";
  /** Max swaps priced against the block before them (one Coingecko call each). */
  maxDecompose?: number;
}

export interface SizeGuard {
  mint: string;
  symbol: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  topPool: string | null;
  topPoolDex: string | null;
  /** Constant-product estimate of the order size that moves price ~1% in the deepest pool. */
  size1pctUsd: number | null;
  yourMedianSizeUsd: number | null;
  yourMedianBps: number | null;
}

export interface Report {
  wallet: string;
  asOf: number;
  window: { from: number; to: number };
  mode: "live" | "replay";
  scanned: number;
  skipped: Record<string, number>;
  summary: Summary;
  rows: SwapAssessment[];
  tokens: Record<string, TokenMeta>;
  sizeGuard: SizeGuard[];
  notes: string[];
  calls: Record<string, number>;
}

export type AuditEvent =
  | { type: "stage"; stage: string; detail?: string }
  | { type: "progress"; stage: string; done: number; total: number }
  | { type: "result"; report: Report }
  | { type: "error"; message: string; code?: string };

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isWallet = (s: string) => BASE58.test(s);

export async function* runAudit(opts: AuditOptions): AsyncGenerator<AuditEvent> {
  const wallet = opts.wallet.trim();
  if (!isWallet(wallet)) {
    yield { type: "error", code: "bad-address", message: "That is not a valid Solana address." };
    return;
  }
  const maxTx = Math.min(Math.max(opts.maxTx ?? 120, 10), 300);
  const windowDays = Math.min(Math.max(opts.windowDays ?? 30, 1), 30);
  const asOf = opts.asOf ?? Math.floor(Date.now() / 1000);
  const since = asOf - windowDays * 86400;
  const notes: string[] = [];
  const calls: Record<string, number> = {};
  const count = (k: string, n = 1) => (calls[k] = (calls[k] ?? 0) + n);

  try {
    // 1. Onchain history
    yield { type: "stage", stage: "signatures", detail: "Reading transaction history from Solana" };
    const sigsAll = await recentSignatures(wallet, maxTx, since);
    count("solana:getSignaturesForAddress");
    const sigs = sigsAll.filter((s) => !s.blockTime || s.blockTime <= asOf);
    if (!sigs.length) {
      yield { type: "error", code: "no-activity", message: `No transactions in the last ${windowDays} days for this wallet.` };
      return;
    }

    yield { type: "stage", stage: "transactions", detail: `Decoding ${sigs.length} transactions` };
    const swaps: ParsedSwap[] = [];
    const skipped: SkippedTx[] = [];
    let done = 0;
    const parsed = await mapLimit(sigs, 4, async (s) => {
      let r: ReturnType<typeof parseSwap>;
      try {
        r = parseSwap(await getTransaction(s.signature), wallet, s.signature);
      } catch (e) {
        // One unreadable transaction must not sink the report; it is listed, never counted.
        if (e instanceof ReplayMiss) throw e;
        r = { skipped: { signature: s.signature, blockTime: s.blockTime, reason: "unavailable" } } as ReturnType<typeof parseSwap>;
      }
      done++;
      return r;
    });
    count("solana:getTransaction", sigs.length);
    yield { type: "progress", stage: "transactions", done, total: sigs.length };
    for (const r of parsed) r.swap ? swaps.push(r.swap) : skipped.push(r.skipped!);
    const failed = skipped.filter((s) => s.reason === "failed" && (s.venues?.length ?? 0) > 0);

    const unavailable = skipped.filter((s) => s.reason === "unavailable").length;
    if (unavailable) notes.push(`${unavailable} transaction(s) could not be read from Solana RPC (rate limit) and are not included. Re-run to include them.`);
    if (!swaps.length && unavailable > sigs.length / 2) {
      yield { type: "error", code: "rpc-busy", message: "Solana's public RPC is rate-limiting us right now, so this wallet's history could not be read. Please try again in a minute." };
      return;
    }
    if (!swaps.length) {
      yield { type: "error", code: "no-swaps", message: `Found ${sigs.length} transactions but no token swaps in the last ${windowDays} days.` };
      return;
    }

    // 2. Coingecko token metadata (symbols, liquidity, top pools)
    yield { type: "stage", stage: "tokens", detail: "Fetching token data from Coingecko" };
    const mints = [...new Set([SOL_MINT, ...swaps.flatMap((s) => [s.sold.mint, s.bought.mint])])];
    const meta = new Map<string, TokenMeta>();
    for (let i = 0; i < mints.length; i += 50) {
      const res = await tokensMulti(mints.slice(i, i + 50));
      count("coingecko:/onchain/networks/solana/tokens/multi");
      const pools = new Map((res.included ?? []).filter((x) => x.type === "pool").map((p) => [p.id, p]));
      for (const t of res.data ?? []) {
        const a = t.attributes;
        const topId = t.relationships?.top_pools?.data?.[0]?.id;
        const top = topId ? pools.get(topId) : undefined;
        meta.set(a.address, {
          symbol: a.symbol,
          name: a.name,
          image: a.image_url && a.image_url !== "missing.png" ? a.image_url : null,
          coingeckoId: a.coingecko_coin_id,
          priceUsd: a.price_usd ? Number(a.price_usd) : null,
          reserveUsd: a.total_reserve_in_usd ? Number(a.total_reserve_in_usd) : null,
          topPool: top
            ? {
                address: top.attributes.address,
                name: top.attributes.name,
                reserveUsd: top.attributes.reserve_in_usd ? Number(top.attributes.reserve_in_usd) : null,
                dex: top.relationships?.dex?.data?.id ?? null,
              }
            : undefined,
        });
      }
    }

    // 3. Arrival prices from Coingecko minute candles
    yield { type: "stage", stage: "prices", detail: `Loading minute-by-minute prices for ${mints.length} tokens` };
    const book = opts.priceSource === "default" ? new DefaultPoolBook() : new PriceBook();
    const timesByMint = new Map<string, number[]>();
    for (const s of swaps) {
      for (const m of [s.sold.mint, s.bought.mint, SOL_MINT]) {
        timesByMint.set(m, [...(timesByMint.get(m) ?? []), s.blockTime]);
      }
    }
    let pdone = 0;
    for (const [m, times] of timesByMint) {
      await book.load(m, times);
      yield { type: "progress", stage: "prices", done: ++pdone, total: timesByMint.size };
    }

    count("coingecko:/onchain/networks/solana/tokens/{mint}/pools + /pools/{pool}/ohlcv/minute", book.calls);

    // 4. Coingecko's independent index of this wallet's trades
    yield { type: "stage", stage: "reconcile", detail: "Cross-checking every fill against Coingecko's trade index" };
    let indexed: IndexedTrade[] | null = null;
    try {
      const oldest = Math.min(...swaps.map((s) => s.blockTime)) - 120;
      const wt = await walletTrades(wallet, Math.max(oldest, asOf - 30 * 86400), Math.min(asOf, Math.floor(Date.now() / 1000)));
      count("coingecko:/onchain/networks/solana/wallets/{wallet}/trades");
      indexed = wt.map((t) => t.attributes);
    } catch (e) {
      notes.push(`Reconciliation unavailable: ${(e as Error).message}`);
    }

    // 5. Assess each swap
    const rows: SwapAssessment[] = swaps.map((s) =>
      assess(
        { ...s, app: attributeApp(s) },
        meta,
        book.arrival(s.sold.mint, s.blockTime),
        book.arrival(s.bought.mint, s.blockTime),
        book.arrival(SOL_MINT, s.blockTime),
        indexed,
      ),
    );
    const slotOf = new Map(swaps.map((s) => [s.signature, s.slot]));

    // 6. Block-before mark + sandwich scan from Coingecko's token trades around each swap (every priced swap, largest first)
    const candidates = rows
      .filter((r) => r.priced && r.side !== "swap")
      .sort((a, b) => b.sold.valueUsd! - a.sold.valueUsd!)
      .slice(0, opts.maxDecompose ?? Infinity);
    for (const r of rows) applyBlockMark(r, null);
    let cleared = 0;
    if (candidates.length) {
      yield { type: "stage", stage: "mev", detail: `Pricing ${candidates.length} swaps against the block before them` };
      let sdone = 0;
      const BATCH = 4;
      for (let i = 0; i < candidates.length; i += BATCH) {
        await mapLimit(candidates.slice(i, i + BATCH), BATCH, async (r) => {
          const token = r.side === "sell" ? r.sold.mint : r.bought.mint;
          try {
            const around = (await tokenTradesAround(token, r.blockTime)).map((t) => t.attributes);
            count("coingecko:/onchain/networks/solana/tokens/{mint}/trades/range");
            applyBlockMark(r, blockBeforeMark(token, r.signature, slotOf.get(r.signature) ?? 0, r.blockTime, around));
            const rec = r.reconciliation;
            const s: Sandwich | null = rec.status === "matched" ? findSandwich(r.signature, wallet, rec.pools.map((p) => p.address), around) : null;
            if (s) {
              // Check the shape against Solana's own transaction order in that block.
              try {
                const order = await blockOrder(slotOf.get(r.signature) ?? s.block);
                count("solana:getBlock");
                const o = sandwichOrder(s, r.signature, order);
                if (o === "bracketed") s.order = "confirmed";
                if (o === "not-bracketed") {
                  cleared++;
                  r.sandwich = null;
                  return;
                }
              } catch {
                /* order unreadable: keep as an unverified pattern */
              }
            }
            r.sandwich = s;
          } catch {
            r.sandwich = null;
          }
        });
        sdone = Math.min(candidates.length, i + BATCH);
        yield { type: "progress", stage: "mev", done: sdone, total: candidates.length };
      }
      if (cleared) notes.push(`${cleared} same-block pattern(s) dropped: Solana's block order shows the other trader did not trade either side of you.`);
    }

    // 7. Summary and forward-looking size guard
    const solUsd = meta.get(SOL_MINT)?.priceUsd ?? null;
    const summary = summarize(rows, failed.map((f) => ({ feeLamports: f.feeLamports ?? 0 })), solUsd);
    const sizeGuard: SizeGuard[] = summary.byToken
      .filter((t) => t.mint !== SOL_MINT && !STABLES.has(t.mint))
      .slice(0, 8)
      .map((t) => {
        const m = meta.get(t.mint);
        const mine = rows.filter((r) => r.priced && (r.sold.mint === t.mint || r.bought.mint === t.mint));
        const sizes = mine.map((r) => r.sold.valueUsd!).sort((a, b) => a - b);
        const bps = mine.map((r) => r.totalCostBps!).sort((a, b) => a - b);
        const reserve = m?.topPool?.reserveUsd ?? null;
        return {
          mint: t.mint,
          symbol: t.symbol,
          reserveUsd: m?.reserveUsd ?? null,
          volume24hUsd: null,
          topPool: m?.topPool?.address ?? null,
          topPoolDex: m?.topPool?.dex ?? null,
          size1pctUsd: reserve ? reserve * 0.005 : null,
          yourMedianSizeUsd: sizes.length ? sizes[sizes.length >> 1] : null,
          yourMedianBps: bps.length ? bps[bps.length >> 1] : null,
        };
      });

    const skippedCounts: Record<string, number> = {};
    for (const s of skipped) skippedCounts[s.reason] = (skippedCounts[s.reason] ?? 0) + 1;
    if (summary.unpriced) notes.push(`${summary.unpriced} swap(s) could not be priced and are excluded from totals — never counted as zero.`);
    if (sigs.length >= maxTx) notes.push(`Scanned the most recent ${maxTx} transactions; older activity in the window was not included.`);

    yield {
      type: "result",
      report: {
        wallet,
        asOf,
        window: { from: since, to: asOf },
        mode: mode() === "replay" ? "replay" : "live",
        scanned: sigs.length,
        skipped: skippedCounts,
        summary,
        rows: rows.sort((a, b) => b.blockTime - a.blockTime),
        tokens: Object.fromEntries(meta),
        sizeGuard,
        notes,
        calls,
      },
    };
  } catch (e) {
    if (e instanceof ReplayMiss) {
      yield { type: "error", code: "replay-miss", message: "Offline replay only contains the recorded demo wallet. Add a Coingecko API key to audit any wallet live." };
    } else if (e instanceof CoingeckoError && (e.status === 401 || e.status === 403)) {
      yield { type: "error", code: "cg-auth", message: "Coingecko rejected the API key (Analyst plan or above is required for minute candles and trade indexes)." };
    } else {
      yield { type: "error", code: "upstream", message: (e as Error).message };
    }
  }
}

/**
 * Sandwich pattern: in the same block and pool as our trade, a single other address both buys and sells.
 * This is a pattern match on Coingecko-indexed trades, not proof of intent.
 */
export function findSandwich(
  signature: string,
  wallet: string,
  pools: string[],
  trades: { tx_hash: string; tx_from_address: string; pool_address: string; block_number: number; kind: string }[],
): Sandwich | null {
  const mine = trades.find((t) => t.tx_hash === signature);
  if (!mine) return null;
  const peers = trades.filter(
    (t) => t.block_number === mine.block_number && pools.includes(t.pool_address) && t.tx_from_address !== wallet && t.tx_hash !== signature,
  );
  const byAddr = new Map<string, Set<string>>();
  for (const t of peers) byAddr.set(t.tx_from_address, (byAddr.get(t.tx_from_address) ?? new Set()).add(t.kind));
  for (const [addr, kinds] of byAddr) {
    if (kinds.has("buy") && kinds.has("sell")) {
      const theirs = peers.filter((p) => p.tx_from_address === addr);
      const front = theirs.find((p) => p.kind === mine.kind);
      const back = theirs.find((p) => p.kind !== mine.kind);
      return { attacker: addr, block: mine.block_number, pool: (front ?? theirs[0]).pool_address, frontTx: front?.tx_hash, backTx: back?.tx_hash, order: "unverified" };
    }
  }
  return null;
}
