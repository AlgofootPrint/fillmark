import { ACTION_HEADERS } from "@/lib/actions";

export const dynamic = "force-static";

/** Maps the shareable /audit URL to its Solana Action, so links to /audit unfurl as a Blink. */
export function GET() {
  return Response.json({ rules: [{ pathPattern: "/audit", apiPath: "/api/actions/audit" }, { pathPattern: "/seal", apiPath: "/api/actions/seal" }] }, { headers: ACTION_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}
