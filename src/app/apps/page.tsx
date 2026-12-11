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

const VENUE_NAMES: Record<string, string> = { pumpswap: "PumpSwap", "pump-fun": "Pump.fun", "raydium-launchlab": "Raydium LaunchLab", "raydium-clmm": "Raydium CLMM", raydium: "Raydium AMM", "raydium-cp": "Raydium CPMM", meteora: "Meteora DLMM", "meteora-damm-v2": "Meteora DAMM v2", orca: "Orca" };
const venueName = (v: string) => v.split(" + ").map((x) => VENUE_NAMES[x] ?? x).join(" + ");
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
  // Adapters DefiLlama marks dead aren't ranked: their listed wallets may no longer be the app's fee wallets.
  const dead = idx.apps.filter((a) => a.priced >= 10 && /dead/i.test(a.note ?? ""));
  const apps = idx.apps.filter((a) => a.priced >= 10 && !dead.includes(a));
  const missing = idx.apps.filter((a) => a.priced < 10);
  // Apps are ranked ONLY on what they visibly take: transfers from the trader's wallet to the app's side, exact from the transaction.
  // Value that never reached a pool beyond those transfers is mostly the venue's own fee (e.g. launchpad protocol/creator fees),
  // so it is reported per venue below, not charged to the app.
  const ranked = [...apps].sort((a, b) => (a.appFeeBps.median ?? 1e9) - (b.appFeeBps.median ?? 1e9));
  const ownWallets = (id: string) => new Set(APPS.find((x) => x.id === id)?.feeWallets ?? []);
  const labelledFees = apps.filter((a) => a.source && (a.appFeeBps.median ?? 0) >= 10).map((a) => a.appFeeBps.median ?? 0);
  const inProgram = apps.filter((a) => a.source && (a.appFeeBps.median ?? 0) < 10).map((a) => a.name);
  const scaleMax = Math.max(200, ...ranked.map((a) => a.appFeeBps.median ?? 0)) * 1.1;
  const venueMix = (id: string) => {
    const rs = idx.rows.filter((r) => r.cohort === id && r.priced && r.venue && r.venue !== "unknown");
    const m = new Map<string, number>();
    for (const r of rs) m.set(r.venue!, (m.get(r.venue!) ?? 0) + 1);
    return [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([v, n]) => `${venueName(v)} ${Math.round((n / rs.length) * 100)}%`).join(" · ");
  };
  const venues = (idx.venues ?? []).filter((v) => v.n >= 5);
  const traders = (id: string) => new Set(idx.rows.filter((r) => r.cohort === id && r.priced).map((r) => r.wallet)).size;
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
          Measured, not advertised. {total} recent real swaps, each measured the same way. Apps are ranked on <strong>the fee they take</strong>: what
          the trader&apos;s wallet sent to the app&apos;s side inside the swap, read exactly from the transaction
          {labelledFees.length > 0 && ` — ${Math.round(Math.min(...labelledFees))}–${Math.round(Math.max(...labelledFees))} bps at the median for labelled apps`}
          {inProgram.length > 0 && ` (${inProgram.join(", ")}: no fee appears as a wallet transfer, so it is not ranked on this)`}. What else never reached a
          pool is mostly <strong>the venue&apos;s</strong> fee, so it is measured per venue below.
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
                <th scope="col" className="r">App fee</th>
                <th scope="col" className="hide-sm">Where it traded</th>
                <th scope="col" className="r">In-pool (indicative)</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((a) => {
                const fee = Math.max(0, a.appFeeBps.median ?? 0);
                const noTransfer = !!a.source && fee < 10;
                return (
                  <tr key={a.id} className={`row app-row ${a.id === "none" ? "is-baseline" : ""}`}>
                    <td className="c-pair">
                      <div className="pair">{a.name}</div>
                      <div className="side">
                        {a.source ? "DefiLlama label" : a.id === "none" ? "baseline" : "unlabelled · by fee wallet"}
                        {a.note ? ` · ${a.note}` : ""}
                      </div>
                    </td>
                    <td className="r num" data-label="Swaps">
                      {a.priced}
                      <div className="muted" style={{ fontSize: 12 }}>{traders(a.id)} traders</div>
                    </td>
                    <td className="r num hide-sm" data-label="Median size">{compactUsd(a.medianSizeUsd)}</td>
                    <td className="c-gap">
                      <StackMeter cells={20} fee={fee} pool={0} max={scaleMax} label={`App fee ${fmt(a.appFeeBps.median)} at the median`} />
                    </td>
                    <td className="r num c-all" data-label="App fee">
                      <strong>{fmt(a.appFeeBps.median)}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {noTransfer ? "not visible as a transfer" : a.appFeeBps.p25 !== null ? `${Math.round(a.appFeeBps.p25)}–${Math.round(a.appFeeBps.p75 ?? 0)}` : ""}
                      </div>
                    </td>
                    <td className="muted hide-sm" style={{ fontSize: 13 }} data-label="Venues">{venueMix(a.id) || "—"}</td>
                    <td className="r num c-pool" data-label="In-pool">{fmt(a.inPoolBps.median)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding: "12px 24px 20px", display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13 }} className="muted">
          <span><span className="legend-sw" style={{ background: "var(--ink)" }} /> app fee: transfers to the app&apos;s side (median)</span>
          <span>
            &ldquo;DefiLlama label&rdquo; = recipient wallets or router program listed in{" "}
            <a href="https://github.com/DefiLlama/dimension-adapters/tree/master/fees" target="_blank" rel="noreferrer">DefiLlama&apos;s public fee adapters</a>.
          </span>
          <span>
            Ranked by app fee, which is exact. In-pool cost depends on which tokens and venues each app&apos;s users trade, so read it as context.
          </span>
        </div>
      </section>

      {venues.length > 0 && (
        <section className="panel bracket" style={{ marginBottom: 16 }}>
          <div className="eyebrow">By venue · Coingecko-confirmed</div>
          <h3>What never reached a pool, by venue</h3>
          <p className="panel-sub">
            Coingecko&apos;s wallet trade index shows what each swap actually put into the pool. The rest left the wallet but never reached the market.
            Beyond the app fee, this is mostly the venue&apos;s own fee (launchpad protocol and creator fees are taken inside their program), plus any
            token transfer tax. It depends on where you trade, not which app you use, so it is not charged to the apps above.
          </p>
          <div className="table-scroll">
            <table className="ledger venue-table">
              <thead>
                <tr>
                  <th scope="col">Venue (pool DEX)</th>
                  <th scope="col" className="r">Swaps confirmed</th>
                  <th scope="col" className="r">Never reached a pool</th>
                  <th scope="col" className="r">Of which beyond app fee</th>
                </tr>
              </thead>
              <tbody>
                {venues.map((v) => (
                  <tr key={v.venue} className="row">
                    <td className="c-pair"><div className="pair">{venueName(v.venue)}</div></td>
                    <td className="r num" data-label="Swaps">{v.n}</td>
                    <td className="r num" data-label="Never reached a pool">{fmt(v.offPoolBps)}</td>
                    <td className="r num c-all" data-label="Beyond app fee"><strong>{fmt(v.beyondTransfersBps)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>Medians across all sampled swaps on each venue (n ≥ 5). Venue = the pool Coingecko matched for the swap.</p>
        </section>
      )}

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
                The baseline is chosen by route, not by result: the newest Jupiter swaps with no third-party transfer and no app program. Its
                traders and tokens differ from the apps&apos; users.
              </li>
            )}
            <li>Labels come only from DefiLlama&apos;s public fee adapters. Anything else is shown by its top fee wallet, never guessed.</li>
            {dead.map((d) => (
              <li key={d.id}>
                {d.name} is not ranked: DefiLlama marks its fee adapter dead, and its listed wallet now receives about {fmt(d.appFeeBps.median)} on{" "}
                {d.priced} swaps, so it may no longer be {d.name}&apos;s fee wallet.
              </li>
            ))}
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
