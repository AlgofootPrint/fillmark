import Link from "next/link";
import { appIndex } from "@/lib/evidence";
import { compactUsd, short } from "@/lib/format";
import { APPS } from "@/lib/apps";
import { StackMeter } from "@/components/Meter";

export const metadata = {
  title: "What Solana trading apps really cost — Fillmark",
  description: "Measured, not advertised: app fees, in-pool execution and network cost per Solana trading app, from real swaps and Coingecko data.",
};
export const dynamic = "force-dynamic";

const fmt = (x: number | null) => (x === null ? "—" : `${Math.round(x)} bps`);

export default function AppsPage() {
  const idx = appIndex();
  if (!idx) {
    return (
      <div className="wrap" style={{ padding: "72px 0" }}>
        <div className="eyebrow">App cost index</div>
        <h1 className="display" style={{ fontSize: 48 }}>No index bundled with this build.</h1>
        <p className="muted">Run <code>npm run app-index</code> with a Coingecko key to generate study/app-index.json.</p>
      </div>
    );
  }
  const apps = idx.apps.filter((a) => a.priced >= 10);
  const missing = idx.apps.filter((a) => a.priced < 10);
  // "Never reached a pool" is Coingecko-confirmed (reconciled swaps): it catches fees a wallet transfer can't show.
  // Rank by it where at least 10 swaps reconcile; otherwise by the fees visible as wallet transfers.
  const confirmed = (a: (typeof apps)[number]) => ((a.reconciled ?? 0) >= 10 && a.offPoolBps !== null && a.offPoolBps !== undefined ? a.offPoolBps : null);
  const rankKey = (a: (typeof apps)[number]) => confirmed(a) ?? 1e6 + (a.appFeeBps.median ?? 1e5); // unconfirmed rows sort after confirmed ones
  const ranked = [...apps].sort((a, b) => rankKey(a) - rankKey(b));
  const ownWallets = (id: string) => new Set(APPS.find((x) => x.id === id)?.feeWallets ?? []);
  const labelledFees = apps.filter((a) => a.source && (a.appFeeBps.median ?? 0) >= 10).map((a) => a.appFeeBps.median ?? 0);
  const inProgram = apps.filter((a) => a.source && (a.appFeeBps.median ?? 0) < 10).map((a) => a.name);
  const labelledOff = apps.filter((a) => a.source).map(confirmed).filter((x): x is number => x !== null);
  const scaleMax = Math.max(200, ...ranked.map((a) => Math.max(a.appFeeBps.median ?? 0, confirmed(a) ?? 0))) * 1.1;
  const total = idx.apps.reduce((s, a) => s + a.priced, 0);
  const baseline = apps.find((a) => a.id === "none");

  return (
    <div className="wrap">
      <section className="section-head dotgrid" style={{ paddingTop: 56 }}>
        <div>
          <div className="eyebrow">App cost index · {new Date(idx.finishedAt).toUTCString().slice(5, 22)} UTC</div>
          <h1 className="display" style={{ fontSize: "clamp(40px,5.5vw,68px)", lineHeight: 1, margin: "10px 0 0" }}>
            What Solana trading apps really cost.
          </h1>
        </div>
        <p>
          Measured, not advertised. {total} recent real swaps, each measured the same way. <strong>Fees you can see</strong> are the lamports the
          trader&apos;s wallet sent to someone other than the market inside the swap
          {labelledFees.length > 0 && `: ${Math.round(Math.min(...labelledFees))}–${Math.round(Math.max(...labelledFees))} bps at the median for labelled apps`}
          {inProgram.length > 0 && ` (${inProgram.join(", ")} : its fee does not appear as a wallet transfer)`}.{" "}
          <strong>Never reached a pool</strong> is what Coingecko&apos;s own trade index confirms left the wallet but never hit the market
          {labelledOff.length > 0 && `: ${Math.round(Math.min(...labelledOff))}–${Math.round(Math.max(...labelledOff))} bps`}. It also catches fees taken
          inside a router or from the output, and token transfer taxes.
        </p>
      </section>

      <section className="panel bracket" style={{ marginBottom: 16, padding: 0 }}>
        <div className="table-scroll">
          <table className="ledger apps-table">
            <thead>
              <tr>
                <th scope="col">App</th>
                <th scope="col" className="r">Swaps</th>
                <th scope="col" className="r hide-sm">Median size</th>
                <th scope="col">Cost meter</th>
                <th scope="col" className="r">Fees you can see</th>
                <th scope="col" className="r">Never reached a pool</th>
                <th scope="col" className="r">In-pool (indicative)</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((a) => {
                const fee = Math.max(0, a.appFeeBps.median ?? 0);
                const off = confirmed(a);
                return (
                  <tr key={a.id} className={`row app-row ${a.id === "none" ? "is-baseline" : ""}`}>
                    <td className="c-pair">
                      <div className="pair">{a.name}</div>
                      <div className="side">
                        {a.source ? "DefiLlama label" : a.id === "none" ? "baseline" : a.id === "router-fee" ? "fee inside a router" : "unlabelled · by fee wallet"}
                        {a.note ? ` · ${a.note}` : ""}
                      </div>
                    </td>
                    <td className="r num" data-label="Swaps">
                      {a.priced}
                      <div className="muted" style={{ fontSize: 12 }}>{a.reconciled ?? 0} confirmed</div>
                    </td>
                    <td className="r num hide-sm" data-label="Median size">{compactUsd(a.medianSizeUsd)}</td>
                    <td className="c-gap">
                      <StackMeter
                        cells={20}
                        fee={fee}
                        pool={Math.max(0, (off ?? fee) - fee)}
                        max={scaleMax}
                        label={`Fees you can see ${fmt(a.appFeeBps.median)}; never reached a pool ${off === null ? "not confirmed" : fmt(off)}`}
                      />
                    </td>
                    <td className="r num c-fee" data-label="Visible fees">
                      <span>{fmt(a.appFeeBps.median)}</span>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {a.appFeeBps.p25 !== null ? `${Math.round(a.appFeeBps.p25)}–${Math.round(a.appFeeBps.p75 ?? 0)}` : ""}
                      </div>
                    </td>
                    <td className="r num c-all" data-label="Never reached a pool">
                      <strong>{off === null ? "—" : fmt(off)}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{off === null ? `${a.reconciled ?? 0} confirmed (<10)` : "Coingecko-confirmed"}</div>
                    </td>
                    <td className="r num c-pool" data-label="In-pool">{fmt(a.inPoolBps.median)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding: "12px 24px 20px", display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13 }} className="muted">
          <span><span className="legend-sw" style={{ background: "var(--ink)" }} /> fees you can see (median)</span>
          <span><span className="legend-sw sw-pool" /> more that never reached a pool, Coingecko-confirmed (median)</span>
          <span>
            &ldquo;DefiLlama label&rdquo; = recipient wallets or router program listed in{" "}
            <a href="https://github.com/DefiLlama/dimension-adapters/tree/master/fees" target="_blank" rel="noreferrer">DefiLlama&apos;s public fee adapters</a>.
          </span>
          <span>
            Ranked by what never reached a pool where at least 10 swaps reconcile with Coingecko&apos;s index, otherwise by visible fees. In-pool
            cost depends on which tokens each app&apos;s users trade, so read it as context.
          </span>
        </div>
      </section>

      <section className="grid-2" style={{ marginBottom: 16 }}>
        <div className="panel">
          <div className="eyebrow">Hidden fee splits</div>
          <h3>Where each app&apos;s fee goes</h3>
          <p className="panel-sub">
            Many apps split one fee across several wallets: the platform, referrers and landing-service tips. Shares are averaged over the sampled swaps.
            Wallets marked <strong>app</strong> appear in DefiLlama&apos;s fee adapter for that app.
          </p>
          <ul className="plain" style={{ display: "grid", gap: 12 }}>
            {ranked
              .filter((a) => a.feeSplit.length > 0 && a.id !== "none")
              .slice(0, 6)
              .map((a) => (
                <li key={a.id}>
                  <div style={{ fontWeight: 560, fontSize: 14.5 }}>{a.name}</div>
                  <div className="split-bar" aria-label={a.feeSplit.map((f) => `${short(f.to, 4)} ${Math.round(f.avgShare * 100)}%`).join(", ")} role="img">
                    {a.feeSplit.map((f, i) => (
                      <span key={f.to} style={{ width: `${f.avgShare * 100}%`, opacity: 1 - i * 0.22 }} title={`${f.to} · ${Math.round(f.avgShare * 100)}%`} />
                    ))}
                  </div>
                  <div className="num muted" style={{ fontSize: 12 }}>
                    {a.feeSplit.map((f) => `${short(f.to, 4)}${ownWallets(a.id).has(f.to) ? " (app)" : ""} ${Math.round(f.avgShare * 100)}%`).join(" · ")}
                  </div>
                </li>
              ))}
          </ul>
        </div>
        <div className="panel">
          <div className="eyebrow">Read this before you quote it</div>
          <h3>Caveats</h3>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)", fontSize: 14.5 }}>
            <li>
              Small, recent samples: up to {idx.perApp} swaps per labelled app with at least {idx.minSol ?? 0.5} SOL on the SOL side, taken from its fee
              wallets&apos; newest transactions. Apps with fewer than 10 priced swaps are not ranked. This is a snapshot, not a market-wide estimate.
            </li>
            <li>
              In-pool cost depends mostly on which tokens people trade and how big their orders are, not only on the app. Compare app fees first, and treat
              in-pool differences as indicative.
            </li>
            {baseline && (
              <li>
                The &ldquo;No app fee&rdquo; baseline is the newest Jupiter swaps with no third-party SOL transfer. Its traders and tokens differ from the
                apps&apos; users.
              </li>
            )}
            <li>Labels come only from DefiLlama&apos;s public fee adapters. Anything else is shown by its top fee wallet, never guessed.</li>
            {missing.length > 0 && <li>Too few qualifying swaps to rank: {missing.map((m) => `${m.name} (${m.priced})`).join(", ")}.</li>}
            <li>
              Re-run with <code>npm run app-index</code>. Each row can be recomputed at <code>/api/verify</code>.
            </li>
          </ul>
          <p style={{ marginTop: 16 }}>
            <Link href="/report?demo=1">See one wallet&apos;s fees in detail →</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
