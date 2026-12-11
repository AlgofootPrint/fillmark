"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

const MAIN = [
  { href: "/apps", label: "App costs", sm: true },
  { href: "/report?demo=1", label: "Demo", sm: false },
  { href: "/findings", label: "Findings", sm: false },
  { href: "/drills", label: "Drills", sm: false },
  { href: "/judges", label: "For judges", sm: true },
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
      {MAIN.map((l) => (
        <Link key={l.href} href={l.href} className={l.sm ? undefined : "hide-sm"} aria-current={current(l.href)}>
          {l.label}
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
