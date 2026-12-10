"use client";

import { useState } from "react";

/** Token logo with a letter fallback when there is no image or it fails to load. */
export function TokenIcon({ src, symbol }: { src: string | null | undefined; symbol: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="tok-img tok-letter" aria-hidden>{symbol.slice(0, 1).toUpperCase()}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="tok-img" loading="lazy" onError={() => setBroken(true)} />;
}
