import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Record/replay layer for upstream HTTP (Coingecko + Solana RPC).
 * - SLIPMARK_MODE=record  → live call, response saved to fixtures/<kind>/<hash>.json
 * - SLIPMARK_MODE=replay  → served only from fixtures (no network, no keys); a miss is an explicit error
 * - SLIPMARK_MODE=live    → live call
 * - unset                 → live if a Coingecko key is configured, otherwise replay (never pretend to be live)
 * Secrets never enter the fixture key or file: the hash covers request path/query and body only.
 */
export type Mode = "live" | "record" | "replay";

/** Per-request override (e.g. the bundled demo always replays), without touching global env. */
export const modeScope = new AsyncLocalStorage<Mode>();

export const mode = (): Mode => {
  const scoped = modeScope.getStore();
  if (scoped) return scoped;
  const m = process.env.SLIPMARK_MODE;
  if (m === "record" || m === "replay" || m === "live") return m;
  return process.env.COINGECKO_API_KEY?.trim() ? "live" : "replay";
};

/**
 * Fault injection for failure drills. A fault matches requests by kind + URL substring and either
 * fails them (HTTP status) or rewrites the response body. Scoped per request, never global.
 */
export interface Fault {
  kind: "coingecko" | "rpc" | "jupiter";
  match: string;
  status?: number;
  rewrite?: (body: unknown) => unknown;
}
export const faultScope = new AsyncLocalStorage<Fault[]>();

const FIXTURE_DIR = path.join(process.cwd(), "fixtures");

export class ReplayMiss extends Error {}

function fixturePath(kind: string, key: string) {
  const h = createHash("sha256").update(key).digest("hex").slice(0, 24);
  return path.join(FIXTURE_DIR, kind, `${h}.json`);
}

export async function fetchJson<T>(
  kind: "coingecko" | "rpc" | "jupiter",
  url: string,
  init: RequestInit & { fixtureKey?: string } = {},
): Promise<{ status: number; body: T }> {
  const key = init.fixtureKey ?? `${init.method ?? "GET"} ${url} ${typeof init.body === "string" ? init.body : ""}`;
  const file = fixturePath(kind, key);
  const faults = (faultScope.getStore() ?? []).filter((f) => f.kind === kind && key.includes(f.match));
  const failing = faults.find((f) => f.status);
  if (failing) return { status: failing.status!, body: { error: "Injected fault (failure drill)" } as T };
  const rewrite = (r: { status: number; body: T }) => {
    let body: unknown = r.body;
    for (const f of faults) if (f.rewrite) body = f.rewrite(structuredClone(body));
    return { status: r.status, body: body as T };
  };
  const m = mode();
  if (m === "replay") {
    if (!existsSync(file)) throw new ReplayMiss(`No recorded ${kind} response for this request`);
    const rec = JSON.parse(readFileSync(file, "utf8"));
    return rewrite({ status: rec.status, body: rec.body });
  }
  const { fixtureKey: _omit, ...reqInit } = init;
  void _omit;
  const res = await fetch(url, { ...reqInit, cache: "no-store" });
  const text = await res.text();
  let body: T;
  try {
    body = JSON.parse(text) as T;
  } catch {
    body = { error: text.slice(0, 200) } as T;
  }
  if (m === "record" && res.status === 200) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ key, recordedAt: new Date().toISOString(), status: res.status, body }));
  }
  return rewrite({ status: res.status, body });
}
