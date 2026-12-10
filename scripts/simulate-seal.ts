/**
 * Proves a seal transaction is valid on mainnet without anyone's signature: builds the seal for the recorded demo
 * report and runs simulateTransaction (sigVerify off, fresh blockhash). Prints the program logs.
 */
import { readFileSync } from "node:fs";
const { runAudit } = await import("../src/lib/audit");
const { modeScope } = await import("../src/lib/http");
const { buildSealTx, memoText, payloadOf, serializeUnsigned } = await import("../src/lib/seal");
const { simulateUnsigned } = await import("../src/lib/solana/rpc");
const cfg = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
let memo = "";
await modeScope.run("replay", async () => {
  for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf })) if (ev.type === "result") memo = memoText(payloadOf(ev.report));
});
const tx = buildSealTx(cfg.wallet, memo, "11111111111111111111111111111111");
process.env.FILLMARK_MODE = "live";
const sim = await simulateUnsigned(serializeUnsigned(tx));
console.log(JSON.stringify({ memo, err: sim.value.err, unitsConsumed: sim.value.unitsConsumed, logs: sim.value.logs }, null, 1));
