import { ACTION_HEADERS } from "@/lib/actions";
import { isWallet } from "@/lib/audit";
import { buildSealTx, memoText, payloadOf, reportFor, serializeUnsigned } from "@/lib/seal";
import { latestBlockhash } from "@/lib/solana/rpc";
import { clientIp, limited, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Solana Action: audit the connected wallet, then return a Memo transaction that seals its execution score onchain. */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json(
    {
      type: "action",
      icon: `${origin}/og.png`,
      title: "Seal your execution score on Solana",
      description:
        "Slipmark audits your wallet's recent swaps against Coingecko prices, then your wallet signs a Memo recording the cost and a digest of the report. Moves no funds; costs one network fee.",
      label: "Seal my score",
      links: { actions: [{ type: "transaction", label: "Seal my score", href: "/api/actions/seal" }] },
    },
    { headers: ACTION_HEADERS },
  );
}

export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const wait = limited(`blink-seal:${clientIp(req)}`, 5);
  if (wait) return tooMany(wait, ACTION_HEADERS);
  let account = "";
  try {
    account = String(((await req.json()) as { account?: string }).account ?? "");
  } catch {
    /* validated below */
  }
  if (!isWallet(account)) return Response.json({ message: "Connect a Solana wallet first." }, { status: 400, headers: ACTION_HEADERS });
  try {
    // Fast path for Blink clients: a cached report if the wallet was just audited, else a small recent window.
    const report = await reportFor(account, 15, true);
    const memo = memoText(payloadOf(report));
    const tx = buildSealTx(account, memo, await latestBlockhash());
    return Response.json(
      {
        type: "transaction",
        transaction: serializeUnsigned(tx),
        message: `Sealing ${report.summary.priced} swaps: ${Math.round(report.summary.weightedBps ?? 0)} bps execution cost. View it at ${origin}/seal/<signature>.`,
      },
      { headers: ACTION_HEADERS },
    );
  } catch (e) {
    return Response.json({ message: (e as Error).message }, { status: 502, headers: ACTION_HEADERS });
  }
}

export async function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}
