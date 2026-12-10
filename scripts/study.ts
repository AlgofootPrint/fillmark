/**
 * Baseline study: Fillmark vs. the obvious benchmark, over real wallets.
 *   baseline = Coingecko token OHLCV (Coingecko picks the "most liquid pool")
 *   fillmark = pool OHLCV from the token's highest-24h-volume pools, with fallback
 * Same swaps, same arrival rule (close of the minute before the trade), same 30-min staleness limit.
 * Writes study/results.json — every swap row can be re-checked at /api/verify.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
if (existsSync(".env.local"))
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
process.env.FILLMARK_MODE ??= "live";

const { runAudit } = await import("../src/lib/audit");
const { DefaultPoolBook } = await import("../src/lib/tca/prices");
const { median } = await import("../src/lib/tca/compute");
type Report = import("../src/lib/audit").Report;

const { wallets } = JSON.parse(readFileSync("study/wallets.json", "utf8")) as { wallets: { wallet: string }[] };
const extra = ["2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9"]; // the recorded demo wallet
const list = [...new Set([...extra, ...wallets.map((w) => w.wallet)])];
const MAX_TX = Number(process.env.STUDY_MAX_TX ?? 60);

const swapRows: Record<string, unknown>[] = [];
const walletRows: Record<string, unknown>[] = [];
const startedAt = new Date().toISOString();

for (const wallet of list) {
  let report: Report | null = null;
  let err: string | null = null;
  for await (const ev of runAudit({ wallet, maxTx: MAX_TX })) {
    if (ev.type === "result") report = ev.report;
    if (ev.type === "error") err = `${ev.code ?? ""} ${ev.message}`;
  }
  if (!report) {
    walletRows.push({ wallet, error: err });
    console.log(wallet.slice(0, 6), "skipped:", err);
    continue;
  }
  const base = new DefaultPoolBook();
  const times = new Map<string, number[]>();
  for (const r of report.rows) for (const m of [r.sold.mint, r.bought.mint]) times.set(m, [...(times.get(m) ?? []), r.blockTime]);
  for (const [m, t] of times) await base.load(m, t);

  for (const r of report.rows) {
    const bs = base.arrival(r.sold.mint, r.blockTime);
    const bb = base.arrival(r.bought.mint, r.blockTime);
    const basePriced = "priceUsd" in bs && "priceUsd" in bb;
    const rec = r.reconciliation;
    swapRows.push({
      wallet,
      signature: r.signature,
      blockTime: r.blockTime,
      side: r.side,
      sold: { mint: r.sold.mint, symbol: r.sold.symbol, amount: r.sold.amount },
      bought: { mint: r.bought.mint, symbol: r.bought.symbol, amount: r.bought.amount },
      valueInUsd: r.sold.valueUsd,
      fillmark: {
        priced: r.priced,
        reason: r.unpricedReason ?? null,
        markSold: r.sold.arrival?.priceUsd ?? null,
        markBought: r.bought.arrival?.priceUsd ?? null,
        poolSold: r.sold.arrival?.pool ?? null,
        poolBought: r.bought.arrival?.pool ?? null,
        totalCostUsd: r.totalCostUsd,
        totalCostBps: r.totalCostBps,
      },
      baseline: {
        priced: basePriced,
        markSold: "priceUsd" in bs ? bs.priceUsd : null,
        markBought: "priceUsd" in bb ? bb.priceUsd : null,
        failure: basePriced ? null : ("error" in bs ? `sold: ${bs.error}` : `bought: ${(bb as { error: string }).error}`),
      },
      reconciliation: rec.status,
      reconciliationNote: rec.status === "partial" ? rec.note : null,
      offPoolUsd: rec.status === "matched" ? rec.offPoolUsd : null,
      sandwich: r.sandwich ?? null,
    });
  }
  walletRows.push({ wallet, swaps: report.summary.swaps, priced: report.summary.priced, totalCostUsd: report.summary.totalCostUsd, weightedBps: report.summary.weightedBps });
  console.log(wallet.slice(0, 6), "swaps", report.summary.swaps, "priced", report.summary.priced, "cost$", report.summary.totalCostUsd.toFixed(2));
}

/* ---------- aggregate ---------- */
type Row = (typeof swapRows)[number] & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const rows = swapRows as Row[];
const n = rows.length;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const fmPriced = rows.filter((r) => r.fillmark.priced);
const basePriced = rows.filter((r) => r.baseline.priced);
const both = rows.filter((r) => r.fillmark.priced && r.baseline.priced);
const legDiffs = both.flatMap((r) => [
  Math.abs(r.baseline.markSold - r.fillmark.markSold) / r.fillmark.markSold,
  Math.abs(r.baseline.markBought - r.fillmark.markBought) / r.fillmark.markBought,
]);
const matched = rows.filter((r) => r.reconciliation === "matched" && r.fillmark.priced && r.valueInUsd > 0);
const offRates = matched.map((r) => r.offPoolUsd / r.valueInUsd);
const q = (xs: number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
};
const vol = fmPriced.reduce((s, r) => s + r.valueInUsd, 0);
const cost = fmPriced.reduce((s, r) => s + r.fillmark.totalCostUsd, 0);

const summary = {
  wallets: { sampled: list.length, withSwaps: walletRows.filter((w) => (w as Row).swaps).length },
  swaps: n,
  coverage: {
    fillmark: { priced: fmPriced.length, of: n, pct: pct(fmPriced.length, n) },
    baseline: { priced: basePriced.length, of: n, pct: pct(basePriced.length, n) },
    rescuedByPoolChoice: rows.filter((r) => r.fillmark.priced && !r.baseline.priced).length,
    lostByPoolChoice: rows.filter((r) => !r.fillmark.priced && r.baseline.priced).length,
  },
  markAgreement: {
    legsCompared: legDiffs.length,
    medianAbsDiffPct: median(legDiffs) !== null ? Math.round(median(legDiffs)! * 1e4) / 100 : null,
    legsOver1pct: legDiffs.filter((d) => d > 0.01).length,
  },
  reconciliation: {
    matched: rows.filter((r) => r.reconciliation === "matched").length,
    partial: rows.filter((r) => r.reconciliation === "partial").length,
    partialMissingHop: rows.filter((r) => (r.reconciliationNote ?? "").includes("missing from Coingecko")).length,
    notIndexed: rows.filter((r) => r.reconciliation === "not-indexed").length,
    unavailable: rows.filter((r) => r.reconciliation === "unavailable").length,
  },
  offPoolFeeRate: {
    n: offRates.length,
    medianPct: q(offRates, 0.5) !== null ? Math.round(q(offRates, 0.5)! * 1e4) / 100 : null,
    p75Pct: q(offRates, 0.75) !== null ? Math.round(q(offRates, 0.75)! * 1e4) / 100 : null,
    over0_5pct: offRates.filter((x) => x > 0.005).length,
  },
  executionCost: { volumeUsd: Math.round(vol * 100) / 100, totalCostUsd: Math.round(cost * 100) / 100, weightedBps: vol ? Math.round((cost / vol) * 1e5) / 10 : null },
  sandwichPatterns: rows.filter((r) => r.sandwich).length,
};

writeFileSync(
  "study/results.json",
  JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), maxTxPerWallet: MAX_TX, method: "see scripts/study.ts", summary, wallets: walletRows, swaps: swapRows }, null, 1),
);
console.log(JSON.stringify(summary, null, 1));
