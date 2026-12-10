import { DRILLS, runDrill } from "@/lib/drills";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET /api/drills → list; GET /api/drills?id=<id> → run one drill against the recorded demo, offline. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json(DRILLS.map(({ id, title, fault, expected }) => ({ id, title, fault, expected })));
  try {
    const out = await runDrill(id);
    if (!out) return Response.json({ error: "Unknown drill" }, { status: 404 });
    return Response.json(out, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
