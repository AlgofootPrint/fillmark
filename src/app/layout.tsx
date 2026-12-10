import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Sora } from "next/font/google";
import Link from "next/link";
import { Brand } from "@/components/Logo";
import "./globals.css";

const sora = Sora({ subsets: ["latin"], variable: "--font-sora", display: "swap", weight: ["300", "400", "500"] });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Fillmark — what your Solana swaps really cost",
  description:
    "Execution-quality reports for Solana wallets. Every swap measured against the Coingecko market price at the moment you traded, reconciled with Coingecko's own trade index.",
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  openGraph: { images: ["/og.png"], title: "Fillmark — what your Solana swaps really cost", type: "website" },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#070a09" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${geist.variable} ${geistMono.variable}`}>
      <body>
        <header className="site-head">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Fillmark home">
              <Brand />
            </Link>
            <nav className="head-nav" aria-label="Primary">
              <Link href="/apps">App costs</Link>
              <Link href="/report?demo=1" className="hide-sm">Demo</Link>
              <Link href="/findings" className="hide-sm">Findings</Link>
              <Link href="/drills" className="hide-sm">Drills</Link>
              <Link href="/judges">For judges</Link>
              <details className="nav-more show-sm">
                <summary aria-label="More pages">More</summary>
                <div className="nav-menu">
                  <Link href="/report?demo=1">Demo report</Link>
                  <Link href="/findings">Findings</Link>
                  <Link href="/drills">Failure drills</Link>
                  <Link href="/audit">Blink</Link>
                </div>
              </details>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-foot">
          <div className="wrap">
            <span>Fillmark measures execution quality. It is not investment advice and never moves funds.</span>
            <a className="attribution" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              Data by Coingecko API
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
