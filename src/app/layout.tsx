import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Sora } from "next/font/google";
import Link from "next/link";
import { Brand } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { ThemeToggle, THEME_SCRIPT } from "@/components/ThemeToggle";
import "./globals.css";

const sora = Sora({ subsets: ["latin"], variable: "--font-sora", display: "swap", weight: ["300", "400", "500"] });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Slipmark — what your Solana swaps really cost",
  description:
    "Execution-quality reports for Solana wallets. Every swap measured against the Coingecko market price at the moment you traded, reconciled with Coingecko's own trade index.",
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  openGraph: { images: ["/og.png"], title: "Slipmark — what your Solana swaps really cost", type: "website" },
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
    <html lang="en" className={`${sora.variable} ${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <header className="site-head">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Slipmark home">
              <Brand />
            </Link>
            <div className="head-right">
              <NavLinks />
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-foot">
          <div className="wrap">
            <span>Slipmark measures execution quality. It is not investment advice and never moves funds.</span>
            <a className="attribution" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              Data by Coingecko API
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
