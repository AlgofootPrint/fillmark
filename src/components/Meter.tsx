/**
 * Segmented level meter — Slipmark's measurement primitive. Cells light up in proportion to a value,
 * like an instrument readout. Used instead of slider-like bars so it can never be mistaken for a control.
 */
type Tone = "ink" | "green" | "danger";

export function Meter({
  value,
  max,
  cells = 10,
  tone = "ink",
  size = "sm",
  label,
  from,
}: {
  /** Optional lower bound: cells up to `from` are solid, cells from `from` to `value` show the range. */
  from?: number;
  value: number;
  max: number;
  cells?: number;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  label: string;
}) {
  const ratio = Math.max(0, value) / max;
  const lit = Math.min(cells, Math.round(ratio * cells));
  const partial = Math.min(1, Math.max(0, ratio * cells - Math.floor(ratio * cells)));
  const over = ratio > 1;
  const litFrom = from === undefined ? lit : Math.min(lit, Math.round((Math.max(0, from) / max) * cells));
  return (
    <span className={`meter meter-${size} tone-${tone}`} role="img" aria-label={label} title={label}>
      {Array.from({ length: cells }, (_, i) => (
        <span
          key={i}
          className={`cell ${i < lit ? "on" : ""} ${i >= litFrom && i < lit ? "range" : ""}`}
          style={
            i === lit && !over && partial > 0.15 && lit < cells
              ? { opacity: 0.25 + partial * 0.5 }
              : i < lit
                ? { animationDelay: `${i * 28}ms` }
                : undefined
          }
          data-part={i === lit && !over && partial > 0.15 ? "" : undefined}
        />
      ))}
      {over && <span className="meter-over" aria-hidden>+</span>}
    </span>
  );
}

/** Two-part meter: solid cells for third-party fees, hatched cells for in-pool cost. */
export function StackMeter({ fee, pool, max, cells = 24, label }: { fee: number; pool: number; max: number; cells?: number; label: string }) {
  const f = Math.min(cells, Math.round((Math.max(0, fee) / max) * cells));
  const p = Math.min(cells - f, Math.round((Math.max(0, pool) / max) * cells));
  return (
    <span className="meter meter-md stack" role="img" aria-label={label} title={label}>
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className={`cell ${i < f ? "on fee" : i < f + p ? "on pool" : ""}`} style={i < f + p ? { animationDelay: `${i * 22}ms` } : undefined} />
      ))}
    </span>
  );
}
