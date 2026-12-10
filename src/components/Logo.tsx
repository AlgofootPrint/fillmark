/**
 * Fillmark mark: a vertical tick (the market mark) and a filled dot that lands off it (your fill).
 * The gap between them is the whole product.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="32" height="32" rx="8" fill="var(--mint-2)" />
      <rect x="6.5" y="5" width="6" height="22" rx="1.5" fill="var(--ink)" />
      <circle cx="22" cy="20" r="6.2" fill="var(--green-ink)" />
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
