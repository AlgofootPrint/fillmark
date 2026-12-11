import { verifySwap } from "@/lib/verify";
import { ReplayMiss } from "@/lib/http";
import { clientIp, limited, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/verify?sig=<tx signature>&wallet=<address> — recompute one swap live with every input attached. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const wait = limited(`verify:${clientIp(req)}`, 20);
  if (wait) return tooMany(wait);
  try {
    const { status, body } = await verifySwap(url.searchParams.get("sig") ?? "", url.searchParams.get("wallet") ?? "");
    return Response.json(body, { status, headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ReplayMiss)
      return Response.json({ error: "Live verification needs a Coingecko API key on the server; this deployment is running on recorded data only." }, { status: 503 });
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
