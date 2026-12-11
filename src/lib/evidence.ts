import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Public evidence files produced by scripts (study) and the demo recorder. Read at request time; absent → null. */
const read = <T,>(rel: string): T | null => {
  const p = path.join(process.cwd(), rel);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : null;
};

export interface StudySummary {
  wallets: { sampled: number; withSwaps: number };
  swaps: number;
  coverage: {
    fillmark: { priced: number; of: number; pct: number | null };
    baseline: { priced: number; of: number; pct: number | null };
    rescuedByPoolChoice: number;
    lostByPoolChoice: number;
  };
  markAgreement: { legsCompared: number; medianAbsDiffPct: number | null; legsOver1pct: number };
  reconciliation: { matched: number; partial: number; partialMissingHop: number; notIndexed: number; unavailable: number };
  offPoolFeeRate: { n: number; medianPct: number | null; p75Pct: number | null; over0_5pct: number };
  executionCost: { volumeUsd: number; totalCostUsd: number; weightedBps: number | null };
  sandwichPatterns: number;
}
export interface Study {
  startedAt: string;
  finishedAt: string;
  maxTxPerWallet: number;
  summary: StudySummary;
  wallets: { wallet: string; swaps?: number; priced?: number; totalCostUsd?: number; weightedBps?: number | null; error?: string }[];
  swaps: unknown[];
}

export const study = () => read<Study>("study/results.json");
export const demoExpected = () =>
  read<{ swaps: number; priced: number; totalCostUsd: number; weightedBps: number; reconciled: number; offPoolUsd: number; volumeUsd: number }>(
    "fixtures/demo-expected.json",
  );
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/<your-account>/fillmark";

export interface AppIndexApp {
  id: string;
  name: string;
  source: string | null;
  note: string | null;
  sampled: number;
  priced: number;
  split: number;
  medianSizeUsd: number | null;
  appFeeBps: { median: number | null; p25: number | null; p75: number | null };
  inPoolBps: { median: number | null; p25: number | null; p75: number | null };
  networkBps: number | null;
  reconciled?: number;
  offPoolBps?: number | null;
  hiddenFeeBps?: number | null;
  allInBps: { median: number | null; p25: number | null; p75: number | null };
  allInBps100to1k: { n: number; median: number | null };
  feeSplit: { to: string; avgShare: number }[];
}
export interface AppIndex {
  startedAt: string;
  finishedAt: string;
  perApp: number;
  minSol?: number;
  apps: AppIndexApp[];
  venues?: { venue: string; n: number; offPoolBps: number | null; beyondTransfersBps: number | null }[];
  rows: { cohort: string; priced: boolean; wallet?: string; venue?: string; offPoolBps: number | null; hiddenFeeBps: number | null }[];
}
export const appIndex = () => read<AppIndex>("study/app-index.json");
