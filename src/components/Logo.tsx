/**
 * Fillmark mark: a vertical tick (the market mark) and a filled dot that lands off it (your fill).
 * The gap between them is the whole product.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="var(--ink)" />
      <line x1="7" y1="21.5" x2="25" y2="21.5" stroke="var(--paper)" strokeOpacity="0.45" strokeWidth="1.5" />
      <rect x="11.25" y="7" width="2.5" height="14.5" rx="1" fill="var(--paper)" />
      <circle cx="21" cy="17" r="3.6" fill="var(--leak)" />
    </svg>
  );
}

export function Brand() {
  return (
    <>
      <LogoMark size={28} />
      <span className="brand-word">fillmark</span>
    </>
  );
}
