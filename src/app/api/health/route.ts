import { mode } from "@/lib/http";
import { rpcUrl } from "@/lib/solana/rpc";
import { demoConfig } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function timed(fn: () => Promise<Response>) {
  const t0 = Date.now();
  try {
    const r = await fn();
    return { ok: r.ok, status: r.status, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: (e as Error).message };
  }
}

/** Upstream status and current data mode — no secrets, no provider URLs. */
export async function GET() {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const plan = process.env.COINGECKO_PLAN === "demo" ? "demo" : "pro";
  const [coingecko, solana] = await Promise.all([
    key
      ? timed(() =>
          fetch(plan === "demo" ? "https://api.coingecko.com/api/v3/ping" : "https://pro-api.coingecko.com/api/v3/ping", {
            headers: plan === "demo" ? { "x-cg-demo-api-key": key } : { "x-cg-pro-api-key": key },
            cache: "no-store",
          }),
        )
      : Promise.resolve({ ok: false, status: 0, ms: 0, error: "No key configured — recorded replay only" }),
    timed(() =>
      fetch(rpcUrl(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot" }), cache: "no-store" }),
    ),
  ]);
  const demo = demoConfig();
  return Response.json(
    {
      mode: mode(),
      coingecko,
      solana: { ...solana, provider: process.env.SOLANA_RPC_URL ? "custom" : "publicnode" },
      demo: demo ? { wallet: demo.wallet, asOf: demo.asOf, recordedAt: demo.recordedAt } : null,
      checkedAt: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
