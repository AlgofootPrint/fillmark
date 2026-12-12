/**
 * Proves a seal transaction is valid on mainnet without anyone's signature: builds the attested seal for the recorded
 * demo report and runs simulateTransaction (sigVerify off, fresh blockhash). Prints the program logs.
 * Needs SLIPMARK_ATTESTOR_SECRET (read from .env.local if present).
 */
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const raw of readFileSync(".env.local", "utf8").split("\n")) {
    const m = raw.trim().match(/^([A-Z_]+)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const { runAudit } = await import("../src/lib/audit");
const { modeScope } = await import("../src/lib/http");
const { buildSealTx, memoText, payloadOf, serializeUnsigned, parseMemo } = await import("../src/lib/seal");
const { simulateUnsigned } = await import("../src/lib/solana/rpc");

const cfg = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
let memo = "";
await modeScope.run("replay", async () => {
  for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf })) if (ev.type === "result") memo = memoText(payloadOf(ev.report));
});
const tx = buildSealTx(cfg.wallet, memo, "11111111111111111111111111111111");
process.env.SLIPMARK_MODE = "live";
const sim = await simulateUnsigned(serializeUnsigned(tx));
const parsed = parseMemo(memo);
console.log(JSON.stringify({ memo, attested: parsed?.attested, digestValid: parsed?.digestValid, err: sim.value.err, unitsConsumed: sim.value.unitsConsumed, logs: sim.value.logs }, null, 1));
