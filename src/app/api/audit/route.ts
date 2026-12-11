import { runAudit } from "@/lib/audit";
import { demoConfig } from "@/lib/demo";
import { modeScope } from "@/lib/http";
import { rememberReport } from "@/lib/seal";
import { clientIp, limited, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Streams audit progress and the final report as NDJSON. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const demo = url.searchParams.get("demo") === "1";
  const cfg = demo ? demoConfig() : null;
  if (demo && !cfg) {
    return Response.json({ type: "error", code: "no-demo", message: "No recorded demo is bundled with this deployment." }, { status: 404 });
  }
  if (!cfg) {
    const wait = limited(`audit:${clientIp(req)}`, 10);
    if (wait) return tooMany(wait);
  }
  const wallet = cfg?.wallet ?? url.searchParams.get("wallet") ?? "";
  const maxTx = cfg?.maxTx ?? Number(url.searchParams.get("max") ?? 120);
  const asOf = cfg?.asOf;

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        const run = async () => {
          for await (const ev of runAudit({ wallet, maxTx, asOf })) {
            if (ev.type === "result" && ev.report.mode === "live") rememberReport(ev.report);
            send(ev);
          }
        };
        // The bundled demo is always served from recorded fixtures (unless we are re-recording it).
        if (cfg && process.env.FILLMARK_MODE !== "record") await modeScope.run("replay", run);
        else await run();
      } catch (e) {
        send({ type: "error", code: "upstream", message: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
