"use client";

/** Runs before paint (inlined in <head>) so a saved theme never flashes the wrong one. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("slipmark-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

function current(): "dark" | "light" {
  const set = document.documentElement.dataset.theme;
  if (set === "dark" || set === "light") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Sun/moon switch. Defaults to the system setting; a click pins the other theme and remembers it. */
export function ThemeToggle({ variant = "icon" }: { variant?: "icon" | "menu" }) {
  const toggle = () => {
    const next = current() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("slipmark-theme", next);
    } catch {}
  };
  if (variant === "menu")
    return (
      <button type="button" className="theme-menu-item" onClick={toggle}>
        <span className="sun">Dark mode</span>
        <span className="moon">Light mode</span>
      </button>
    );
  return (
    <button type="button" className="theme-toggle hide-sm" onClick={toggle} aria-label="Switch between light and dark mode" title="Light / dark">
      <svg className="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg className="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
      </svg>
    </button>
  );
}
