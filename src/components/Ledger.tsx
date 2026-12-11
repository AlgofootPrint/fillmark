"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { SwapAssessment } from "@/lib/tca/compute";
import { Meter } from "./Meter";
import { amount, bps, isoMinute, price, short, usd, when } from "@/lib/format";

type Filter = "all" | "buy" | "sell" | "flagged" | "unpriced";

export function Ledger({
  rows,
  focus,
  setFocus,
}: {
  rows: SwapAssessment[];
  focus: string | null;
  setFocus: (s: string | null) => void;
  symbolOf: (m: string) => string | undefined;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(25);
  const shown = useMemo(() => {
    const f = rows.filter((r) =>
      filter === "all"
        ? true
        : filter === "buy" || filter === "sell"
          ? r.side === filter
          : filter === "flagged"
            ? Boolean(r.sandwich) || (cost(r).bps ?? 0) > 300
            : !r.priced,
    );
    return f;
  }, [rows, filter]);

  useEffect(() => {
    if (!focus) return;
    const idx = shown.findIndex((r) => r.signature === focus);
    if (idx < 0) {
      setFilter("all");
      return;
    }
    if (idx >= limit) setLimit(idx + 5);
    requestAnimationFrame(() => document.getElementById(`row-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }, [focus, shown, limit]);

  const counts: Record<Filter, number> = {
    all: rows.length,
    buy: rows.filter((r) => r.side === "buy").length,
    sell: rows.filter((r) => r.side === "sell").length,
    flagged: rows.filter((r) => r.sandwich || (cost(r).bps ?? 0) > 300).length,
    unpriced: rows.filter((r) => !r.priced).length,
  };

  return (
    <div>
      <div className="filters" role="group" aria-label="Filter swaps" style={{ padding: "0 24px 16px" }}>
        {(["all", "buy", "sell", "flagged", "unpriced"] as Filter[]).map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === "flagged" ? "over 300 bps or sandwiched" : f} · {counts[f]}
          </button>
        ))}
      </div>
      <div className="table-scroll ledger-wrap">
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">Swap</th>
              <th scope="col" className="hide-sm">When</th>
              <th scope="col" className="r hide-sm">Size</th>
              <th scope="col">Cost meter</th>
              <th scope="col" className="r">Cost</th>
              <th scope="col" className="hide-sm">Coingecko</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r) => {
              const open = focus === r.signature;
              return (
                <Fragment key={r.signature}>
                  <tr
                    id={`row-${r.signature}`}
                    className="row"
                    aria-expanded={open}
                    tabIndex={0}
                    onClick={() => setFocus(open ? null : r.signature)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocus(open ? null : r.signature);
                      }
                    }}
                  >
                    <td className="c-pair">
                      <div className="pair">
                        {r.sold.symbol} <span className="arrow" aria-hidden>→</span> {r.bought.symbol}
                      </div>
                      <div className="side">
                        {r.side}
                        {r.venues.length ? ` · ${r.venues.slice(0, 2).join(" + ")}` : ""} · {r.app.id === "none" ? "no app fee" : r.app.labelled ? r.app.name : `fee → ${r.app.recipients[0]?.to.slice(0, 4)}…`}
                      </div>
                    </td>
                    <td className="hide-sm muted" style={{ whiteSpace: "nowrap" }}>{when(r.blockTime)}</td>
                    <td className="r num hide-sm">{usd(r.sold.valueUsd)}</td>
                    <td className="c-gap">
                      <Gap bpsValue={cost(r).bps} />
                    </td>
                    <td className="r c-cost">
                      <div className={`num ${r.priced ? ((cost(r).usd ?? 0) > 0 ? "leak" : "gain") : "muted"}`}>{r.priced ? usd(cost(r).usd, { sign: true }) : "unpriced"}</div>
                      <div className="num muted" style={{ fontSize: 12 }} title={cost(r).basis === "block" ? "Priced against the trades in the block before yours" : "Priced against the minute candle close (no earlier-block trade indexed)"}>
                        {bps(cost(r).bps, true)}{r.priced ? <span className="basis"> · {cost(r).basis === "block" ? "block" : "min"}</span> : null}
                      </div>
                      <div className="show-sm" style={{ marginTop: 4 }}>
                        <RecBadge r={r} />
                      </div>
                    </td>
                    <td className="hide-sm">
                      <RecBadge r={r} />
                    </td>
                  </tr>
                  {open && (
                    <tr className="drawer">
                      <td colSpan={6}>
                        <Proof r={r} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length > limit && (
        <div style={{ padding: 16, textAlign: "center" }}>
          <button className="btn btn-ghost btn-small" type="button" onClick={() => setLimit((l) => l + 50)}>
            {shown.length - limit <= 50 ? `Show ${shown.length - limit} more` : `Show 50 more (${shown.length - limit} hidden)`}
          </button>
        </div>
      )}
      {!shown.length && <p className="muted" style={{ padding: "0 24px 24px" }}>No swaps match this filter.</p>}
    </div>
  );
}

/** Per-swap cost: at the block-before price when there is one, else at the minute close. */
function cost(r: SwapAssessment): { usd: number | null; bps: number | null; basis: "block" | "minute" } {
  if (r.swapCostBps !== undefined && r.swapCostBps !== null) return { usd: r.swapCostUsd ?? null, bps: r.swapCostBps, basis: r.costBasis ?? "minute" };
  return { usd: r.totalCostUsd, bps: r.totalCostBps, basis: "minute" };
}

function RecBadge({ r }: { r: SwapAssessment }) {
  if (r.sandwich) return <span className="badge badge-leak">{r.sandwich.order === "confirmed" ? "sandwiched · block order" : "sandwich pattern"}</span>;
  switch (r.reconciliation.status) {
    case "matched":
      return <span className="badge badge-ok">matched · {r.reconciliation.hops} hop{r.reconciliation.hops > 1 ? "s" : ""}</span>;
    case "partial":
      return <span className="badge badge-muted">partial</span>;
    case "not-indexed":
      return <span className="badge badge-muted">not indexed</span>;
    case "onchain":
      return <span className="badge badge-muted">onchain split</span>;
    default:
      return <span className="badge badge-muted">unavailable</span>;
  }
}

/** Per-swap cost as a 10-cell level meter (50 bps per cell). Favourable fills light green; off-scale shows "+". */
function Gap({ bpsValue }: { bpsValue: number | null }) {
  if (bpsValue === null) return <span className="muted num" style={{ fontSize: 12 }}>no mark</span>;
  return (
    <Meter
      value={Math.abs(bpsValue)}
      max={500}
      cells={10}
      tone={bpsValue > 0 ? "ink" : "green"}
      label={`${bpsValue > 0 ? "Cost" : "Better than the mark by"} ${bps(Math.abs(bpsValue))} (each cell 50 bps)`}
    />
  );
}

function Proof({ r }: { r: SwapAssessment }) {
  const rec = r.reconciliation;
  return (
    <div className="proof">
      <div>
        <div className="eyebrow" style={{ margin: "12px 0 8px" }}>The arithmetic</div>
        <div className="bracket calc-wrap"><div className="calc">
          {r.priced ? (
            <>
              <div><span className="k">sold   </span>{amount(r.sold.amount)} {r.sold.symbol} × {price(r.sold.arrival?.priceUsd)} = <strong>{usd(r.sold.valueUsd, { precise: true })}</strong></div>
              <div><span className="k">bought </span>{amount(r.bought.amount)} {r.bought.symbol} × {price(r.bought.arrival?.priceUsd)} = <strong>{usd(r.bought.valueUsd, { precise: true })}</strong></div>
              <hr />
              <div><span className="k">market cost  </span>{usd(r.marketCostUsd, { precise: true })} <span className="k">({bps(r.marketCostBps)})</span></div>
              <div><span className="k">network fee  </span>{usd(r.networkFeeUsd, { precise: true })}{r.tipUsd ? <> <span className="k">+ tip</span> {usd(r.tipUsd, { precise: true })}</> : null}</div>
              <div><span className="k">total        </span><strong className={(r.totalCostUsd ?? 0) > 0 ? "leak" : "gain"}>{usd(r.totalCostUsd, { precise: true, sign: true })}</strong> <span className="k">({bps(r.totalCostBps, true)})</span></div>
              {r.executionUsd !== null && r.executionUsd !== undefined && (
                <>
                  <hr />
                  <div><span className="k">drift        </span>{usd(r.driftUsd, { precise: true, sign: true })} <span className="k">minute mark → block before yours</span></div>
                  <div><span className="k">execution    </span><strong>{usd(r.executionUsd, { precise: true, sign: true })}</strong> <span className="k">at the block-before price</span></div>
                  <div><span className="k">  app fee    </span>{usd(r.appFeeUsd, { precise: true })} <span className="k">({bps(r.appFeeBps)})</span></div>
                  <div><span className="k">  in-pool    </span>{usd((r.executionUsd ?? 0) - (r.appFeeUsd ?? 0), { precise: true, sign: true })}</div>
                  <div><span className="k">this swap    </span><strong className={(r.swapCostUsd ?? 0) > 0 ? "leak" : "gain"}>{usd(r.swapCostUsd, { precise: true, sign: true })}</strong> <span className="k">({bps(r.swapCostBps, true)}) execution + network, shown in the ledger</span></div>
                </>
              )}
              {rec.status === "matched" && (
                <>
                  <hr />
                  <div className="k">Coingecko trade index (independent check)</div>
                  <div><span className="k">reached pool </span>{amount(rec.poolIn)} {r.sold.symbol} → {amount(rec.poolOut)} {r.bought.symbol}</div>
                  <div><span className="k">off-pool     </span><strong>{usd(rec.offPoolUsd, { precise: true })}</strong> <span className="k">never reached the market</span></div>
                  {r.appFeeUsd !== null && r.appFeeUsd > 0 && (
                    <div className={Math.abs(rec.offPoolUsd - r.appFeeUsd) <= Math.max(0.01, 0.05 * r.appFeeUsd) ? "gain" : "k"}>
                      {Math.abs(rec.offPoolUsd - r.appFeeUsd) <= Math.max(0.01, 0.05 * r.appFeeUsd)
                        ? "✓ matches the fee transfers above — two independent sources agree"
                        : rec.offPoolUsd > r.appFeeUsd
                          ? `${usd(rec.offPoolUsd - r.appFeeUsd, { precise: true })} more never reached a pool: taken inside a program, usually the venue’s own fee (or a router fee or token tax); recipient not visible`
                          : `your fee transfers exceed Coingecko's off-pool estimate by ${usd(r.appFeeUsd - rec.offPoolUsd, { precise: true })}`}
                    </div>
                  )}
                </>
              )}
              {rec.status === "onchain" && (
                <>
                  <hr />
                  <div className="k">Split from the transaction itself ({rec.why.toLowerCase()})</div>
                  <div><span className="k">off-pool     </span><strong>{usd(rec.offPoolUsd, { precise: true })}</strong> <span className="k">transfers to third parties: a floor, fees inside a program are not visible</span></div>
                  <div><span className="k">in-pool      </span>{usd(rec.inPoolUsd, { precise: true, sign: true })} <span className="k">the rest of the market cost</span></div>
                </>
              )}
              {r.rentSol !== 0 && (
                <>
                  <hr />
                  <div className="k">refundable rent {r.rentSol > 0 ? "locked" : "recovered"}: {Math.abs(r.rentSol).toFixed(6)} SOL — not counted as cost</div>
                </>
              )}
            </>
          ) : (
            <div>Not priced: {r.unpricedReason}. Excluded from totals.</div>
          )}
        </div>
        </div>
      </div>
      <div>
        <div className="eyebrow" style={{ margin: "12px 0 8px" }}>Sources</div>
        <dl>
          <dt>Transaction</dt>
          <dd>
            <a href={`https://solscan.io/tx/${r.signature}`} target="_blank" rel="noreferrer" className="num">{short(r.signature, 10)}</a>
          </dd>
          <dt>Executed</dt>
          <dd className="num">{new Date(r.blockTime * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC</dd>
          <dt>Mark ({r.sold.symbol})</dt>
          <dd className="num">{r.sold.arrival ? `close of ${isoMinute(r.sold.arrival.candleTs)} candle · ${r.sold.arrival.staleSec}s before` : "—"}</dd>
          <dt>Mark ({r.bought.symbol})</dt>
          <dd className="num">{r.bought.arrival ? `close of ${isoMinute(r.bought.arrival.candleTs)} candle · ${r.bought.arrival.staleSec}s before` : "—"}</dd>
          <dt>Block mark</dt>
          <dd>
            {r.blockMark ? (
              <>
                <span className="num">{price(r.blockMark.priceUsd)}</span>, median of the last {r.blockMark.prints ?? 1} non-anomalous trade
                {(r.blockMark.prints ?? 1) === 1 ? "" : "s"} in earlier blocks (latest:{" "}
                <a href={`https://solscan.io/tx/${r.blockMark.tx}`} target="_blank" rel="noreferrer">block {r.blockMark.block}</a>, {r.blockMark.ageSec}s
                before yours) · Coingecko token trades
              </>
            ) : (
              "No Coingecko-indexed trade in an earlier block within 2 min, so drift and execution are not split"
            )}
          </dd>
          <dt>App</dt>
          <dd>
            {r.app.id === "none" ? (
              "No fee transfer to a third party in this transaction"
            ) : (
              <>
                {r.app.source ? (
                  <a href={r.app.source} target="_blank" rel="noreferrer">{r.app.name}</a>
                ) : (
                  r.app.name
                )}
                {" · "}
                {r.app.recipients.map((f, i) => (
                  <span key={f.to}>
                    {i ? ", " : ""}
                    <a className="num" href={`https://solscan.io/account/${f.to}`} target="_blank" rel="noreferrer">{short(f.to, 4)}</a> {Math.round(f.share * 100)}%
                  </span>
                ))}
                {r.app.program ? <span className="muted"> · program {short(r.app.program, 4)}</span> : null}
              </>
            )}
          </dd>
          <dt>Mark source</dt>
          <dd>
            {[r.sold, r.bought].map((l) =>
              l.arrival ? (
                <div key={l.mint}>
                  {l.symbol}:{" "}
                  <a href={`https://www.geckoterminal.com/solana/pools/${l.arrival.pool}`} target="_blank" rel="noreferrer">{l.arrival.poolName}</a>{" "}
                  <span className="muted num" style={{ fontSize: 12 }}>pool OHLCV, minute</span>
                </div>
              ) : null,
            )}
          </dd>
          <dt>Coingecko index</dt>
          <dd>
            {rec.status === "matched" || rec.status === "partial" ? (
              <>
                {rec.status === "matched" ? "Matched" : "Partly matched"} by tx hash across{" "}
                {rec.pools.map((p, i) => (
                  <span key={p.address}>
                    {i ? ", " : ""}
                    <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">{p.dex}</a>
                  </span>
                ))}
                {rec.status === "partial" ? ` — ${rec.note}` : ""}
              </>
            ) : rec.status === "not-indexed" ? (
              "Coingecko has no indexed trade for this transaction (route or pool not tracked)."
            ) : rec.status === "onchain" ? (
              <>
                {rec.why}. Split from this transaction&apos;s own transfers instead
                {rec.pools.length ? <> (indexed hops: {rec.pools.map((p) => p.dex).join(", ")})</> : null}.
              </>
            ) : (
              rec.note
            )}
          </dd>
          {r.sandwich && (
            <>
              <dt className="leak">Sandwich</dt>
              <dd>
                <a href={`https://solscan.io/account/${r.sandwich.attacker}`} target="_blank" rel="noreferrer" className="num">{short(r.sandwich.attacker, 6)}</a> bought and sold in
                the same pool in block <span className="num">{r.sandwich.block}</span>.{" "}
                {r.sandwich.order === "confirmed" ? (
                  <>
                    Solana&apos;s block order puts their{" "}
                    <a href={`https://solscan.io/tx/${r.sandwich.frontTx}`} target="_blank" rel="noreferrer">first trade</a> before yours and the{" "}
                    <a href={`https://solscan.io/tx/${r.sandwich.backTx}`} target="_blank" rel="noreferrer">opposite trade</a> after it: a sandwich shape. It shows the shape, not intent.
                  </>
                ) : (
                  "The block order could not be read, so this is the same-block pattern only, not proof."
                )}
              </dd>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}
