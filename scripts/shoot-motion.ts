// Frame strips proving the motion choreography (and that reduced-motion skips it).
import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
async function strip(url: string, sel: string, times: number[], out: string, reduced = false) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const frames: string[] = [];
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(sel, { timeout: 90000 });
  const t0 = Date.now();
  for (const t of times) {
    const wait = t - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const buf = await page.locator(sel).first().screenshot();
    frames.push(`<figure style="margin:0"><img src="data:image/png;base64,${buf.toString("base64")}" style="width:340px;display:block;border:1px solid #d8d4c6"><figcaption style="font:12px monospace;color:#555;margin-top:4px">t≈${t}ms${reduced ? " (reduced motion)" : ""}</figcaption></figure>`);
  }
  await page.setViewportSize({ width: 1440, height: 400 });
  await page.setContent(`<body style="margin:12px;display:flex;gap:10px;background:#fff">${frames.join("")}</body>`);
  await page.screenshot({ path: out, fullPage: true });
  await page.close();
}
await strip("http://localhost:3000/", ".hero-figure", [0, 300, 600, 900, 1500], "hackathon/visual/motion-hero.png");
await strip("http://localhost:3000/report?demo=1", ".headline-figure", [0, 200, 450, 700, 1100], "hackathon/visual/motion-countup.png");
await strip("http://localhost:3000/report?demo=1", ".headline-figure", [0, 300], "hackathon/visual/motion-countup-reduced.png", true);
await browser.close();
console.log("ok");
