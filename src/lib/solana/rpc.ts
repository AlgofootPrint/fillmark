import type { RpcTx } from "./parse";
import { fetchJson, ReplayMiss } from "../http";

const DEFAULT_RPC = "https://solana-rpc.publicnode.com";
const ARCHIVE_RPC = "https://api.mainnet-beta.solana.com";

export function rpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC;
}

/**
 * The free default RPC keeps only ~2 days of history, so wallet history comes from Solana's archival public
 * endpoint unless a custom (archival) SOLANA_RPC_URL is configured.
 */
function historyUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || ARCHIVE_RPC;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Solana's public archive allows ~40 calls per method per 10 s per IP: space our calls to it ~280 ms apart.
let archiveNext = 0;
async function archiveSlot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, archiveNext);
  archiveNext = at + 280;
  if (at > now) await sleep(at - now);
}

export class RpcError extends Error {}

async function call<T>(method: string, params: unknown[], attempts = 6, url = rpcUrl()): Promise<T> {
  let lastErr = "";
  for (let i = 0; i < attempts; i++) {
    try {
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
      if (url === ARCHIVE_RPC) await archiveSlot();
      // fixtureKey excludes the RPC URL so provider keys embedded in it never reach fixtures.
      const res = await fetchJson<{ result?: T; error?: { message: string } }>("rpc", url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        fixtureKey: `rpc ${body}`,
      });
      if ((res.body as { error?: unknown })?.error === "Injected fault (failure drill)") throw new RpcError(`${method}: upstream unavailable (HTTP ${res.status})`);
      if (res.status === 429 || res.status >= 500) {
        lastErr = `HTTP ${res.status}`;
        await sleep(800 * 2 ** i);
        continue;
      }
      const j = res.body;
      if (j.error) throw new RpcError(`${method}: ${j.error.message}`);
      return j.result as T;
    } catch (e) {
      if (e instanceof RpcError || e instanceof ReplayMiss) throw e;
      lastErr = (e as Error).message;
      await sleep(800 * 2 ** i);
    }
  }
  throw new RpcError(`${method} failed after retries (${lastErr})`);
}

export interface SigInfo {
  signature: string;
  slot: number;
  blockTime: number | null;
  err: unknown;
}

/** Most recent signatures for an address, newest first, stopping at `sinceUnix` or `max`. */
export async function recentSignatures(address: string, max: number, sinceUnix: number): Promise<SigInfo[]> {
  const out: SigInfo[] = [];
  let before: string | undefined;
  while (out.length < max) {
    const page = await call<SigInfo[]>(
      "getSignaturesForAddress",
      [address, { limit: Math.min(1000, max - out.length), ...(before ? { before } : {}) }],
      6,
      historyUrl(),
    );
    if (!page.length) break;
    for (const s of page) {
      if (s.blockTime && s.blockTime < sinceUnix) return out;
      out.push(s);
    }
    before = page[page.length - 1].signature;
    if (page.length < 1000) break;
  }
  return out;
}

/** Signatures of a block in execution order (used to check a sandwich's front-run lands before you and back-run after). */
export async function blockOrder(slot: number): Promise<string[]> {
  const params = [slot, { encoding: "json", transactionDetails: "signatures", rewards: false, maxSupportedTransactionVersion: 0, commitment: "confirmed" }];
  try {
    return (await call<{ signatures?: string[] } | null>("getBlock", params, 3))?.signatures ?? [];
  } catch (e) {
    // Many RPCs keep only a few days of blocks; Solana's public endpoint serves the full history.
    if (!(e instanceof RpcError) || !/cleaned up|not available|does not exist|skipped/i.test(e.message) || rpcUrl() === ARCHIVE_RPC) throw e;
    return (await call<{ signatures?: string[] } | null>("getBlock", params, 3, ARCHIVE_RPC))?.signatures ?? [];
  }
}

export async function getTransaction(signature: string): Promise<RpcTx | null> {
  const params = [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }];
  const tx = await call<RpcTx | null>("getTransaction", params);
  // A pruning RPC answers null for older transactions; ask the archive before treating it as missing.
  if (tx === null && rpcUrl() !== ARCHIVE_RPC) return call<RpcTx | null>("getTransaction", params, 6, ARCHIVE_RPC);
  return tx;
}

/** Run `fn` over items with bounded concurrency, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Latest blockhash for building a transaction the user will sign. */
export async function latestBlockhash(): Promise<string> {
  const r = await call<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  return r.value.blockhash;
}

/** Simulate a base64 transaction without signatures (used to prove a seal transaction is valid). */
export function simulateUnsigned(base64: string) {
  return call<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>("simulateTransaction", [
    base64,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" },
  ]);
}
