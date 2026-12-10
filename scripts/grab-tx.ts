import { writeFileSync } from "node:fs";
import { getTransaction, recentSignatures } from "../src/lib/solana/rpc";
const [wallet, n = "40"] = process.argv.slice(2);
const sigs = await recentSignatures(wallet, Number(n), 0);
for (const s of sigs) {
  const tx = await getTransaction(s.signature);
  writeFileSync(`tests/fixtures/tx/${s.signature}.json`, JSON.stringify({ wallet, tx }));
}
console.log("saved", sigs.length);
