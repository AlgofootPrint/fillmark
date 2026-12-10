import { Candle, poolOhlcvMinute, tokenPoolsByVolume } from "../coingecko/client";

/** A price observation used as the arrival (pre-trade) benchmark, with provenance. */
export interface ArrivalPrice {
  priceUsd: number;
  /** Start of the minute candle whose close we used. */
  candleTs: number;
  /** Seconds between the end of that candle and the trade. */
  staleSec: number;
  /** Pool whose candles were used, and the exact Coingecko endpoint. */
  pool: string;
  poolName: string;
  source: string;
}

/** Max distance between the benchmark candle and the trade before we refuse to price it. */
export const MAX_STALE_SEC = 30 * 60;
/** How many of a token's highest-volume pools we are willing to fall back through. */
const MAX_POOLS = 3;

interface PoolSeries {
  pool: string;
  name: string;
  candles: Candle[]; // ascending
}

/**
 * Benchmark prices from Coingecko minute candles.
 *
 * Pool choice matters: Coingecko's "most liquid pool" for a token is ranked by reported reserve, which can be
 * inflated (we observed a ~$1.9B MONERO/SOL pool chosen for SOL with candles up to ~2h apart). We instead rank
 * the token's pools by 24h volume, and fall back to the next pool only when the first has no fresh candle.
 */
export class PriceBook {
  private series = new Map<string, PoolSeries[]>(); // mint -> pools in preference order
  private failures = new Map<string, string>();
  calls = 0;

  async load(mint: string, times: number[]): Promise<void> {
    let pools: { address: string; name: string }[] = [];
    try {
      const res = await tokenPoolsByVolume(mint);
      this.calls++;
      pools = (res.data ?? []).slice(0, MAX_POOLS).map((p) => ({ address: p.attributes.address, name: p.attributes.name }));
    } catch (e) {
      this.failures.set(mint, (e as Error).message);
      return;
    }
    if (!pools.length) {
      this.failures.set(mint, "Coingecko tracks no pools for this token");
      return;
    }
    const list: PoolSeries[] = [];
    this.series.set(mint, list);
    let pending = [...new Set(times)];
    for (const p of pools) {
      if (!pending.length) break;
      const s: PoolSeries = { pool: p.address, name: p.name, candles: await this.fetchCovering(p.address, mint, pending) };
      list.push(s);
      pending = pending.filter((t) => !fresh(s.candles, t));
    }
  }

  private async fetchCovering(pool: string, mint: string, times: number[]): Promise<Candle[]> {
    const sorted = [...times].sort((a, b) => b - a);
    const got: Candle[] = [];
    let i = 0;
    let guard = 0;
    while (i < sorted.length && guard++ < 10) {
      const before = Math.floor(sorted[i] / 60) * 60 - 1; // the candle containing this second = the minute before the trade
      try {
        const res = await poolOhlcvMinute(pool, mint, before, 1000);
        this.calls++;
        const list = res.data?.attributes?.ohlcv_list ?? [];
        if (!list.length) break;
        got.push(...list);
        const oldest = Math.min(...list.map((c) => c[0]));
        while (i < sorted.length && Math.floor(sorted[i] / 60) * 60 > oldest) i++;
        if (list.length < 1000) break;
      } catch {
        break;
      }
    }
    const dedup = new Map(got.map((c) => [c[0], c]));
    return [...dedup.values()].sort((a, b) => a[0] - b[0]);
  }

  failure(mint: string): string | undefined {
    return this.failures.get(mint);
  }

  /** Close of the last completed minute strictly before the trade's minute, from the most-traded pool that has one. */
  arrival(mint: string, t: number): ArrivalPrice | { error: string } {
    const list = this.series.get(mint);
    if (!list?.length) return { error: this.failures.get(mint) ?? "No Coingecko price history for this token" };
    let nearestStale: number | null = null;
    for (const s of list) {
      const c = candleBefore(s.candles, t);
      if (!c) continue;
      const staleSec = t - (c[0] + 60);
      if (staleSec <= MAX_STALE_SEC) {
        return {
          priceUsd: c[4],
          candleTs: c[0],
          staleSec: Math.max(0, staleSec),
          pool: s.pool,
          poolName: s.name,
          source: `/onchain/networks/solana/pools/${s.pool}/ohlcv/minute?token=${mint}`,
        };
      }
      nearestStale = nearestStale === null ? staleSec : Math.min(nearestStale, staleSec);
    }
    if (nearestStale !== null) return { error: `Last Coingecko-indexed trade was ${Math.round(nearestStale / 60)} min before this swap` };
    return { error: "No Coingecko candle before this trade" };
  }
}

function candleBefore(list: Candle[], t: number): Candle | null {
  const tradeMinute = Math.floor(t / 60) * 60;
  let lo = 0;
  let hi = list.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][0] < tradeMinute) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found < 0 ? null : list[found];
}

function fresh(list: Candle[], t: number): boolean {
  const c = candleBefore(list, t);
  return Boolean(c && t - (c[0] + 60) <= MAX_STALE_SEC);
}

/**
 * Baseline for the study: the obvious approach — Coingecko token OHLCV, which picks the token's
 * "most liquid pool" itself. Same arrival rule and staleness limit as PriceBook, so only pool choice differs.
 */
export class DefaultPoolBook {
  private candles = new Map<string, { list: Candle[]; quote: string | null }>();
  calls = 0;

  async load(mint: string, times: number[]): Promise<void> {
    const { tokenOhlcvMinute } = await import("../coingecko/client");
    const sorted = [...new Set(times)].sort((a, b) => b - a);
    const got: Candle[] = [];
    let quote: string | null = null;
    let i = 0;
    let guard = 0;
    while (i < sorted.length && guard++ < 10) {
      try {
        const res = await tokenOhlcvMinute(mint, Math.floor(sorted[i] / 60) * 60 - 1, 1000);
        this.calls++;
        quote = res.meta?.quote?.symbol ?? quote;
        const list = res.data?.attributes?.ohlcv_list ?? [];
        if (!list.length) break;
        got.push(...list);
        const oldest = Math.min(...list.map((c) => c[0]));
        while (i < sorted.length && Math.floor(sorted[i] / 60) * 60 > oldest) i++;
        if (list.length < 1000) break;
      } catch {
        break;
      }
    }
    const dedup = new Map(got.map((c) => [c[0], c]));
    this.candles.set(mint, { list: [...dedup.values()].sort((a, b) => a[0] - b[0]), quote });
  }

  arrival(mint: string, t: number): ArrivalPrice | { error: string } {
    const s = this.candles.get(mint);
    const c = s ? candleBefore(s.list, t) : null;
    if (!c) return { error: "No candle from Coingecko's default pool" };
    const staleSec = t - (c[0] + 60);
    if (staleSec > MAX_STALE_SEC) return { error: `Default pool's last trade was ${Math.round(staleSec / 60)} min before this swap` };
    return {
      priceUsd: c[4],
      candleTs: c[0],
      staleSec: Math.max(0, staleSec),
      pool: "default",
      poolName: `Coingecko default pool${s?.quote ? ` (vs ${s.quote})` : ""}`,
      source: `/onchain/networks/solana/tokens/${mint}/ohlcv/minute`,
    };
  }
}
