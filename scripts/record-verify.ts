/** Records /api/verify inputs for demo swaps so the verify-vs-report parity test runs offline. */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
if (existsSync(".env.local"))
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
process.env.SLIPMARK_MODE = "record";
const { verifySwap } = await import("../src/lib/verify");
const demo = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
const sigs = process.argv.slice(2);
for (const sig of sigs) {
  const r = await verifySwap(sig, demo.wallet);
  console.log(sig.slice(0, 8), r.status, (r.body as { result?: { appFeeUsd?: number } }).result?.appFeeUsd);
}
writeFileSync("fixtures/verify-sigs.json", JSON.stringify(sigs));
