import { usd } from "@/lib/format";

const NICE = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];

/**
 * The signature graphic, in the product's own language: the mark is a tick on the left, your fill is a dot
 * to its right, and the vermilion span between them is what you lost — measured as % of everything you traded.
 * The axis is labelled, so the scale is explicit. Favourable outcomes land left of the mark in teal.
 */
export function HeadlineRuler({ atMarkUsd, receivedUsd }: { atMarkUsd: number; receivedUsd: number }) {
  if (!(atMarkUsd > 0)) return null;
  const gapUsd = atMarkUsd - receivedUsd;
  const gapPct = (gapUsd / atMarkUsd) * 100;
  const leak = gapUsd >= 0;
  const span = Math.abs(gapPct);
  const max = NICE.find((n) => n >= span * 1.35) ?? 100; // right edge of the scale, in %
  // Mark sits at the left edge and losses run right (the product's direction everywhere). If the fill beat the mark, mirror it.
  const origin = leak ? 6 : 94;
  const at = (p: number) => origin + (leak ? 1 : -1) * (p / max) * 88;
  const fillAt = at(span);
  const ticks = Array.from({ length: 11 }, (_, i) => (i / 10) * max);
  const fmtPct = (p: number) => `${Math.round(p * 100) / 100}%`;
  const caption = `Gap ${usd(Math.abs(gapUsd))} · ${fmtPct(span)} of ${usd(atMarkUsd)} traded`;
  return (
    <figure className="ruler" aria-label={`Mark to fill. At the Coingecko mark your swaps were worth ${usd(atMarkUsd)}; you received ${usd(receivedUsd)}. ${caption}.`}>
      <div className="ruler-track" aria-hidden>
        {ticks.map((t, i) => (
          <span key={i} className={`ruler-tick ${i % 5 === 0 ? "major" : ""}`} style={{ left: `${at(t)}%` }}>
            {i % 5 === 0 && <span className="ruler-tick-label">{i === 0 ? "mark" : `${t}%`}</span>}
          </span>
        ))}
        <span className="ruler-axis" />
        <span className={`ruler-gap ${leak ? "" : "is-gain"}`} style={{ left: `${Math.min(origin, fillAt)}%`, width: `${Math.abs(fillAt - origin)}%`, transformOrigin: leak ? "left" : "right" }} />
        <span className="ruler-mark" style={{ left: `${origin}%` }} />
        <span className={`ruler-fill ${leak ? "" : "is-gain"}`} style={{ left: `${fillAt}%` }} />
      </div>
      <figcaption className="ruler-legend">
        <span>
          <span className="eyebrow">At the mark</span> <strong className="num">{usd(atMarkUsd)}</strong>
        </span>
        <span>
          <span className="eyebrow">You got</span> <strong className={`num ${leak ? "leak" : "gain"}`}>{usd(receivedUsd)}</strong>
        </span>
        <span className={`ruler-caption num ${leak ? "leak" : "gain"}`}>{caption}</span>
      </figcaption>
    </figure>
  );
}

/** Decorative section divider in the same language: a ruler, a mark, a fill. */
export function SectionRule() {
  return (
    <div className="section-rule" aria-hidden>
      <span className="sr-line" />
      <span className="sr-mark" />
      <span className="sr-gap" />
      <span className="sr-dot" />
    </div>
  );
}
