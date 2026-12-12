import { describe, expect, it } from "vitest";
import { GET, POST } from "../src/app/api/actions/audit/route";

describe("Solana Action (Blink): Audit my fills", () => {
  it("GET returns spec-compliant metadata with CORS and action headers", async () => {
    const res = await GET(new Request("https://slipmark.app/api/actions/audit"));
    const j = await res.json();
    expect(j.type).toBe("action");
    expect(j.links.actions[0].href).toBe("/api/actions/audit");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("x-blockchain-ids")).toContain("solana:");
  });
  it("POST with a wallet returns an external link to that wallet's report — no transaction to sign", async () => {
    const res = await POST(new Request("https://slipmark.app/api/actions/audit", { method: "POST", body: JSON.stringify({ account: "2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9" }) }));
    const j = await res.json();
    expect(j.type).toBe("external-link");
    expect(j.externalLink).toBe("https://slipmark.app/report?wallet=2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9");
    expect(j.transaction).toBeUndefined();
  });
  it("POST without a valid account is rejected", async () => {
    const res = await POST(new Request("https://slipmark.app/api/actions/audit", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });
});
