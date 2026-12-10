import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runAudit } from "../src/lib/audit";
import { verifySwap } from "../src/lib/verify";
import { modeScope } from "../src/lib/http";

/** The public recompute endpoint must agree with the report for the same swap (offline, recorded inputs). */
describe("/api/verify parity with the report", () => {
  it("app fee, execution, drift and total cost match the report row", async () => {
    const cfg = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
    const sigs: string[] = JSON.parse(readFileSync("fixtures/verify-sigs.json", "utf8"));
    await modeScope.run("replay", async () => {
      let rows: Map<string, Record<string, unknown>> = new Map();
      for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf })) {
        if (ev.type === "result") rows = new Map(ev.report.rows.map((r) => [r.signature, r as unknown as Record<string, unknown>]));
      }
      for (const sig of sigs) {
        const v = await verifySwap(sig, cfg.wallet);
        expect(v.status).toBe(200);
        const got = (v.body as unknown as { result: Record<string, number | null> }).result;
        const want = rows.get(sig)!;
        for (const k of ["appFeeUsd", "executionUsd", "driftUsd", "totalCostUsd"]) {
          expect(got[k], `${sig.slice(0, 8)} ${k}`).not.toBeNull();
          expect(got[k] as number).toBeCloseTo(want[k] as number, 6);
        }
      }
    });
  }, 60_000);
});
