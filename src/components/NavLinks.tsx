"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

const MAIN = [
  { href: "/apps", label: "App costs", sm: true },
  { href: "/report?demo=1", label: "Demo", sm: false },
  { href: "/findings", label: "Findings", sm: false },
  { href: "/drills", label: "Drills", sm: false },
  { href: "/judges", label: "For judges", short: "Judges", sm: true },
];
const MORE = [
  { href: "/report?demo=1", label: "Demo report" },
  { href: "/findings", label: "Findings" },
  { href: "/drills", label: "Failure drills" },
  { href: "/audit", label: "Blink" },
];

/** Primary navigation with the current page marked (aria-current) on desktop and in the mobile menu. */
export function NavLinks() {
  const path = usePathname();
  const current = (href: string) => (path === href.split("?")[0] ? "page" : undefined);
  return (
    <nav className="head-nav" aria-label="Primary">
      <Link href="/" className="nav-home" aria-current={current("/")} title="Home: audit a wallet">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
        <span className="nav-home-label">Home</span>
      </Link>
      {MAIN.map((l) => (
        <Link key={l.href} href={l.href} className={l.sm ? undefined : "hide-sm"} aria-current={current(l.href)}>
          {"short" in l && l.short ? (
            <>
              <span className="label-long">{l.label}</span>
              <span className="label-short">{l.short}</span>
            </>
          ) : (
            l.label
          )}
        </Link>
      ))}
      <details className="nav-more show-sm">
        <summary aria-label="More pages">More</summary>
        <div className="nav-menu">
          {MORE.map((l) => (
            <Link key={l.href} href={l.href} aria-current={current(l.href)}>
              {l.label}
            </Link>
          ))}
          <ThemeToggle variant="menu" />
        </div>
      </details>
    </nav>
  );
}
