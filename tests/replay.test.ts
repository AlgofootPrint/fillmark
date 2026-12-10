import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runAudit } from "../src/lib/audit";
import { modeScope } from "../src/lib/http";

describe("deterministic replay", () => {
  it("re-running the recorded demo offline reproduces the recorded summary exactly", async () => {
    const cfg = JSON.parse(readFileSync("fixtures/demo.json", "utf8"));
    const expected = JSON.parse(readFileSync("fixtures/demo-expected.json", "utf8"));
    let got: unknown = null;
    await modeScope.run("replay", async () => {
      for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf })) if (ev.type === "result") got = ev.report.summary;
    });
    expect(got).toEqual(expected);
  }, 60_000);
});
