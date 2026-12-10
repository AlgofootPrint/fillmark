/**
 * Fillmark mark: a vertical tick (the market mark) and a filled dot that lands off it (your fill).
 * The gap between them is the whole product.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="0.5" y="0.5" width="31" height="31" rx="9" fill="var(--ink)" />
      <rect x="7.5" y="6" width="4.2" height="20" rx="1.4" fill="var(--bg)" />
      <circle cx="21.4" cy="19.6" r="5.4" fill="var(--green)" />
      <circle cx="21.4" cy="19.6" r="7.4" fill="none" stroke="var(--green)" strokeOpacity="0.35" strokeWidth="1.2" />
    </svg>
  );
}

export function Brand() {
  return (
    <>
      <LogoMark size={28} />
      <span className="brand-word">
        fillmark<span className="fill-dot" aria-hidden />
      </span>
    </>
  );
}
