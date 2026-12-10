/** Re-record the bundled demo (needs COINGECKO_API_KEY). Records both price sources so every drill replays offline. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
if (existsSync(".env.local"))
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
process.env.FILLMARK_MODE = "record";
const { runAudit } = await import("../src/lib/audit");
const prev = existsSync("fixtures/demo.json") ? JSON.parse(readFileSync("fixtures/demo.json", "utf8")) : null;
const wallet = process.argv[2] ?? prev?.wallet;
const asOf = Number(process.argv[3] ?? prev?.asOf ?? Math.floor(Date.now() / 1000));
const maxTx = prev?.maxTx ?? 120;
let summary: unknown = null;
for (const priceSource of ["volume", "default"] as const) {
  for await (const ev of runAudit({ wallet, maxTx, asOf, priceSource })) {
    if (ev.type === "error") throw new Error(ev.message);
    if (ev.type === "result" && priceSource === "volume") summary = ev.report.summary;
  }
}
writeFileSync("fixtures/demo.json", JSON.stringify({ wallet, asOf, maxTx, recordedAt: prev?.recordedAt ?? new Date().toISOString() }));
writeFileSync("fixtures/demo-expected.json", JSON.stringify(summary, null, 1));
console.log("recorded demo", wallet, "asOf", asOf);
