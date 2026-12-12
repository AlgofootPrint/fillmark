import { isWallet } from "@/lib/audit";
import { buildSealTx, digestOf, memoText, payloadOf, reportFor, serializeUnsigned } from "@/lib/seal";
import { latestBlockhash } from "@/lib/solana/rpc";
import { clientIp, limited, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** POST { wallet } → an unsigned Memo transaction sealing that wallet's Slipmark headline. The wallet signs it. */
export async function POST(req: Request) {
  const wait = limited(`seal:${clientIp(req)}`, 5);
  if (wait) return tooMany(wait);
  let wallet = "";
  try {
    wallet = String(((await req.json()) as { wallet?: string }).wallet ?? "");
  } catch {
    /* validated below */
  }
  if (!isWallet(wallet)) return Response.json({ error: "Invalid wallet address" }, { status: 400 });
  try {
    const report = await reportFor(wallet);
    const payload = payloadOf(report);
    const memo = memoText(payload);
    const tx = buildSealTx(wallet, memo, await latestBlockhash());
    return Response.json({ transaction: serializeUnsigned(tx), memo, digest: digestOf(payload), payload });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
