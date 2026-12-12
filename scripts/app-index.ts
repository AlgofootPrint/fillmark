/**
 * App cost index: what each Solana trading app really costs, measured from real recent swaps.
 *
 * Sampling: for each labelled app (src/lib/apps.ts, DefiLlama fee wallets) read the newest transactions that
 * touched its fee wallets; keep those where the signer's own swap paid that app. Baseline + unlabelled apps:
 * newest Jupiter transactions. Every swap is measured with the same method as the report:
 *   app fee  = SOL the wallet sent to the app's fee recipients (exact, from the transaction)
 *   in-pool  = execution vs the last Coingecko-indexed trade in an earlier block, minus the app fee
 *   network  = base + priority fee + Jito tips
 * Output: study/app-index.json (per-swap rows + per-app aggregates). Re-run: npm run app-index
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
if (existsSync(".env.local"))
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
process.env.SLIPMARK_MODE ??= "live";

const { getTransaction, mapLimit, recentSignatures } = await import("../src/lib/solana/rpc");
const { parseSwap } = await import("../src/lib/solana/parse");
const { APPS, attributeApp } = await import("../src/lib/apps");
const { tokensMulti, tokenTradesAround, walletTrades } = await import("../src/lib/coingecko/client");
const { PriceBook } = await import("../src/lib/tca/prices");
const { applyBlockMark, assess, blockBeforeMark, median, SOL_MINT } = await import("../src/lib/tca/compute");
type ParsedSwap = import("../src/lib/types").ParsedSwap;
type TokenMeta = import("../src/lib/tca/compute").TokenMeta;
type SwapAssessment = import("../src/lib/tca/compute").SwapAssessment;

const PER_APP = Number(process.env.PER_APP ?? 40);
/** Only real-size trades: micro trades are dominated by fixed minimum and priority fees and say little about cost. */
const MIN_SOL = Number(process.env.MIN_SOL ?? 0.5);
const MAX_PER_TRADER = Number(process.env.MAX_PER_TRADER ?? 3);
const WSOL = "So11111111111111111111111111111111111111112";
const bigEnough = (s: ParsedSwap) => (s.sold.mint === WSOL ? s.sold.amount : s.bought.mint === WSOL ? s.bought.amount : 0) >= MIN_SOL;
const JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const startedAt = new Date().toISOString();
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

/** Pull swaps for one cohort from a list of addresses whose recent signatures we scan. */
async function sample(sources: string[], want: (s: ParsedSwap) => boolean, limit: number, scanPerSource = 150) {
  const out: ParsedSwap[] = [];
  const seen = new Set<string>();
  // At most MAX_PER_TRADER swaps from any one wallet, so a single heavy trader (or bot) can't set an app's median.
  const perTrader = new Map<string, number>();
  for (const src of sources) {
    if (out.length >= limit) break;
    let sigs: { signature: string; err: unknown }[] = [];
    try {
      sigs = (await recentSignatures(src, scanPerSource, 0)).filter((s) => !s.err);
    } catch (e) {
      log("sigs failed", src.slice(0, 6), (e as Error).message);
      continue;
    }
    for (let i = 0; i < sigs.length && out.length < limit; i += 16) {
      const chunk = sigs.slice(i, i + 16).filter((x) => !seen.has(x.signature));
      const parsed = await mapLimit(chunk, 4, async (x) => {
        try {
          const tx = await getTransaction(x.signature);
          const payer = tx?.transaction.message.accountKeys[0]?.pubkey;
          if (!tx || !payer) return null;
          return parseSwap(tx, payer, x.signature).swap ?? null;
        } catch {
          return null;
        }
      });
      for (const p of parsed) {
        const trader = p?.accountKeys[0] ?? "";
        if (p && !seen.has(p.signature) && want(p) && out.length < limit && (perTrader.get(trader) ?? 0) < MAX_PER_TRADER) {
          seen.add(p.signature);
          perTrader.set(trader, (perTrader.get(trader) ?? 0) + 1);
          out.push(p);
        }
      }
    }
  }
  return out;
}

const cohorts: { id: string; name: string; source: string | null; note?: string; swaps: ParsedSwap[] }[] = [];
for (const app of APPS) {
  log("sampling", app.name);
  const swaps = await sample(app.feeWallets.slice(0, 6), (s) => bigEnough(s) && attributeApp(s).id === app.id, PER_APP, 700);
  cohorts.push({ id: app.id, name: app.name, source: app.source, note: app.note, swaps });
  log(app.name, swaps.length, "swaps");
}
log("sampling Jupiter (no-app baseline + unlabelled apps)");
const jup = await sample([JUP], bigEnough, PER_APP * 6, 3000);
// Baseline chosen by ROUTE, not outcome: no third-party transfer and no app program in the transaction.
const none = jup.filter((s) => { const a = attributeApp(s); return a.id === "none" && a.program === null; }).slice(0, PER_APP * 2);
cohorts.push({ id: "none", name: "Direct route (no app)", source: null, note: "no third-party transfer and no app program", swaps: none });
const unl = new Map<string, ParsedSwap[]>();
for (const s of jup) {
  const a = attributeApp(s);
  if (!a.id.startsWith("unlabelled:")) continue;
  unl.set(a.id, [...(unl.get(a.id) ?? []), s]);
}
for (const [id, swaps] of [...unl.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 6)) {
  if (swaps.length < 10) continue;
  cohorts.push({ id, name: attributeApp(swaps[0]).name, source: null, swaps });
}
log("cohorts", cohorts.map((c) => `${c.name}:${c.swaps.length}`).join(" "));

/* ---------- measure every swap with the report's method ---------- */
const all = cohorts.flatMap((c) => c.swaps);
const mints = [...new Set([SOL_MINT, ...all.flatMap((s) => [s.sold.mint, s.bought.mint])])];
const meta = new Map<string, TokenMeta>();
for (let i = 0; i < mints.length; i += 50) {
  try {
    const res = await tokensMulti(mints.slice(i, i + 50));
    for (const t of res.data ?? []) {
      const a = t.attributes;
      meta.set(a.address, { symbol: a.symbol, name: a.name, image: null, coingeckoId: a.coingecko_coin_id, priceUsd: a.price_usd ? Number(a.price_usd) : null, reserveUsd: null });
    }
  } catch (e) {
    log("tokensMulti failed", (e as Error).message);
  }
}
log("pricing", mints.length, "tokens");
const book = new PriceBook();
const times = new Map<string, number[]>();
for (const s of all) for (const m of [s.sold.mint, s.bought.mint, SOL_MINT]) times.set(m, [...(times.get(m) ?? []), s.blockTime]);
await mapLimit([...times.entries()], 3, async ([m, t]) => book.load(m, t));

log("block-before marks for", all.length, "swaps");
const assessed = new Map<string, SwapAssessment>();
await mapLimit(all, 3, async (s) => {
  // Coingecko's independent record of this swap: needed to see fees taken inside a router (no wallet transfer).
  let indexed: import("../src/lib/tca/compute").IndexedTrade[] | null = null;
  try {
    const now = Math.floor(Date.now() / 1000);
    indexed = (await walletTrades(s.accountKeys[0], s.blockTime - 120, Math.min(now, s.blockTime + 120), 1)).map((t) => t.attributes);
  } catch {
    indexed = null;
  }
  const a = assess({ ...s, app: attributeApp(s) }, meta, book.arrival(s.sold.mint, s.blockTime), book.arrival(s.bought.mint, s.blockTime), book.arrival(SOL_MINT, s.blockTime), indexed);
  applyBlockMark(a, null);
  if (a.priced && a.side !== "swap") {
    const token = a.side === "sell" ? a.sold.mint : a.bought.mint;
    try {
      const around = (await tokenTradesAround(token, s.blockTime, 2)).map((t) => t.attributes);
      applyBlockMark(a, blockBeforeMark(token, s.signature, s.slot, s.blockTime, around));
    } catch {
      /* left unsplit */
    }
  }
  assessed.set(s.signature, a);
});

/* ---------- aggregate ---------- */
const q = (xs: number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
};
const r2 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
const rows = cohorts.flatMap((c) =>
  c.swaps.map((s) => {
    const a = assessed.get(s.signature)!;
    const v = a.sold.valueUsd ?? 0;
    const bps = (usd: number | null | undefined) => (usd === null || usd === undefined || !v ? null : (usd / v) * 1e4);
    return {
      cohort: c.id,
      signature: s.signature,
      wallet: s.accountKeys[0],
      blockTime: s.blockTime,
      side: a.side,
      pair: `${a.sold.symbol}→${a.bought.symbol}`,
      sizeUsd: a.sold.valueUsd,
      priced: a.priced,
      appFeeBps: bps(a.appFeeUsd),
      execBps: bps(a.executionUsd),
      inPoolBps: a.executionUsd !== null && a.executionUsd !== undefined ? bps(a.executionUsd - (a.appFeeUsd ?? 0)) : null,
      networkBps: bps((a.networkFeeUsd ?? 0) + (a.tipUsd ?? 0)),
      driftBps: bps(a.driftUsd),
      reconciled: a.reconciliation.status,
      // Venue = the pool DEX Coingecko matched for this swap (falls back to the programs seen in the transaction).
      venue: a.reconciliation.status === "matched" || a.reconciliation.status === "partial" ? [...new Set(a.reconciliation.pools.map((x) => x.dex))].join(" + ") : a.venues.filter((v) => v !== "Jupiter").join(" + ") || "unknown",
      offPoolBps: a.reconciliation.status === "matched" ? bps(a.reconciliation.offPoolUsd) : null,
      hiddenFeeBps: bps(a.hiddenFeeUsd),
      blockMarkAgeSec: a.blockMark?.ageSec ?? null,
      recipients: a.app.recipients.map((r) => ({ to: r.to, share: Math.round(r.share * 1000) / 1000 })),
      program: a.app.program,
    };
  }),
);
const apps = cohorts.map((c) => {
  const rs = rows.filter((r) => r.cohort === c.id && r.priced);
  const split = rs.filter((r) => r.execBps !== null);
  const fee = rs.map((r) => r.appFeeBps!).filter((x) => x !== null);
  const allIn = split.map((r) => r.execBps! + (r.networkBps ?? 0));
  const mid = split.filter((r) => (r.sizeUsd ?? 0) >= 100 && (r.sizeUsd ?? 0) < 1000);
  return {
    id: c.id,
    name: c.name,
    source: c.source,
    note: c.note ?? null,
    sampled: c.swaps.length,
    priced: rs.length,
    split: split.length,
    medianSizeUsd: r2(median(rs.map((r) => r.sizeUsd ?? 0))),
    appFeeBps: { median: r2(median(fee)), p25: r2(q(fee, 0.25)), p75: r2(q(fee, 0.75)) },
    inPoolBps: { median: r2(median(split.map((r) => r.inPoolBps!))), p25: r2(q(split.map((r) => r.inPoolBps!), 0.25)), p75: r2(q(split.map((r) => r.inPoolBps!), 0.75)) },
    networkBps: r2(median(rs.map((r) => r.networkBps ?? 0))),
    reconciled: rs.filter((r) => r.reconciled === "matched").length,
    offPoolBps: r2(median(rs.filter((r) => r.offPoolBps !== null).map((r) => r.offPoolBps!))),
    hiddenFeeBps: r2(median(rs.filter((r) => r.hiddenFeeBps !== null).map((r) => r.hiddenFeeBps!))),
    allInBps: { median: r2(median(allIn)), p25: r2(q(allIn, 0.25)), p75: r2(q(allIn, 0.75)) },
    allInBps100to1k: { n: mid.length, median: r2(median(mid.map((r) => r.execBps! + (r.networkBps ?? 0)))) },
    feeSplit: (() => {
      const m = new Map<string, number>();
      for (const r of rs) for (const x of r.recipients) m.set(x.to, (m.get(x.to) ?? 0) + x.share);
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([to, w]) => ({ to, avgShare: Math.round((w / Math.max(1, rs.length)) * 1000) / 1000 }));
    })(),
  };
});
const venueMap = new Map<string, { off: number[]; hidden: number[]; n: number }>();
for (const r of rows) {
  if (!r.priced || r.offPoolBps === null) continue;
  const v = venueMap.get(r.venue) ?? { off: [], hidden: [], n: 0 };
  v.n++;
  v.off.push(r.offPoolBps);
  if (r.hiddenFeeBps !== null) v.hidden.push(r.hiddenFeeBps);
  venueMap.set(r.venue, v);
}
const venues = [...venueMap.entries()]
  .map(([venue, v]) => ({ venue, n: v.n, offPoolBps: r2(median(v.off)), beyondTransfersBps: r2(median(v.hidden)) }))
  .filter((v) => v.n >= 5)
  .sort((a, b) => b.n - a.n);
writeFileSync(
  "study/app-index.json",
  JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), perApp: PER_APP, minSol: MIN_SOL, maxPerTrader: MAX_PER_TRADER, method: "see scripts/app-index.ts", apps, venues, rows }, null, 1),
);
console.table(apps.map((a) => ({ app: a.name, n: a.priced, split: a.split, size: a.medianSizeUsd, fee: a.appFeeBps.median, inPool: a.inPoolBps.median, allIn: a.allInBps.median })));
