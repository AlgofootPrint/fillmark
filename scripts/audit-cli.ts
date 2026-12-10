import { readFileSync, existsSync } from "node:fs";
// Load .env.local without printing it.
if (existsSync(".env.local")) for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const { runAudit } = await import("../src/lib/audit");
const [wallet, maxTx = "60", asOf] = process.argv.slice(2);
for await (const ev of runAudit({ wallet, maxTx: Number(maxTx), asOf: asOf ? Number(asOf) : undefined })) {
  if (ev.type === "result") {
    const { summary: s, rows, notes, calls } = ev.report;
    console.log(JSON.stringify({ ...s, byToken: s.byToken.slice(0, 5) }, null, 1));
    for (const r of rows.slice(0, 12)) console.log(r.side.padEnd(4), r.sold.symbol, r.sold.amount.toPrecision(4), "->", r.bought.symbol, r.bought.amount.toPrecision(4), "$" + (r.sold.valueUsd ?? NaN).toFixed(2), "cost", (r.totalCostBps ?? NaN).toFixed(1) + "bps", r.reconciliation.status, r.reconciliation.status === "matched" ? `off=${r.reconciliation.offPoolUsd.toFixed(2)} in=${r.reconciliation.inPoolUsd.toFixed(2)}` : "", r.unpricedReason ?? "", r.sandwich ? "SANDWICH" : "");
    console.log(notes, calls);
  } else if (ev.type === "error") console.log("ERROR", ev);
  else if (ev.type === "stage") console.log("..", ev.detail);
}
