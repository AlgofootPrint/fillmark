import { readFileSync } from "node:fs";
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && m[2].trim()) process.env[m[1]] = m[2].trim(); }
process.env.SLIPMARK_MODE = "live";
const { runAudit } = await import("../src/lib/audit");
const { tokenTradesAround } = await import("../src/lib/coingecko/client");
for await (const ev of runAudit({ wallet: process.argv[2], maxTx: 60 })) {
  if (ev.type === "error") console.log(ev);
  if (ev.type !== "result") continue;
  const s = ev.report.summary;
  console.log({ total: s.totalCostUsd, decomposed: s.decomposed, of: s.priced, drift: s.driftUsd, exec: s.executionUsd, appFee: s.appFeeUsd, inPool: s.inPoolUsd2, feeCheck: s.feeCheck });
  console.log(s.byApp);
  for (const r of ev.report.rows.slice(0, 8)) console.log(r.side, r.sold.symbol, "->", r.bought.symbol, "$" + r.sold.valueUsd?.toFixed(2), "mkt", r.marketCostUsd?.toFixed(2), "exec", r.executionUsd?.toFixed(2), "drift", r.driftUsd?.toFixed(2), "fee", r.appFeeUsd?.toFixed(2), "mark", r.blockMark ? `${r.blockMark.ageSec}s blk${r.blockMark.block}` : "none", r.app.name);
  // block_number vs slot check
  const r0 = ev.report.rows.find((r) => r.blockMark);
  if (r0) {
    const token = r0.side === "sell" ? r0.sold.mint : r0.bought.mint;
    const own = (await tokenTradesAround(token, r0.blockTime)).map((t) => t.attributes).find((t) => t.tx_hash === r0.signature);
    console.log("own trade block_number", own?.block_number, "markBlock", r0.blockMark?.block);
  }
}
