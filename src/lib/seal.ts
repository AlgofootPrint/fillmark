import { createHash, createPrivateKey, createPublicKey, sign as edSign, verify as edVerify, type KeyObject } from "node:crypto";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import type { Report } from "./audit";
import { runAudit } from "./audit";

/**
 * "Seal": the audited wallet signs a Solana Memo transaction carrying its execution-cost headline and a digest of
 * the report. Only that wallet can produce the signature, so the onchain record proves the wallet published it.
 * Slipmark never signs and never moves funds; the memo instruction transfers nothing.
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
  // from/to = the first and last priced swap actually covered, not the requested window, so a quick seal can't look like a month.
  const times = report.rows.filter((r) => r.priced).map((r) => r.blockTime);
  return {
    v: 1,
    w: report.wallet,
    from: times.length ? Math.min(...times) : report.window.from,
    to: times.length ? Math.max(...times) : report.window.to,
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

/* ---- Slipmark attestor: an Ed25519 key that signs only numbers the server computed itself ---- */
function attestorKey(): KeyObject | null {
  const pem = process.env.SLIPMARK_ATTESTOR_SECRET?.trim();
  if (!pem) return null;
  try {
    return createPrivateKey(Buffer.from(pem, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/** Public key (base64, SPKI DER) that verifies Slipmark attestations. Published on /seal pages and in the README. */
export function attestorPublicKey(): string | null {
  const fromEnv = process.env.SLIPMARK_ATTESTOR_PUBKEY?.trim();
  if (fromEnv) return fromEnv;
  const k = attestorKey();
  return k ? createPublicKey(k).export({ type: "spki", format: "der" }).toString("base64") : null;
}

const canonicalBytes = (p: SealPayload) => Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(p).sort(([a], [b]) => a.localeCompare(b)))));

export function attest(p: SealPayload): string {
  const k = attestorKey();
  if (!k) throw new Error("This deployment has no attestor key configured (SLIPMARK_ATTESTOR_SECRET), so it cannot issue seals.");
  return edSign(null, canonicalBytes(p), k).toString("base64url");
}

export function verifyAttestation(p: SealPayload, sig: string, publicKeyB64: string | null = attestorPublicKey()): boolean {
  if (!publicKeyB64 || !sig) return false;
  try {
    const pub = createPublicKey({ key: Buffer.from(publicKeyB64, "base64"), format: "der", type: "spki" });
    return edVerify(null, canonicalBytes(p), pub, Buffer.from(sig, "base64url"));
  } catch {
    return false;
  }
}

/** Memo = payload fields, self-check digest, and Slipmark's Ed25519 attestation over the payload (`a=`). */
export function memoText(p: SealPayload, attestation = attest(p)): string {
  return `slipmark:v1 w=${p.w} from=${p.from} to=${p.to} n=${p.n} vol=${p.vol} cost=${p.cost} fee=${p.fee} exec=${p.exec ?? "na"} bps=${p.bps ?? "na"} d=${digestOf(p)} a=${attestation}`;
}

export interface ParsedSeal {
  payload: SealPayload;
  digest: string;
  /** Fields and digest agree (anyone can produce this — not proof on its own). */
  digestValid: boolean;
  /** Slipmark's attestor signed exactly these numbers (cannot be forged without the attestor key). */
  attested: boolean;
}

export function parseMemo(text: string): ParsedSeal | null {
  // Seals published before the project was renamed carry the legacy "fillmark:v1" prefix; the attestation covers only the numbers, so both verify.
  const m = text.match(/(?:slipmark|fillmark):v1 (.+)$/);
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
  return { payload, digest: f.d, digestValid: digestOf(payload) === f.d, attested: verifyAttestation(payload, f.a ?? "") };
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

export async function reportFor(wallet: string, maxTx = 60, fast = false): Promise<Report> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
  // fast: skip the per-swap block-mark split (the slowest step); the sealed headline fields don't depend on it except exec.
  for await (const ev of runAudit({ wallet, maxTx, ...(fast ? { maxDecompose: 0 } : {}) })) {
    if (ev.type === "result") {
      if (!fast) rememberReport(ev.report);
      return ev.report;
    }
    if (ev.type === "error") throw new Error(ev.message);
  }
  throw new Error("Audit produced no result");
}
