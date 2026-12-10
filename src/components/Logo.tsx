/**
 * Fillmark mark: a vertical tick (the market mark) and a filled dot that lands off it (your fill).
 * The gap between them is the whole product.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="var(--ink)" stroke="var(--paper)" strokeOpacity="0.14" />
      <rect x="6" y="21.2" width="20" height="1.8" rx="0.9" fill="var(--paper)" fillOpacity="0.5" />
      <rect x="10.2" y="6.5" width="3.6" height="15.5" rx="1.2" fill="var(--paper)" />
      <circle cx="20.6" cy="16.6" r="4.4" fill="var(--leak)" />
    </svg>
  );
}

export function Brand() {
  return (
    <>
      <LogoMark size={28} />
      <span className="brand-word" aria-label="fillmark">
        <span aria-hidden>
          f<span className="tittle">ı</span>llmark
        </span>
      </span>
    </>
  );
}
