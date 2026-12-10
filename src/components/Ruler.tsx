import { usd } from "@/lib/format";

const NICE = [1, 2, 5, 10, 20, 25, 50, 100];

/**
 * Headline cost meter: how much of everything you traded was lost (or gained) against the Coingecko mark,
 * shown as lit cells on a labelled % scale. Each cell is an equal slice of the scale, so nothing is zoomed silently.
 */
export function HeadlineRuler({ atMarkUsd, receivedUsd }: { atMarkUsd: number; receivedUsd: number }) {
  if (!(atMarkUsd > 0)) return null;
  const gapUsd = atMarkUsd - receivedUsd;
  const pct = (Math.abs(gapUsd) / atMarkUsd) * 100;
  const leak = gapUsd >= 0;
  const max = NICE.find((n) => n >= pct * 1.25) ?? 100;
  const CELLS = 40;
  const lit = Math.min(CELLS, Math.round((pct / max) * CELLS));
  const fmtPct = (p: number) => `${Math.round(p * 100) / 100}%`;
  const caption = `${leak ? "Lost" : "Gained"} ${usd(Math.abs(gapUsd))} · ${fmtPct(pct)} of ${usd(atMarkUsd)} traded`;
  return (
    <figure className="hmeter" aria-label={`At the Coingecko mark your swaps were worth ${usd(atMarkUsd)}; you received ${usd(receivedUsd)}. ${caption}.`}>
      <div className={`hmeter-cells ${leak ? "" : "is-gain"}`} aria-hidden style={{ ["--lit" as string]: `${(lit / CELLS) * 100}%` }}>
        {Array.from({ length: CELLS }, (_, i) => (
          <span key={i} className={`hcell ${i < lit ? "on" : ""}`} style={i < lit ? { animationDelay: `${Math.round((i / Math.max(1, lit)) * 820)}ms` } : undefined} />
        ))}
      </div>
      <div className="hmeter-scale" aria-hidden>
        <span>0%</span>
        <span>{max / 2}%</span>
        <span>{max}%</span>
      </div>
      <figcaption className="ruler-legend">
        <span>
          <span className="eyebrow">At the mark</span> <strong className="num">{usd(atMarkUsd)}</strong>
        </span>
        <span>
          <span className="eyebrow">You got</span> <strong className="num">{usd(receivedUsd)}</strong>
        </span>
        <span className={`ruler-caption num ${leak ? "" : "gain"}`}>{caption}</span>
      </figcaption>
    </figure>
  );
}

/** Section divider: a hairline with a short lit segment — the meter, at rest. */
export function SectionRule() {
  return (
    <div className="section-rule" aria-hidden>
      <span className="sr-line" />
      <span className="sr-cells">
        <i />
        <i />
        <i />
        <i className="off" />
        <i className="off" />
      </span>
    </div>
  );
}
