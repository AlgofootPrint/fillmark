import { VENUE_PROGRAMS } from "./solana/programs";
import type { ParsedSwap } from "./types";

/**
 * Trading apps and bots identified by onchain facts. Labels come from DefiLlama's public fee adapters
 * (github.com/DefiLlama/dimension-adapters, fees/*.ts, read 2026-12-10): the fee wallets and router programs
 * DefiLlama itself uses to count each app's fees. Only addresses are used; no code is copied.
 * Anything not in this list is reported as an unlabelled app, fingerprinted by its own program and fee recipients.
 */
export interface AppLabel {
  id: string;
  name: string;
  feeWallets: string[];
  programs: string[];
  source: string;
  note?: string;
}

const DL = "https://github.com/DefiLlama/dimension-adapters/blob/master/fees";

export const APPS: AppLabel[] = [
  {
    id: "axiom",
    name: "Axiom",
    programs: ["FLASHX8DrLbgeR8FcfNV1F5krxYcYMUdBkrP1EPBtxB9"],
    feeWallets: [
      "7LCZckF6XXGQ1hDY6HFXBKWAtiUgL9QY5vj1C4Bn1Qjj", "4V65jvcDG9DSQioUVqVPiUcUY9v6sb6HKtMnsxSKEz5S", "CeA3sPZfWWToFEBmw5n1Y93tnV66Vmp8LacLzsVprgxZ",
      "AaG6of1gbj1pbDumvbSiTuJhRCRkkUNaWVxijSbWvTJW", "7oi1L8U9MRu5zDz5syFahsiLUric47LzvJBQX6r827ws", "9kPrgLggBJ69tx1czYAbp7fezuUmL337BsqQTKETUEhP",
      "DKyUs1xXMDy8Z11zNsLnUg3dy9HZf6hYZidB6WodcaGy", "4FobGn5ZWYquoJkxMzh2VUAWvV36xMgxQ3M7uG1pGGhd", "76sxKrPtgoJHDJvxwFHqb3cAXWfRHFLe3VpKcLCAHSEf",
      "H2cDR3EkJjtTKDQKk8SJS48du9mhsdzQhy8xJx5UMqQK", "8m5GkL7nVy95G4YVUbs79z873oVKqg2afgKRmqxsiiRm", "4kuG6NsAFJNwqEkac8GFDMMheCGKUPEbaRVHHyFHSwWz",
      "8vFGAKdwpn4hk7kc1cBgfWZzpyW3MEMDATDzVZhddeQb", "86Vh4XGLW2b6nvWbRyDs4ScgMXbuvRCHT7WbUT3RFxKG", "DZfEurFKFtSbdWZsKSDTqpqsQgvXxmESpvRtXkAdgLwM",
      "5L2QKqDn5ukJSWGyqR4RPvFvwnBabKWqAqMzH4heaQNB", "DYVeNgXGLAhZdeLMMYnCw1nPnMxkBN7fJnNpHmizTrrF", "Hbj6XdxX6eV4nfbYTseysibp4zZJtVRRPn2J3BhGRuK9",
      "846ah7iBSu9ApuCyEhA5xpnjHHX7d4QJKetWLbwzmJZ8", "5BqYhuD4q1YD3DMAYkc1FeTu9vqQVYYdfBAmkZjamyZg",
    ],
    source: `${DL}/axiom.ts`,
  },
  { id: "photon", name: "Photon", programs: [], feeWallets: ["AVUCZyuT35YSuj4RH7fwiyPu82Djn2Hfg7y2ND2XcnZH"], source: `${DL}/photon.ts` },
  {
    id: "bullx",
    name: "BullX",
    programs: [],
    feeWallets: ["9RYJ3qr5eU5xAooqVcbmdeusjcViL5Nkiq7Gske3tiKq", "F4hJ3Ee3c5UuaorKAMfELBjYCjiiLH75haZTKqTywRP3"],
    source: `${DL}/bullx.ts`,
    note: "DefiLlama marks this adapter dead from 2026-06-01",
  },
  { id: "maestro", name: "Maestro", programs: [], feeWallets: ["MaestroUL88UBnZr3wfoN7hqmNWFi3ZYCGqZoJJHE36", "FRMxAnZgkW58zbYcE7Bxqsg99VWpJh6sMP5xLzAWNabN"], source: `${DL}/maestro.ts` },
  {
    id: "banana-gun",
    name: "Banana Gun",
    programs: [],
    feeWallets: ["47hEzz83VFR23rLTEeVm9A7eFzjJwjvdupPPmX3cePqF", "4BBNEVRgrxVKv9f7pMNE788XM1tt379X9vNjpDH2KCL7", "8r2hZoDfk5hDWJ1sDujAi2Qr45ZyZw5EQxAXiMZWLKh2"],
    source: `${DL}/banana-gun-trading.ts`,
  },
  { id: "bloom", name: "Bloom", programs: ["b1oomGGqPKGD6errbyfbVMBuzSC8WtAAYo8MwNafWW1"], feeWallets: ["7HeD6sLLqAnKVRuSfc1Ko3BSPMNKWgGTiWLKXJF31vKM"], source: `${DL}/bloom.ts` },
  { id: "telemetry", name: "Telemetry", programs: [], feeWallets: ["FBYmU5XbRgX2DV2i2SpPPpHpXmf6mdZS98wQChmUyMba"], source: `${DL}/telemetry.ts` },
];

/** Programs that are plumbing, not an app: system, tokens, ATA, compute budget, memo, and known DEX/aggregator programs. */
const INFRA = new Set<string>([
  "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111",
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
  "DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH", // DFlow aggregator
  "swapNyd8XiQwJ6ianp9snpu4brUqFxadzvHebnAXjJZ",
  "vo1tWgqZMjG61Z2T9qUaMYKqZ75CYzMuaZ2LZP1n7HV",
  "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ", // pump fees program
  ...Object.keys(VENUE_PROGRAMS),
]);

export interface AppAttribution {
  /** Stable id: a labelled app id, "unlabelled:<largest fee recipient>", or "none". */
  id: string;
  name: string;
  labelled: boolean;
  source: string | null;
  /** SOL the wallet sent to the app's fee recipients in this swap. */
  feeLamports: number;
  recipients: { to: string; lamports: number; share: number }[];
  /** First non-infrastructure program invoked (an app's own router), if any. */
  program: string | null;
  /** Fees taken in tokens other than SOL (valued at the arrival mark in assess()). */
  tokenFees: { to: string; mint: string; amount: number }[];
  /** How the label was matched: the app's router program, its fee wallet, or not at all. */
  matchedBy: "program" | "fee-wallet" | null;
  /** Lamports that went to wallets DefiLlama lists for this app (the app's own cut, when known). */
  ownCutLamports: number;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function attributeApp(swap: Pick<ParsedSwap, "programs" | "feeTransfers" | "tokenFees">): AppAttribution {
  const fees = swap.feeTransfers;
  const tokenFees = swap.tokenFees ?? [];
  const total = fees.reduce((s, f) => s + f.lamports, 0);
  const recipients = [...fees].sort((a, b) => b.lamports - a.lamports).map((f) => ({ ...f, share: total ? f.lamports / total : 0 }));
  const program = swap.programs.find((p) => !INFRA.has(p)) ?? null;
  // A fee wallet identifies the app only if it receives the majority of the fee: tools and bots that send a token amount to a
  // well-known app wallet must not be counted as that app's trades.
  const ownShare = (a: (typeof APPS)[number]) => {
    const sol = total ? fees.filter((f) => a.feeWallets.includes(f.to)).reduce((s, f) => s + f.lamports, 0) / total : 0;
    const tok = tokenFees.length ? tokenFees.filter((f) => a.feeWallets.includes(f.to)).length / tokenFees.length : 0;
    return Math.max(sol, tok);
  };
  const byWallet = APPS.find((a) => ownShare(a) >= 0.5);
  const byProgram = APPS.find((a) => a.programs.some((p) => swap.programs.includes(p)));
  // A labelled router program is the app that executed the trade; a fee wallet can be shared or stale (e.g. a dead adapter's
  // wallet paid inside another app's router), so the program wins when both match.
  const label = byProgram ?? byWallet;
  const base = { recipients, program, tokenFees, feeLamports: total };
  if (label) {
    const own = new Set(label.feeWallets);
    const ownCutLamports = fees.filter((f) => own.has(f.to)).reduce((s, f) => s + f.lamports, 0);
    return { ...base, id: label.id, name: label.name, labelled: true, source: label.source, matchedBy: byProgram ? "program" : "fee-wallet", ownCutLamports };
  }
  if (!fees.length && !tokenFees.length) return { ...base, id: "none", name: "No app fee", labelled: false, source: null, matchedBy: null, ownCutLamports: 0 };
  const top = recipients[0]?.to ?? tokenFees[0].to;
  return { ...base, id: `unlabelled:${top}`, name: `Unlabelled · ${short(top)}`, labelled: false, source: null, matchedBy: null, ownCutLamports: 0 };
}
