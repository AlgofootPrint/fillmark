import { createHash } from "node:crypto";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import type { Report } from "./audit";
import { runAudit } from "./audit";

/**
 * "Seal": the audited wallet signs a Solana Memo transaction carrying its execution-cost headline and a digest of
 * the report. Only that wallet can produce the signature, so the onchain record proves the wallet published it.
 * Fillmark never signs and never moves funds; the memo instruction transfers nothing.
 */
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export interface SealPayload {
  v: 1;
  w: string;
  from: number;
  to: number;
  n: number;
  vol: number;
  cost: number;
  fee: number;
  exec: number | null;
  bps: number | null;
}

const cents = (x: number) => Math.round(x * 100) / 100;

export function payloadOf(report: Report): SealPayload {
  const s = report.summary;
  return {
    v: 1,
    w: report.wallet,
    from: report.window.from,
    to: report.window.to,
    n: s.priced,
    vol: cents(s.volumeUsd),
    cost: cents(s.totalCostUsd),
    fee: cents(s.byApp.reduce((a, b) => a + b.appFeeUsd, 0)),
    exec: s.decomposed ? cents(s.executionUsd) : null,
    bps: s.weightedBps === null ? null : Math.round(s.weightedBps),
  };
}

/** Canonical digest of the payload (sorted keys), so anyone can recompute it from the memo fields. */
export function digestOf(p: SealPayload): string {
  const canonical = JSON.stringify(Object.fromEntries(Object.entries(p).sort(([a], [b]) => a.localeCompare(b))));
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

export function memoText(p: SealPayload): string {
  return `fillmark:v1 w=${p.w} from=${p.from} to=${p.to} n=${p.n} vol=${p.vol} cost=${p.cost} fee=${p.fee} exec=${p.exec ?? "na"} bps=${p.bps ?? "na"} d=${digestOf(p)}`;
}

export interface ParsedSeal {
  payload: SealPayload;
  digest: string;
  digestValid: boolean;
}

export function parseMemo(text: string): ParsedSeal | null {
  const m = text.match(/fillmark:v1 (.+)$/);
  if (!m) return null;
  const f = Object.fromEntries(m[1].split(" ").map((kv) => kv.split("=") as [string, string]));
  const num = (k: string) => (f[k] === undefined || f[k] === "na" ? null : Number(f[k]));
  if (!f.w || !f.d) return null;
  const payload: SealPayload = {
    v: 1,
    w: f.w,
    from: num("from") ?? 0,
    to: num("to") ?? 0,
    n: num("n") ?? 0,
    vol: num("vol") ?? 0,
    cost: num("cost") ?? 0,
    fee: num("fee") ?? 0,
    exec: num("exec"),
    bps: num("bps"),
  };
  return { payload, digest: f.d, digestValid: digestOf(payload) === f.d };
}

/** Unsigned legacy transaction: one Memo instruction signed by (and paid for by) the audited wallet. */
export function buildSealTx(wallet: string, memo: string, recentBlockhash: string): Transaction {
  const signer = new PublicKey(wallet);
  const tx = new Transaction({ feePayer: signer, recentBlockhash });
  tx.add(new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM_ID), keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }));
  return tx;
}

export const serializeUnsigned = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");

/* ---- the server only seals numbers it computed itself ---- */
const cache = new Map<string, { report: Report; at: number }>();
const TTL_MS = 30 * 60 * 1000;

export function rememberReport(report: Report) {
  cache.set(report.wallet, { report, at: Date.now() });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
}

export async function reportFor(wallet: string, maxTx = 60): Promise<Report> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
  for await (const ev of runAudit({ wallet, maxTx })) {
    if (ev.type === "result") {
      rememberReport(ev.report);
      return ev.report;
    }
    if (ev.type === "error") throw new Error(ev.message);
  }
  throw new Error("Audit produced no result");
}
