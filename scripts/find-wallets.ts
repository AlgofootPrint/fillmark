// Sample active swappers from recent Jupiter + PumpSwap activity; keep human-paced wallets (not HFT bots).
import { writeFileSync } from "node:fs";
import { getTransaction, recentSignatures } from "../src/lib/solana/rpc";
const PROGRAMS = ["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"];
const want = Number(process.argv[2] ?? 16);
const seen = new Set<string>();
const picked: { wallet: string; txs: number; spanH: number }[] = [];
for (const prog of PROGRAMS) {
  const sigs = await recentSignatures(prog, 60, 0);
  for (const s of sigs) {
    if (picked.length >= want) break;
    if (s.err) continue;
    const tx = await getTransaction(s.signature);
    const payer = tx?.transaction.message.accountKeys[0]?.pubkey;
    if (!payer || seen.has(payer)) continue;
    seen.add(payer);
    const h = await recentSignatures(payer, 100, 0);
    if (h.length < 15) continue;
    const spanH = (h[0].blockTime! - h[h.length - 1].blockTime!) / 3600;
    // 100 txs in under 3 hours looks automated; keep wallets trading at human pace.
    if (h.length === 100 && spanH < 3) continue;
    picked.push({ wallet: payer, txs: h.length, spanH: Math.round(spanH) });
    console.log("pick", payer, h.length, "txs over", spanH.toFixed(1), "h");
  }
}
writeFileSync("study/wallets.json", JSON.stringify({ sampledAt: new Date().toISOString(), method: "fee payers of recent Jupiter/PumpSwap/Meteora DLMM txs; excluded wallets with 100 txs in <3h (automated) or <15 txs", wallets: picked }, null, 1));
