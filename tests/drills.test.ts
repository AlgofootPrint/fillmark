import { describe, expect, it } from "vitest";
import { DRILLS, runDrill } from "../src/lib/drills";

describe("failure drills (recorded demo wallet, offline)", () => {
  for (const d of DRILLS) {
    it(`${d.id}: ${d.title}`, async () => {
      const out = await runDrill(d.id);
      expect(out).not.toBeNull();
      for (const c of out!.checks) expect.soft(c.pass, `${c.label} — ${c.detail}`).toBe(true);
    }, 60_000);
  }
});
