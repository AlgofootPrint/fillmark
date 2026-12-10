import { fetchJson, mode } from "../http";

/**
 * Thin, typed client for the Coingecko API endpoints Fillmark depends on.
 * The key is read server-side only and sent as a header — never in URLs, logs or fixtures.
 */
const PRO = "https://pro-api.coingecko.com/api/v3";
const DEMO = "https://api.coingecko.com/api/v3";

export class CoingeckoError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function auth(): { base: string; headers: Record<string, string> } {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const plan = process.env.COINGECKO_PLAN?.trim().toLowerCase();
  if (!key) return { base: PRO, headers: {} };
  if (plan === "demo") return { base: DEMO, headers: { "x-cg-demo-api-key": key } };
  return { base: PRO, headers: { "x-cg-pro-api-key": key } };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Simple client-side pacing so a big audit stays under plan rate limits. */
let lastCall = 0;
const MIN_GAP_MS = 130; // ~460 req/min ceiling, below the Analyst 500/min limit

export async function cg<T>(pathAndQuery: string): Promise<T> {
  const { base, headers } = auth();
  for (let attempt = 0; attempt < 5; attempt++) {
    if (mode() !== "replay") {
      const wait = lastCall + MIN_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastCall = Date.now();
    }
    const { status, body } = await fetchJson<T & { status?: { error_message?: string }; error?: string }>(
      "coingecko",
      `${base}${pathAndQuery}`,
      { headers: { accept: "application/json", ...headers }, fixtureKey: `cg ${pathAndQuery}` },
    );
    if (status === 200) return body as T;
    const injected = (body as { error?: string })?.error === "Injected fault (failure drill)";
    if (!injected && (status === 429 || status >= 500)) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    const msg = (body as { status?: { error_message?: string } })?.status?.error_message ?? (body as { error?: string })?.error ?? "";
    throw new CoingeckoError(`Coingecko ${status} on ${pathAndQuery.split("?")[0]}${msg ? `: ${msg}` : ""}`, status);
  }
  throw new CoingeckoError(`Coingecko rate-limited on ${pathAndQuery.split("?")[0]}`, 429);
}

/* ---------- Endpoint wrappers ---------- */

export type Candle = [number, number, number, number, number, number]; // ts, o, h, l, c, v

export interface OhlcvResponse {
  data: { attributes: { ohlcv_list: Candle[] } };
  meta?: { base?: { address: string; symbol: string; name: string }; quote?: { address: string; symbol: string } };
}

/** Token OHLCV (most liquid pool of the token), USD. Analyst plan or above. */
export function tokenOhlcvMinute(mint: string, beforeTs: number, limit = 1000) {
  return cg<OhlcvResponse>(
    `/onchain/networks/solana/tokens/${mint}/ohlcv/minute?aggregate=1&before_timestamp=${beforeTs}&limit=${limit}&currency=usd`,
  );
}

/** Pool OHLCV priced for `mint` in USD (works for either side of the pool). */
export function poolOhlcvMinute(pool: string, mint: string, beforeTs: number, limit = 1000) {
  return cg<OhlcvResponse>(
    `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&before_timestamp=${beforeTs}&limit=${limit}&currency=usd&token=${mint}`,
  );
}

export interface PoolsResponse {
  data: { id: string; attributes: PoolAttrs & { volume_usd?: { h24?: string } }; relationships?: { dex?: { data?: { id: string } } } }[];
}

/** A token's pools ranked by 24h volume — a better benchmark than raw reserve, which can be inflated. */
export function tokenPoolsByVolume(mint: string) {
  return cg<PoolsResponse>(`/onchain/networks/solana/tokens/${mint}/pools?sort=h24_volume_usd_desc&page=1`);
}

export interface PoolAttrs {
  address: string;
  name: string;
  reserve_in_usd: string | null;
  base_token_price_usd: string | null;
  quote_token_price_usd: string | null;
  volume_usd?: { h24?: string };
}
export interface TokenAttrs {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image_url: string | null;
  coingecko_coin_id: string | null;
  price_usd: string | null;
  total_reserve_in_usd: string | null;
  volume_usd?: { h24?: string };
}
export interface TokensMultiResponse {
  data: {
    id: string;
    attributes: TokenAttrs;
    relationships?: { top_pools?: { data: { id: string }[] } };
  }[];
  included?: {
    id: string;
    type: string;
    attributes: PoolAttrs;
    relationships?: { dex?: { data?: { id: string } }; base_token?: { data?: { id: string } }; quote_token?: { data?: { id: string } } };
  }[];
}

/** Token metadata + top pools for up to 50 mints in one call. */
export function tokensMulti(mints: string[]) {
  return cg<TokensMultiResponse>(`/onchain/networks/solana/tokens/multi/${mints.join(",")}?include=top_pools`);
}

export interface TradeAttrs {
  block_number: number;
  tx_hash: string;
  tx_from_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd: string;
  price_to_in_usd: string;
  block_timestamp: string;
  kind: "buy" | "sell";
  volume_in_usd: string;
  from_token_address: string;
  to_token_address: string;
}
export interface TradesResponse {
  data: { id: string; attributes: TradeAttrs }[];
  meta?: { next_cursor?: string | null };
}

export interface RangedTradeAttrs extends TradeAttrs {
  pool_address: string;
  pool_dex: string;
}
export interface RangedTradesResponse {
  data: { id: string; attributes: RangedTradeAttrs }[];
  meta?: { next_cursor?: string | null };
}

const isoMinute = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 16);

/** Coingecko's independent index of every DEX trade by this wallet (max 30-day window). Analyst plan or above. */
export async function walletTrades(wallet: string, fromUnix: number, toUnix: number, maxPages = 10) {
  const out: RangedTradesResponse["data"] = [];
  let cursor: string | undefined;
  for (let p = 0; p < maxPages; p++) {
    const q = `from=${isoMinute(fromUnix)}&to=${isoMinute(toUnix)}&per_page=300${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await cg<RangedTradesResponse>(`/onchain/networks/solana/wallets/${wallet}/trades?${q}`);
    out.push(...(res.data ?? []));
    cursor = res.meta?.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return out;
}

/**
 * Every trade of a token across all pools from two minutes before to one minute after a swap.
 * Used for the block-before mark (last trade in an earlier block) and to look for sandwich patterns.
 */
export async function tokenTradesAround(mint: string, unix: number, maxPages = 3) {
  const from = isoMinute(unix - 120);
  const to = isoMinute(Math.min(unix + 60, Math.floor(Date.now() / 1000)));
  const out: RangedTradesResponse["data"] = [];
  let cursor: string | undefined;
  for (let p = 0; p < maxPages; p++) {
    const res = await cg<RangedTradesResponse>(
      `/onchain/networks/solana/tokens/${mint}/trades/range?from=${from}&to=${to}&per_page=300${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    out.push(...(res.data ?? []));
    cursor = res.meta?.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return out;
}
