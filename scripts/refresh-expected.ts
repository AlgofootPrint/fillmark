/** Recompute the demo's expected summary from the recorded fixtures (offline), after a method change. */
import { readFileSync, writeFileSync } from "node:fs";
const { runAudit } = await import("../src/lib/audit");
const { modeScope } = await import("../src/lib/http");
const cfg = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
await modeScope.run("replay", async () => {
  for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf })) {
    if (ev.type === "result") {
      writeFileSync("fixtures/demo-expected.json", JSON.stringify(ev.report.summary, null, 1));
      const s = ev.report.summary;
      console.log({ total: s.totalCostUsd, drift: s.driftUsd, exec: s.executionUsd, appFee: s.appFeeUsd, feeCheck: s.feeCheck });
    }
  }
});
