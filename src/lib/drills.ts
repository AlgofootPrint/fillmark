import { runAudit, type Report } from "./audit";
import { demoConfig } from "./demo";
import { faultScope, modeScope, type Fault } from "./http";
import type { SwapAssessment } from "./tca/compute";

/**
 * Failure drills: run the real pipeline on the recorded demo wallet with one upstream deliberately broken,
 * then assert the behaviour we promise. Offline, deterministic, no API keys.
 */
export interface DrillCheck {
  label: string;
  pass: boolean;
  detail: string;
}
export interface DrillOutcome {
  id: string;
  title: string;
  fault: string;
  expected: string;
  healthy: Snapshot;
  drilled: Snapshot;
  checks: DrillCheck[];
  pass: boolean;
  focus?: { signature: string; before: string; after: string };
}
export interface Snapshot {
  ok: boolean;
  error?: string;
  swaps?: number;
  priced?: number;
  totalCostUsd?: number;
  weightedBps?: number | null;
  reconciled?: number;
  partial?: number;
  unavailable?: number;
  offPoolUsd?: number;
}

type WalletTrade = { attributes: { tx_hash: string; to_token_address: string; to_token_amount: string; from_token_address: string } };

interface DrillDef {
  id: string;
  title: string;
  fault: string;
  expected: string;
  faults?: (ctx: { healthy: Report }) => Fault[];
  priceSource?: "default";
  checks: (h: Report, d: Report | null, err: string | null) => DrillCheck[];
  focus?: (h: Report, d: Report | null) => DrillOutcome["focus"];
}

const recLabel = (r?: SwapAssessment) =>
  !r
    ? "missing"
    : r.reconciliation.status === "partial"
      ? `partial — ${r.reconciliation.note}`
      : r.reconciliation.status === "onchain"
        ? `onchain split — ${r.reconciliation.why}`
        : r.reconciliation.status;

/** The first reconciled multi-hop swap in the healthy run (for the hop/tamper drills). */
const multiHop = (h: Report) =>
  h.rows.find((r) => r.reconciliation.status === "matched" && r.reconciliation.intermediates > 0) ??
  h.rows.find((r) => r.reconciliation.status === "matched" && r.reconciliation.hops >= 2);

export const DRILLS: DrillDef[] = [
  {
    id: "index-outage",
    title: "Coingecko trade index goes down",
    fault: "Every call to /onchain/networks/solana/wallets/{wallet}/trades returns HTTP 503.",
    expected: "Costs are still measured from prices. Reconciliation shows as unavailable, never as a mismatch, and off-pool fees are not guessed.",
    faults: () => [{ kind: "coingecko", match: "/wallets/", status: 503 }],
    checks: (h, d) => [
      { label: "Report still produced", pass: Boolean(d), detail: d ? "yes" : "no report" },
      { label: "Every swap marked 'unavailable'", pass: Boolean(d && d.rows.every((r) => r.reconciliation.status === "unavailable")), detail: d ? `${d.rows.filter((r) => r.reconciliation.status === "unavailable").length}/${d.rows.length}` : "—" },
      { label: "Total cost unchanged", pass: Boolean(d && Math.abs(d.summary.totalCostUsd - h.summary.totalCostUsd) < 1e-9), detail: d ? `${d.summary.totalCostUsd.toFixed(2)} vs ${h.summary.totalCostUsd.toFixed(2)}` : "—" },
      { label: "No off-pool fee invented", pass: Boolean(d && d.summary.offPoolUsd === 0 && d.summary.reconciled === 0), detail: d ? `$${d.summary.offPoolUsd.toFixed(2)} off-pool` : "—" },
    ],
  },
  {
    id: "price-outage",
    title: "Coingecko candles unavailable",
    fault: "Every pool OHLCV call returns HTTP 503.",
    expected: "Every swap is reported as unpriced with a reason. Nothing is counted as $0 and no cost is shown.",
    faults: () => [{ kind: "coingecko", match: "/ohlcv/", status: 503 }],
    checks: (h, d) => [
      { label: "Report still produced", pass: Boolean(d), detail: d ? "yes" : "no report" },
      { label: "Zero swaps priced", pass: Boolean(d && d.summary.priced === 0), detail: d ? `${d.summary.priced}/${d.summary.swaps} priced` : "—" },
      { label: "No row carries a cost number", pass: Boolean(d && d.rows.every((r) => r.totalCostUsd === null)), detail: d ? `${d.rows.filter((r) => r.totalCostUsd !== null).length} rows with cost` : "—" },
      { label: "Every unpriced swap explains why", pass: Boolean(d && d.rows.every((r) => (r.unpricedReason ?? "").length > 0)), detail: d?.rows[0]?.unpricedReason ?? "—" },
      { label: "Bps headline withheld", pass: Boolean(d && d.summary.weightedBps === null), detail: String(d?.summary.weightedBps) },
    ],
  },
  {
    id: "missing-hop",
    title: "Index is missing one hop of a route",
    fault: "For one multi-hop swap, the final hop is deleted from Coingecko's trade index response.",
    expected:
      "That swap leaves the Coingecko-verified split and is split from its own onchain transfers instead, labelled as such. Its off-pool figure is only what the transaction shows going to third parties. Nothing else changes, and no negative fee is reported.",
    faults: ({ healthy }) => {
      const target = multiHop(healthy);
      return [
        {
          kind: "coingecko",
          match: "/wallets/",
          rewrite: (body) => {
            const b = body as { data: WalletTrade[] };
            if (!target) return b;
            // Delete the hop that delivers the bought token: the intermediate token is then left dangling.
            const hops = b.data.filter((t) => t.attributes.tx_hash === target.signature);
            const last = hops.find((t) => t.attributes.to_token_address === target.bought.mint && t.attributes.from_token_address !== target.sold.mint) ?? hops[hops.length - 1];
            b.data = b.data.filter((t) => t !== last);
            return b;
          },
        },
      ];
    },
    checks: (h, d) => {
      const t = multiHop(h);
      const after = d?.rows.find((r) => r.signature === t?.signature);
      const others = d ? d.rows.filter((r) => r.signature !== t?.signature) : [];
      const othersSame = others.every((r) => r.reconciliation.status === h.rows.find((x) => x.signature === r.signature)?.reconciliation.status);
      return [
        {
          label: "Target swap falls back for the right reason (route can't be closed)",
          pass:
            (after?.reconciliation.status === "onchain" && /missing from Coingecko's index|do not cover both legs/.test(after.reconciliation.why)) ||
            (after?.reconciliation.status === "partial" && /missing from Coingecko's index|do not cover both legs/.test(after.reconciliation.note)),
          detail: recLabel(after),
        },
        {
          label: "Fallback off-pool is only the visible transfers",
          pass: after?.reconciliation.status !== "onchain" || Math.abs(after.reconciliation.offPoolUsd - (after.appFeeUsd ?? NaN)) < 1e-9,
          detail: after?.reconciliation.status === "onchain" ? `$${after.reconciliation.offPoolUsd.toFixed(4)} = fee transfers` : "n/a",
        },
        { label: "Dropped from the Coingecko-verified count", pass: Boolean(d && d.summary.reconciled === h.summary.reconciled - 1), detail: d ? `${d.summary.reconciled} vs ${h.summary.reconciled}` : "—" },
        { label: "No negative off-pool fee anywhere", pass: Boolean(d && d.rows.every((r) => r.reconciliation.status !== "matched" || r.reconciliation.offPoolUsd > -0.01 * (r.sold.valueUsd ?? 0))), detail: "checked all matched rows" },
        { label: "Every other swap unchanged", pass: Boolean(d) && othersSame, detail: `${others.length} other swaps compared` },
      ];
    },
    focus: (h, d) => {
      const t = multiHop(h);
      if (!t) return undefined;
      return { signature: t.signature, before: recLabel(t), after: recLabel(d?.rows.find((r) => r.signature === t.signature)) };
    },
  },
  {
    id: "tampered-index",
    title: "Index amounts tampered with",
    fault: "One indexed trade's output amount is inflated by 20% in the Coingecko response.",
    expected: "The mismatch exceeds anything a fee could explain, so the swap is refused as 'partial' instead of producing a fake fee or rebate.",
    faults: ({ healthy }) => {
      const target = multiHop(healthy);
      return [
        {
          kind: "coingecko",
          match: "/wallets/",
          rewrite: (body) => {
            const b = body as { data: WalletTrade[] };
            const hop = b.data.find((t) => t.attributes.tx_hash === target?.signature && t.attributes.to_token_address === target?.bought.mint);
            if (hop) hop.attributes.to_token_amount = String(Number(hop.attributes.to_token_amount) * 1.2);
            return b;
          },
        },
      ];
    },
    checks: (h, d) => {
      const t = multiHop(h);
      const after = d?.rows.find((r) => r.signature === t?.signature);
      return [
        { label: "Tampered swap refused (partial)", pass: after?.reconciliation.status === "partial", detail: recLabel(after) },
        { label: "Its market cost is unchanged (prices, not the index, set cost)", pass: Boolean(after && t && after.totalCostUsd === t.totalCostUsd), detail: `${after?.totalCostUsd?.toFixed(4)} vs ${t?.totalCostUsd?.toFixed(4)}` },
      ];
    },
    focus: (h, d) => {
      const t = multiHop(h);
      if (!t) return undefined;
      return { signature: t.signature, before: recLabel(t), after: recLabel(d?.rows.find((r) => r.signature === t.signature)) };
    },
  },
  {
    id: "stale-market",
    title: "Market data goes stale",
    fault: "Coingecko's candle feed freezes: the newest candle it returns is two hours older than the earliest swap.",
    expected: "No swap is priced against an old price. Each one says how stale its last price was.",
    faults: ({ healthy }) => {
      const frozenAt = Math.floor((Math.min(...healthy.rows.map((r) => r.blockTime)) - 7200) / 60) * 60;
      return [
        {
          kind: "coingecko",
          match: "/ohlcv/",
          rewrite: (body) => {
            const b = body as { data?: { attributes?: { ohlcv_list?: number[][] } } };
            const list = b.data?.attributes?.ohlcv_list;
            if (list?.length) b.data!.attributes!.ohlcv_list = [[frozenAt, ...list[0].slice(1)]];
            return b;
          },
        },
      ];
    },
    checks: (h, d) => [
      { label: "Zero swaps priced", pass: Boolean(d && d.summary.priced === 0), detail: d ? `${d.summary.priced}/${d.summary.swaps}` : "—" },
      { label: "Reasons state the staleness", pass: Boolean(d && d.rows.every((r) => /min before this swap/.test(r.unpricedReason ?? ""))), detail: d?.rows[0]?.unpricedReason ?? "—" },
    ],
  },
  {
    id: "solana-outage",
    title: "Solana RPC unavailable",
    fault: "The Solana RPC refuses getSignaturesForAddress.",
    expected: "The audit stops with a clear error. No partial report is shown as if it were complete.",
    faults: () => [{ kind: "rpc", match: "getSignaturesForAddress", status: 503 }],
    checks: (h, d, err) => [
      { label: "No report produced", pass: d === null, detail: d ? "report produced" : "none" },
      { label: "Explicit error surfaced", pass: Boolean(err && /unavailable|failed/i.test(err)), detail: err ?? "—" },
    ],
  },
  {
    id: "default-pool",
    title: "Upstream audit: trust Coingecko's default pool",
    fault: "Price with Coingecko token OHLCV, which lets Coingecko pick each token's 'most liquid pool' (ranked by reported reserve).",
    expected:
      "Fewer swaps can be priced. We observed Coingecko picking a MONERO/SOL pool reporting about $1.9B of reserve for SOL, with candles up to two hours apart. Slipmark ranks pools by 24h volume instead.",
    priceSource: "default",
    checks: (h, d) => [
      { label: "Report produced", pass: Boolean(d), detail: d ? "yes" : "no" },
      {
        label: "Default pool prices fewer swaps than volume-ranked pools",
        pass: Boolean(d && d.summary.priced < h.summary.priced),
        detail: d ? `${d.summary.priced}/${d.summary.swaps} vs ${h.summary.priced}/${h.summary.swaps}` : "—",
      },
    ],
  },
];

const snap = (r: Report | null, err: string | null): Snapshot =>
  r
    ? {
        ok: true,
        swaps: r.summary.swaps,
        priced: r.summary.priced,
        totalCostUsd: r.summary.totalCostUsd,
        weightedBps: r.summary.weightedBps,
        reconciled: r.summary.reconciled,
        partial: r.rows.filter((x) => x.reconciliation.status === "partial").length,
        unavailable: r.rows.filter((x) => x.reconciliation.status === "unavailable").length,
        offPoolUsd: r.summary.offPoolUsd,
      }
    : { ok: false, error: err ?? "unknown" };

async function demoRun(faults: Fault[], priceSource?: "default"): Promise<{ report: Report | null; error: string | null }> {
  const cfg = demoConfig();
  if (!cfg) return { report: null, error: "No recorded demo bundled" };
  let report: Report | null = null;
  let error: string | null = null;
  await modeScope.run("replay", () =>
    faultScope.run(faults, async () => {
      for await (const ev of runAudit({ wallet: cfg.wallet, maxTx: cfg.maxTx, asOf: cfg.asOf, priceSource })) {
        if (ev.type === "result") report = ev.report;
        if (ev.type === "error") error = ev.message;
      }
    }),
  );
  return { report, error };
}

let healthyCache: Promise<{ report: Report | null; error: string | null }> | null = null;
export const healthyRun = () => (healthyCache ??= demoRun([]));

export async function runDrill(id: string): Promise<DrillOutcome | null> {
  const def = DRILLS.find((d) => d.id === id);
  if (!def) return null;
  const healthy = await healthyRun();
  if (!healthy.report) throw new Error(healthy.error ?? "Healthy demo run failed");
  const faults = def.faults ? def.faults({ healthy: healthy.report }) : [];
  // Note: the default-pool drill needs live access (its candles are not in the demo recording) unless recorded.
  const drilled = await demoRun(faults, def.priceSource);
  const checks = def.checks(healthy.report, drilled.report, drilled.error);
  return {
    id: def.id,
    title: def.title,
    fault: def.fault,
    expected: def.expected,
    healthy: snap(healthy.report, null),
    drilled: snap(drilled.report, drilled.error),
    checks,
    pass: checks.every((c) => c.pass),
    focus: def.focus?.(healthy.report, drilled.report),
  };
}
