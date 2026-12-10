import type { Report } from "@/lib/audit";
import { bps, compactUsd, usd } from "@/lib/format";

export function TokenTable({ report }: { report: Report }) {
  const rows = report.summary.byToken.slice(0, 8);
  return (
    <div className="panel">
      <div className="eyebrow">By token</div>
      <h3>Where it leaked most</h3>
      <div className="table-scroll">
        <table className="mini-table">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col" className="r">Swaps</th>
              <th scope="col" className="r">Volume</th>
              <th scope="col" className="r">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const img = report.tokens[t.mint]?.image;
              return (
                <tr key={t.mint}>
                  <td>
                    <span className="pair">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt="" className="tok-img" loading="lazy" />
                      ) : (
                        <span className="tok-img tok-letter" aria-hidden>{t.symbol.slice(0, 1).toUpperCase()}</span>
                      )}
                      {t.symbol}
                    </span>
                  </td>
                  <td className="r num">{t.swaps}</td>
                  <td className="r num">{compactUsd(t.volumeUsd)}</td>
                  <td className="r">
                    <div className={`num ${t.costUsd > 0 ? "leak" : "gain"}`}>{usd(t.costUsd, { sign: true })}</div>
                    <div className="num muted" style={{ fontSize: 12 }}>{bps(t.bps)}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SizeGuardPanel({ report }: { report: Report }) {
  const g = report.sizeGuard;
  return (
    <div className="panel">
      <div className="eyebrow">Before your next trade</div>
      <h3>Size guard</h3>
      <p className="panel-sub">
        Live depth of each token&apos;s deepest pool from Coingecko. The ~1% size is a constant-product estimate; concentrated-liquidity pools are often deeper near the price.
      </p>
      {g.length ? (
        <div className="table-scroll">
          <table className="mini-table guard-table">
            <thead>
              <tr>
                <th scope="col">Token</th>
                <th scope="col" className="r">Deepest pool</th>
                <th scope="col" className="r">~1% impact at</th>
                <th scope="col" className="r">Your median</th>
              </tr>
            </thead>
            <tbody>
              {g.map((t) => {
                const over = t.size1pctUsd !== null && t.yourMedianSizeUsd !== null && t.yourMedianSizeUsd > t.size1pctUsd;
                return (
                  <tr key={t.mint}>
                    <td data-label="Token">{t.symbol}</td>
                    <td data-label="Deepest pool" className="r num">{compactUsd(t.reserveUsd)}</td>
                    <td data-label="~1% impact at" className="r num">{compactUsd(t.size1pctUsd)}</td>
                    <td data-label="Your median" className={`r num ${over ? "leak" : ""}`}>
                      {compactUsd(t.yourMedianSizeUsd)}
                      {over && <div className="guard-note">above the pool&apos;s comfort size</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No non-base tokens traded in this window.</p>
      )}
    </div>
  );
}
