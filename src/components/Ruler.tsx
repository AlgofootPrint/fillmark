import { usd } from "@/lib/format";

/**
 * The signature graphic: what the wallet would have received at the mark vs. what it actually received,
 * drawn to scale on a ruler. The vermilion span is the money that leaked. Axis starts at $0 — no zoom tricks.
 */
export function HeadlineRuler({ atMarkUsd, receivedUsd }: { atMarkUsd: number; receivedUsd: number }) {
  if (!(atMarkUsd > 0)) return null;
  const hi = Math.max(atMarkUsd, receivedUsd);
  const pos = (v: number) => (v / hi) * 100;
  const leak = receivedUsd < atMarkUsd;
  const a = pos(Math.min(atMarkUsd, receivedUsd));
  const b = pos(Math.max(atMarkUsd, receivedUsd));
  const ticks = Array.from({ length: 41 }, (_, i) => i);
  return (
    <figure className="ruler" aria-label={`At the Coingecko mark you traded ${usd(atMarkUsd)} of value and received ${usd(receivedUsd)}. Drawn to scale from $0.`}>
      <div className="ruler-track" aria-hidden>
        {ticks.map((i) => (
          <span key={i} className={`ruler-tick ${i % 10 === 0 ? "major" : i % 5 === 0 ? "mid" : ""}`} style={{ left: `${(i / 40) * 100}%` }} />
        ))}
        <span className="ruler-base" style={{ width: `${a}%` }} />
        <span className={`ruler-gap ${leak ? "" : "is-gain"}`} style={{ left: `${a}%`, width: `max(3px, ${b - a}%)` }} />
        <span className="ruler-mark" style={{ left: `${pos(atMarkUsd)}%` }} />
        <span className={`ruler-fill ${leak ? "" : "is-gain"}`} style={{ left: `${pos(receivedUsd)}%` }} />
      </div>
      <figcaption className="ruler-legend">
        <span>
          <span className="eyebrow">$0</span>
        </span>
        <span className="ruler-labels">
          <span>
            <span className="eyebrow">You got</span> <strong className={`num ${leak ? "leak" : "gain"}`}>{usd(receivedUsd)}</strong>
          </span>
          <span>
            <span className="eyebrow">At the mark</span> <strong className="num">{usd(atMarkUsd)}</strong>
          </span>
        </span>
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
