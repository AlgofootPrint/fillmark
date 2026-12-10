/**
 * Silent captioned walkthrough (≈2:45) following hackathon/DEMO.md. Output: video/walkthrough.webm
 * Captions are an overlay injected for the recording only (not part of the app). Add voice-over separately.
 */
import { chromium, type Page } from "playwright-core";
import { mkdirSync, readdirSync, renameSync } from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:3000";
mkdirSync("video", { recursive: true });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: "video/raw", size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
const wait = (ms: number) => page.waitForTimeout(ms);
async function caption(p: Page, text: string) {
  await p.evaluate((t) => {
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "__cap";
      el.setAttribute("style", "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;background:#17160f;color:#f4f2eb;font:500 22px/1.35 Geist,system-ui;padding:12px 22px;border-radius:10px;max-width:1100px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.25)");
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}
async function scrollTo(sel: string) {
  await page.locator(sel).first().evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" }));
  await wait(900);
}
// 0. The index first: what apps really cost
await page.goto(`${BASE}/apps`);
await page.waitForSelector(".apps-table", { timeout: 90000 });
await caption(page, "Every Solana trading app advertises a fee. We measured what they actually take, from real swaps.");
await wait(6000);
await caption(page, "Exact third-party fees, read straight from each transaction: direct routing 0 bps, labelled apps 100–148 bps.");
await wait(7000);
await scrollTo(".split-bar");
await caption(page, "Most fees are split between the app, referrers and landing services. Here's where each fee goes.");
await wait(6000);
// 1. One wallet
await page.goto(`${BASE}/report?demo=1`);
await page.waitForSelector(".headline-figure", { timeout: 90000 });
await caption(page, "A real Solana wallet. One day of trading. $743.72 lost to execution — and its wallet app shows none of it.");
await wait(8000);
// 2. Landing
await page.goto(`${BASE}/`);
await caption(page, "Fillmark: paste any Solana wallet. Read-only — no sign-up, no signing.");
await wait(4000);
await page.locator("#wallet").pressSequentially("2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9", { delay: 18 });
await wait(2500);
// 3. Progress (demo replay)
await page.goto(`${BASE}/report?demo=1`);
await caption(page, "Solana RPC → every swap decoded · Coingecko minute candles → the mark · Coingecko trade index → what reached a pool");
await page.waitForSelector(".headline-figure", { timeout: 90000 });
await wait(5000);
// 4. Breakdown + proof drawer
await scrollTo(".decomp");
await caption(page, "Of the swaps Coingecko independently indexed, $91.89 never reached a pool — bot and front-end fees.");
await wait(7000);
await scrollTo("tr.row >> nth=1");
await page.locator("tr.row").nth(1).click();
await wait(700);
await scrollTo(".proof");
await caption(page, "Every number has a receipt: 1.01 SOL left the wallet, 1 SOL reached the pool. Candle, pool and transaction are all linked.");
await wait(10000);
// 5. Scatter + size guard
await scrollTo(".chart");
await caption(page, "Every swap, mark to fill. Bigger orders, bigger gaps.");
await wait(5000);
await page.locator("text=Size guard").first().evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" }));
await wait(900);
await caption(page, "Size guard: live Coingecko pool depth shows where your usual order size starts moving the price.");
await wait(6000);
// 6. Findings
await page.goto(`${BASE}/findings`);
await caption(page, "We audited Coingecko's data too. Its default pool for SOL reported ~$1.9B in reserves with candles 2h apart.");
await wait(7000);
await caption(page, "Across 547 real swaps: the default pool priced 36.9%. Volume-ranked pools priced 98.4%.");
await wait(7000);
// 7. Drills
await page.goto(`${BASE}/drills`);
await caption(page, "Then we break it on purpose — seven failure drills, offline, no API key.");
await wait(3000);
await page.getByRole("button", { name: /Run all/ }).click();
await page.waitForFunction(() => document.querySelectorAll(".badge-ok, .badge-leak").length >= 7, null, { timeout: 120000 });
await caption(page, "Index down, stale candles, a missing route hop, tampered amounts, RPC down: it never invents a number.");
await scrollTo("#missing-hop");
await wait(9000);
// 8. Judges
await page.goto(`${BASE}/judges`);
await caption(page, "Every criterion maps to live proof. npm test runs 47 checks with no keys.");
await wait(4000);
await page.mouse.wheel(0, 900);
await wait(6000);
// 9. Close
await page.goto(`${BASE}/`);
await caption(page, "Fillmark — you saw one price, you got another. Now you know the difference. · Data by Coingecko API");
await wait(6000);
await ctx.close();
await browser.close();
const f = readdirSync("video/raw").find((x) => x.endsWith(".webm"));
if (f) renameSync(`video/raw/${f}`, "video/walkthrough.webm");
console.log("saved video/walkthrough.webm");
