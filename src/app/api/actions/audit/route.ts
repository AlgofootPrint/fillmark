import { ACTION_HEADERS } from "@/lib/actions";
import { isWallet } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Solana Action: "Audit my fills". Shared as a Blink, it reads the viewer's connected wallet address
 * (no signature, no transaction) and opens that wallet's Fillmark report.
 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json(
    {
      type: "action",
      icon: `${origin}/og.png`,
      title: "Fillmark — what did your swaps really cost?",
      description:
        "Every swap your wallet made, measured against the Coingecko price the minute before it ran, and reconciled with Coingecko's trade index. Read-only: no signature, no transaction.",
      label: "Audit my fills",
      links: { actions: [{ type: "post", label: "Audit my fills", href: "/api/actions/audit" }] },
    },
    { headers: ACTION_HEADERS },
  );
}

export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  let account = "";
  try {
    account = String(((await req.json()) as { account?: string }).account ?? "");
  } catch {
    /* fall through to validation */
  }
  if (!isWallet(account)) {
    return Response.json({ message: "Connect a Solana wallet to audit it." }, { status: 400, headers: ACTION_HEADERS });
  }
  return Response.json(
    { type: "external-link", externalLink: `${origin}/report?wallet=${account}`, message: "Opening your execution report on Fillmark." },
    { headers: ACTION_HEADERS },
  );
}

export async function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}
