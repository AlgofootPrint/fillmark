/**
 * Small in-memory sliding-window limiter per client IP. Protects the Coingecko quota on endpoints that start
 * live audits. Per instance (serverless instances don't share it) — a guard rail, not a billing system.
 */
const hits = new Map<string, number[]>();

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/** Returns seconds to wait if over the limit, else 0 (and records the hit). */
export function limited(key: string, max: number, windowSec = 60): number {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowSec * 1000);
  if (list.length >= max) return Math.ceil((windowSec * 1000 - (now - list[0])) / 1000);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return 0;
}

export function tooMany(retry: number, headers: Record<string, string> = {}) {
  return Response.json({ error: `Too many requests — try again in ${retry}s.`, message: `Too many requests — try again in ${retry}s.` }, { status: 429, headers: { ...headers, "retry-after": String(retry) } });
}
