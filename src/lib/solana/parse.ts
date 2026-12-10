import { JITO_TIP_ACCOUNTS, VENUE_PROGRAMS } from "./programs";
import { Leg, ParseResult, WSOL_MINT } from "../types";

/* Minimal shape of a `getTransaction` response with `encoding: "jsonParsed"`. */
interface TokenBal {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}
interface Ix {
  stackHeight?: number | null;
  programId: string;
  program?: string;
  parsed?: { type?: string; info?: Record<string, unknown> } | string;
}
export interface RpcTx {
  slot: number;
  blockTime: number | null;
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBal[];
    postTokenBalances?: TokenBal[];
    innerInstructions?: { index: number; instructions: Ix[] }[];
  } | null;
  transaction: {
    signatures: string[];
    message: {
      accountKeys: { pubkey: string; signer: boolean; writable: boolean }[];
      instructions: Ix[];
    };
  };
}

/** SOL residue below this (after fees, tips and rent are removed) is treated as noise, not a swap leg. */
const SOL_RESIDUE_LAMPORTS = 500_000n; // 0.0005 SOL

function allInstructions(tx: RpcTx): Ix[] {
  const out = [...tx.transaction.message.instructions];
  for (const inner of tx.meta?.innerInstructions ?? []) out.push(...inner.instructions);
  return out;
}

/** Programs whose own transfers are route legs or protocol fees, never an app's fee. */
const ROUTE_PROGRAMS = new Set<string>([
  ...Object.keys(VENUE_PROGRAMS),
  "DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH",
  "swapNyd8XiQwJ6ianp9snpu4brUqFxadzvHebnAXjJZ",
  "vo1tWgqZMjG61Z2T9qUaMYKqZ75CYzMuaZ2LZP1n7HV",
  "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ",
]);

/** Every instruction with the program that directly invoked it (null for top-level) and its top-level entry program. */
function withInvoker(tx: RpcTx): { ix: Ix; invoker: string | null; entry: string }[] {
  const out: { ix: Ix; invoker: string | null; entry: string }[] = [];
  const top = tx.transaction.message.instructions;
  top.forEach((ix) => out.push({ ix, invoker: null, entry: ix.programId }));
  for (const inner of tx.meta?.innerInstructions ?? []) {
    const stack: string[] = [top[inner.index]?.programId ?? ""]; // stack[h-1] = program at stack height h
    for (const ix of inner.instructions) {
      const h = ix.stackHeight ?? 2;
      stack.length = Math.max(1, h - 1);
      out.push({ ix, invoker: stack[h - 2] ?? stack[stack.length - 1] ?? null, entry: stack[0] });
      stack[h - 1] = ix.programId;
    }
  }
  return out;
}

function venuesOf(tx: RpcTx): string[] {
  const seen = new Set<string>();
  for (const ix of allInstructions(tx)) {
    const label = VENUE_PROGRAMS[ix.programId];
    if (label) seen.add(label);
  }
  return [...seen];
}

/**
 * Turn one transaction into a swap from `wallet`'s point of view, or explain why it is not one.
 *
 * Method: net balance changes of every token account the wallet owns, plus its SOL balance
 * (with network fee, Jito tips and refundable rent removed, and wrapped SOL merged into SOL).
 * A swap is exactly one asset going down and exactly one going up. This is route-agnostic:
 * it works for Jupiter, direct AMM calls, Pump.fun, bots — anything that moves the wallet's balances.
 */
export function parseSwap(tx: RpcTx | null, wallet: string, signature: string): ParseResult {
  if (!tx || !tx.meta) return { skipped: { signature, blockTime: null, reason: "not-found" } };
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const venues = venuesOf(tx);
  const blockTime = tx.blockTime ?? 0;
  const w = keys.indexOf(wallet);
  const isPayer = keys[0] === wallet;

  if (tx.meta.err) {
    return {
      skipped: { signature, blockTime, reason: "failed", feeLamports: isPayer ? tx.meta.fee : 0, venues },
    };
  }
  if (w < 0) return { skipped: { signature, blockTime, reason: "not-a-swap" } };

  const pre = tx.meta.preTokenBalances ?? [];
  const post = tx.meta.postTokenBalances ?? [];

  // 1. Token deltas for accounts owned by the wallet, keyed by mint.
  const deltas = new Map<string, { raw: bigint; decimals: number }>();
  const bump = (mint: string, decimals: number, d: bigint) => {
    const cur = deltas.get(mint) ?? { raw: 0n, decimals };
    cur.raw += d;
    deltas.set(mint, cur);
  };
  const preByIdx = new Map(pre.map((b) => [b.accountIndex, b]));
  const postByIdx = new Map(post.map((b) => [b.accountIndex, b]));
  const idxs = new Set([...preByIdx.keys(), ...postByIdx.keys()]);
  for (const i of idxs) {
    const a = preByIdx.get(i);
    const b = postByIdx.get(i);
    const owner = b?.owner ?? a?.owner;
    if (owner !== wallet) continue;
    const mint = (b ?? a)!.mint;
    const decimals = (b ?? a)!.uiTokenAmount.decimals;
    const d = BigInt(b?.uiTokenAmount.amount ?? "0") - BigInt(a?.uiTokenAmount.amount ?? "0");
    if (d !== 0n) bump(mint, decimals, d);
  }

  // 2. Jito tips paid by the wallet.
  let tip = 0n;
  for (const ix of allInstructions(tx)) {
    if (ix.program !== "system" || typeof ix.parsed !== "object" || !ix.parsed) continue;
    const info = ix.parsed.info ?? {};
    if (ix.parsed.type === "transfer" && info.source === wallet && JITO_TIP_ACCOUNTS.has(String(info.destination))) {
      tip += BigInt(Number(info.lamports ?? 0));
    }
  }

  // 3. Refundable rent: only the wallet's OWN token accounts created (deposit) or closed (refund) in this tx.
  //    Lamports sent to any other new account (fee recipients, program PDAs) are a real cost, not rent.
  let rent = 0n;
  if (isPayer) {
    for (let i = 0; i < keys.length; i++) {
      if (i === w) continue;
      const before = BigInt(tx.meta.preBalances[i] ?? 0);
      const after = BigInt(tx.meta.postBalances[i] ?? 0);
      const postTb = postByIdx.get(i);
      const preTb = preByIdx.get(i);
      const wsolPost = postTb?.mint === WSOL_MINT ? BigInt(postTb.uiTokenAmount.amount) : 0n;
      const wsolPre = preTb?.mint === WSOL_MINT ? BigInt(preTb.uiTokenAmount.amount) : 0n;
      if (before === 0n && after > 0n && postTb?.owner === wallet) rent += after - wsolPost;
      else if (before > 0n && after === 0n && preTb?.owner === wallet) rent -= before - wsolPre;
    }
  }

  // 4. Native SOL change attributable to trading.
  const fee = isPayer ? BigInt(tx.meta.fee) : 0n;
  const lamportDelta = BigInt(tx.meta.postBalances[w]) - BigInt(tx.meta.preBalances[w]);
  const native = lamportDelta + fee + tip + rent;
  const wsol = deltas.get(WSOL_MINT);
  const solRaw = native + (wsol?.raw ?? 0n);
  deltas.delete(WSOL_MINT);
  if (solRaw !== 0n) deltas.set(WSOL_MINT, { raw: solRaw, decimals: 9 });

  // 5. Classify.
  let legs = [...deltas.entries()].filter(([, v]) => v.raw !== 0n);
  if (legs.length > 2) {
    const sol = deltas.get(WSOL_MINT);
    if (sol && (sol.raw < 0n ? -sol.raw : sol.raw) < SOL_RESIDUE_LAMPORTS) legs = legs.filter(([m]) => m !== WSOL_MINT);
  }
  if (legs.length === 2 && legs[0][0] === WSOL_MINT) legs.reverse();
  const neg = legs.filter(([, v]) => v.raw < 0n);
  const posi = legs.filter(([, v]) => v.raw > 0n);
  if (legs.length > 2) return { skipped: { signature, blockTime, reason: "multi-asset", venues } };
  if (neg.length !== 1 || posi.length !== 1) return { skipped: { signature, blockTime, reason: "not-a-swap", venues } };
  // SOL-only residue on one side (e.g. a plain transfer that also paid rent) is not a swap.
  for (const [m, v] of legs) {
    if (m === WSOL_MINT && (v.raw < 0n ? -v.raw : v.raw) < SOL_RESIDUE_LAMPORTS && venues.length === 0) {
      return { skipped: { signature, blockTime, reason: "not-a-swap", venues } };
    }
  }

  // Fee transfers: plain SOL sent by the wallet to non-token accounts, small relative to the SOL leg.
  const tokenAccountIdx = new Set([...preByIdx.keys(), ...postByIdx.keys()]);
  const solLeg = legs.find(([m]) => m === WSOL_MINT)?.[1].raw ?? 0n;
  const solLegAbs = solLeg < 0n ? -solLeg : solLeg;
  const feeTransfers: { to: string; lamports: number }[] = [];
  const invoked = withInvoker(tx);
  // A fee is paid at the top level, or directly by the transaction's own entry program (an app's router).
  // Anything moved deeper — inside an aggregator or AMM call — is a route leg or a protocol fee.
  const routeLeg = (invoker: string | null, entry: string) => invoker !== null && (invoker !== entry || ROUTE_PROGRAMS.has(invoker));
  for (const { ix, invoker, entry } of invoked) {
    if (ix.program !== "system" || typeof ix.parsed !== "object" || !ix.parsed || ix.parsed.type !== "transfer") continue;
    if (routeLeg(invoker, entry)) continue; // moved by a DEX/aggregator: part of the route or a protocol fee
    const info = ix.parsed.info ?? {};
    const to = String(info.destination);
    const lamports = BigInt(Number(info.lamports ?? 0));
    if (info.source !== wallet || to === wallet || JITO_TIP_ACCOUNTS.has(to) || tokenAccountIdx.has(keys.indexOf(to))) continue;
    if (solLegAbs > 0n && lamports * 20n > solLegAbs) continue; // >5% of the SOL leg = the trade itself (e.g. a bonding curve)
    if (solLegAbs === 0n && lamports > 50_000_000n) continue; // no SOL leg: only small SOL payments can be fees
    feeTransfers.push({ to, lamports: Number(lamports) });
  }

  // Token-side fees: SPL transfers signed by the wallet to an account it does not own, small relative to that token's leg.
  // Wrapped-SOL fees are folded into the SOL fee list; other tokens are kept separately and valued at the arrival mark.
  const tokenFees: { to: string; mint: string; amount: number }[] = [];
  const ownerOf = (idx: number) => postByIdx.get(idx)?.owner ?? preByIdx.get(idx)?.owner;
  const mintOf = (idx: number) => postByIdx.get(idx)?.mint ?? preByIdx.get(idx)?.mint;
  const decOf = (idx: number) => (postByIdx.get(idx) ?? preByIdx.get(idx))?.uiTokenAmount.decimals;
  for (const { ix, invoker, entry } of invoked) {
    if ((ix.program !== "spl-token" && ix.program !== "spl-token-2022") || typeof ix.parsed !== "object" || !ix.parsed) continue;
    if (routeLeg(invoker, entry)) continue; // e.g. a split-route leg into a third pool
    if (ix.parsed.type !== "transfer" && ix.parsed.type !== "transferChecked") continue;
    const info = ix.parsed.info as Record<string, unknown>;
    if (info.authority !== wallet && info.multisigAuthority !== wallet) continue;
    const src = keys.indexOf(String(info.source));
    const dst = keys.indexOf(String(info.destination));
    const dstOwner = ownerOf(dst);
    if (dstOwner === wallet) continue;
    const mint = String(info.mint ?? mintOf(src) ?? mintOf(dst) ?? "");
    const tokenAmount = info.tokenAmount as { amount?: string; decimals?: number } | undefined;
    const raw = BigInt(String(tokenAmount?.amount ?? info.amount ?? "0"));
    const decimals = tokenAmount?.decimals ?? decOf(src) ?? decOf(dst);
    if (!mint || decimals === undefined || raw === 0n) continue;
    const legRaw = mint === WSOL_MINT ? solLegAbs : (() => { const d = deltas.get(mint)?.raw ?? 0n; return d < 0n ? -d : d; })();
    if (legRaw === 0n || raw * 20n > legRaw) continue; // not part of this swap's legs, or too large to be a fee
    const recipient = dstOwner ?? String(info.destination);
    if (mint === WSOL_MINT) feeTransfers.push({ to: recipient, lamports: Number(raw) });
    else tokenFees.push({ to: recipient, mint, amount: Number(raw) / 10 ** decimals });
  }
  const programs = [...new Set(allInstructions(tx).map((i) => i.programId))];

  const toLeg = (mint: string, v: { raw: bigint; decimals: number }): Leg => {
    const abs = v.raw < 0n ? -v.raw : v.raw;
    return { mint, raw: abs.toString(), decimals: v.decimals, amount: Number(abs) / 10 ** v.decimals };
  };

  return {
    swap: {
      signature,
      slot: tx.slot,
      blockTime,
      sold: toLeg(neg[0][0], neg[0][1]),
      bought: toLeg(posi[0][0], posi[0][1]),
      feeLamports: Number(fee),
      tipLamports: Number(tip),
      rentLamports: Number(rent),
      venues,
      programs,
      feeTransfers,
      tokenFees,
      accountKeys: keys,
    },
  };
}
