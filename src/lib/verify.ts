import { getTransaction } from "./solana/rpc";
import { parseSwap } from "./solana/parse";
import { tokensMulti, tokenTradesAround, walletTrades } from "./coingecko/client";
import { attributeApp } from "./apps";
import { PriceBook } from "./tca/prices";
import { applyBlockMark, assess, blockBeforeMark, SOL_MINT, type IndexedTrade, type TokenMeta } from "./tca/compute";
import { isWallet } from "./audit";
import { mode } from "./http";

/**
 * Recompute one swap from scratch, live, and return every input next to the result.
 * Anyone can compare this JSON with the report row, Solscan and Coingecko.
 */
export async function verifySwap(signature: string, wallet: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return { status: 400, body: { error: "Invalid transaction signature" } };
  if (!isWallet(wallet)) return { status: 400, body: { error: "Invalid wallet address" } };

  const tx = await getTransaction(signature);
  const parsed = parseSwap(tx, wallet, signature);
  if (!parsed.swap) return { status: 422, body: { error: `Not a swap for this wallet: ${parsed.skipped?.reason}`, signature, wallet } };
  const s = parsed.swap;

  const mints = [...new Set([s.sold.mint, s.bought.mint, SOL_MINT])];
  const metaRes = await tokensMulti(mints);
  const meta = new Map<string, TokenMeta>();
  for (const t of metaRes.data ?? []) {
    meta.set(t.attributes.address, {
      symbol: t.attributes.symbol,
      name: t.attributes.name,
      image: null,
      coingeckoId: t.attributes.coingecko_coin_id,
      priceUsd: t.attributes.price_usd ? Number(t.attributes.price_usd) : null,
      reserveUsd: null,
    });
  }
  const book = new PriceBook();
  for (const m of mints) await book.load(m, [s.blockTime]);
  let indexed: IndexedTrade[] | null = null;
  let indexError: string | null = null;
  try {
    const now = Math.floor(Date.now() / 1000);
    indexed = (await walletTrades(wallet, s.blockTime - 120, Math.min(now, s.blockTime + 120), 3)).map((t) => t.attributes);
  } catch (e) {
    indexError = (e as Error).message;
  }
  // Exactly the report's pipeline for one swap: app attribution, arrival marks, reconciliation, block-before mark.
  const a = assess(
    { ...s, app: attributeApp(s) },
    meta,
    book.arrival(s.sold.mint, s.blockTime),
    book.arrival(s.bought.mint, s.blockTime),
    book.arrival(SOL_MINT, s.blockTime),
    indexed,
  );
  applyBlockMark(a, null);
  let blockTrades: unknown[] = [];
  if (a.priced && a.side !== "swap") {
    const token = a.side === "sell" ? a.sold.mint : a.bought.mint;
    try {
      const around = (await tokenTradesAround(token, s.blockTime)).map((t) => t.attributes);
      applyBlockMark(a, blockBeforeMark(token, s.signature, s.slot, s.blockTime, around));
      blockTrades = around.filter((t) => t.block_number < (a.blockMark?.block ?? 0) + 1).slice(0, 5);
    } catch {
      /* left unsplit, reported as such */
    }
  }
  const { accountKeys: _k, ...swap } = s;
  void _k;
  return {
    status: 200,
    body: {
      computedAt: new Date().toISOString(),
      mode: mode(),
      method: {
        cost: "(sold × mark_sold) − (bought × mark_bought), marks = Coingecko close of the minute before execution",
        mark: "pool OHLCV (minute) from the token's highest-24h-volume pool with a candle ≤30 min old",
        reconciliation: "Coingecko wallet trade index matched by tx hash; route must close and off-pool share must sit in a fee band",
      },
      onchain: { ...swap, solscan: `https://solscan.io/tx/${signature}` },
      marks: {
        sold: a.sold.arrival ?? { error: book.arrival(s.sold.mint, s.blockTime) },
        bought: a.bought.arrival ?? { error: book.arrival(s.bought.mint, s.blockTime) },
      },
      coingeckoIndex: indexError ? { error: indexError } : (indexed ?? []).filter((t) => t.tx_hash === signature),
      blockMarkInputs: blockTrades,
      result: a,
    },
  };
}
