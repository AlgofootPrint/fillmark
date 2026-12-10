import Link from "next/link";
import { appIndex } from "@/lib/evidence";
import { compactUsd, short } from "@/lib/format";
import { APPS } from "@/lib/apps";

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
  // Ranked by third-party fees: exact onchain transfers, the robust number. In-pool cost is shown as context only.
  const ranked = [...apps].sort((a, b) => (a.appFeeBps.median ?? 1e9) - (b.appFeeBps.median ?? 1e9) || (a.inPoolBps.median ?? 0) - (b.inPoolBps.median ?? 0));
  const ownWallets = (id: string) => new Set(APPS.find((x) => x.id === id)?.feeWallets ?? []);
  const labelledFees = apps.filter((a) => a.source).map((a) => a.appFeeBps.median ?? 0);
  const scaleMax = Math.max(100, ...ranked.map((a) => (a.appFeeBps.median ?? 0) + Math.max(0, a.inPoolBps.median ?? 0))) * 1.1;
  const total = idx.apps.reduce((s, a) => s + a.priced, 0);
  const baseline = apps.find((a) => a.id === "none");

  return (
    <div className="wrap">
      <section className="section-head" style={{ paddingTop: 56 }}>
        <div>
          <div className="eyebrow">App cost index · {new Date(idx.finishedAt).toUTCString().slice(5, 22)} UTC</div>
          <h1 className="display" style={{ fontSize: "clamp(40px,5.5vw,68px)", lineHeight: 1, margin: "10px 0 0" }}>
            What Solana trading apps really cost.
          </h1>
        </div>
        <p>
          Measured, not advertised. {total} recent real swaps, each measured the same way. Third-party fees are every lamport the trader&apos;s wallet
          sent to someone other than the market inside the swap: the app&apos;s cut, referrers and landing-service tips. They are exact, read straight
          from the transaction.
          {labelledFees.length > 0 &&
            ` Every labelled app took between ${Math.round(Math.min(...labelledFees))} and ${Math.round(Math.max(...labelledFees))} bps at the median.`}{" "}
          In-pool cost is execution against the last Coingecko-indexed trade in the block before.
        </p>
      </section>

      <section className="panel" style={{ marginBottom: 16, padding: 0 }}>
        <div className="table-scroll">
          <table className="ledger apps-table">
            <thead>
              <tr>
                <th scope="col">App</th>
                <th scope="col" className="r">Swaps</th>
                <th scope="col" className="r hide-sm">Median size</th>
                <th scope="col">Mark → all-in cost</th>
                <th scope="col" className="r">Third-party fees</th>
                <th scope="col" className="r">In-pool (indicative)</th>
                <th scope="col" className="r">All-in</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((a) => {
                const fee = Math.max(0, a.appFeeBps.median ?? 0);
                const pool = a.inPoolBps.median ?? 0;
                const feeW = (fee / scaleMax) * 100;
                const poolW = (Math.max(0, pool) / scaleMax) * 100;
                return (
                  <tr key={a.id} className={`row app-row ${a.id === "none" ? "is-baseline" : ""}`}>
                    <td className="c-pair">
                      <div className="pair">{a.name}</div>
                      <div className="side">
                        {a.source ? "DefiLlama label" : a.id === "none" ? "baseline · no third-party fee" : "unlabelled · by fee wallet"}
                        {a.note ? ` · ${a.note}` : ""}
                      </div>
                    </td>
                    <td className="r num" data-label="Swaps">
                      {a.priced}
                      <div className="muted" style={{ fontSize: 11.5 }}>{a.split} with block mark</div>
                    </td>
                    <td className="r num hide-sm" data-label="Median size">{compactUsd(a.medianSizeUsd)}</td>
                    <td className="c-gap">
                      <div className="app-bar" role="img" aria-label={`App fee ${fmt(a.appFeeBps.median)}, in-pool ${fmt(a.inPoolBps.median)}`}>
                        <span className="ab-axis" />
                        <span className="ab-mark" />
                        <span className="ab-fee" style={{ width: `${feeW}%` }} />
                        <span className="ab-pool" style={{ left: `${feeW}%`, width: `${poolW}%` }} />
                        <span className="ab-dot" style={{ left: `${feeW + poolW}%` }} />
                      </div>
                    </td>
                    <td className="r num c-fee" data-label="Fees">
                      <span className={fee > 0 ? "leak" : ""}>{fmt(a.appFeeBps.median)}</span>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        {a.appFeeBps.p25 !== null ? `${Math.round(a.appFeeBps.p25)}–${Math.round(a.appFeeBps.p75 ?? 0)}` : ""}
                      </div>
                    </td>
                    <td className="r num c-pool" data-label="In-pool">{fmt(a.inPoolBps.median)}</td>
                    <td className="r num c-all" data-label="All-in">
                      <strong>{fmt(a.allInBps.median)}</strong>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        {a.allInBps.p25 !== null ? `${Math.round(a.allInBps.p25)}–${Math.round(a.allInBps.p75 ?? 0)}` : ""}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding: "12px 24px 20px", display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13 }} className="muted">
          <span><span className="legend-sw" style={{ background: "var(--leak)" }} /> third-party fees (median)</span>
          <span><span className="legend-sw sw-pool" /> in-pool execution (median)</span>
          <span>
            &ldquo;DefiLlama label&rdquo; = recipient wallets or router program listed in{" "}
            <a href="https://github.com/DefiLlama/dimension-adapters/tree/master/fees" target="_blank" rel="noreferrer">DefiLlama&apos;s public fee adapters</a>.
          </span>
          <span>
            Numbers under each value are the 25th–75th percentile. Ranked by third-party fees, which are exact. In-pool cost depends on which tokens each
            app&apos;s users trade, so read it as context.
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
