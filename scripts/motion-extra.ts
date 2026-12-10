// Samples the newer motion from the browser's own animation timeline (Web Animations API).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const out: Record<string, unknown> = {};
for (const reduced of [false, true]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  await page.goto("http://localhost:3000/report?demo=1");
  await page.waitForSelector(".headline-figure", { timeout: 90000 });
  const r: Record<string, unknown> = {};
  r.headlineMeterDelaysMs = await page.$$eval(".hcell.on", (els) => els.map((e) => getComputedStyle(e).animationDelay).slice(0, 6).concat(["…"], els.map((e) => getComputedStyle(e).animationDelay).slice(-2)));
  r.scanLine = await page.evaluate(() =>
    document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "scan").map((a) => ({ delay: a.effect!.getTiming().delay, duration: a.effect!.getTiming().duration, pseudo: (a.effect as KeyframeEffect).pseudoElement })),
  );
  r.ledgerMeterStaggerMs = await page.$$eval(".ledger tr.row", (rows) => Array.from(rows[1].querySelectorAll(".cell.on")).map((c) => getComputedStyle(c).animationDelay));
  await page.locator(".ledger tr.row").nth(1).click();
  await page.waitForTimeout(100);
  r.drawerBrackets = await page.evaluate(() =>
    document.getAnimations({ subtree: true } as GetAnimationsOptions).filter((a) => { const t = (a.effect as KeyframeEffect).target as Element; return t?.classList?.contains("calc-wrap"); }).map((a) => ({ pseudo: (a.effect as KeyframeEffect).pseudoElement, name: (a as CSSAnimation).animationName, duration: a.effect!.getTiming().duration })),
  );
  await page.goto("http://localhost:3000/drills");
  await page.locator("#missing-hop button").click();
  await page.waitForSelector("#missing-hop .pass-glow", { timeout: 60000 });
  r.passGlow = await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "pass-glow").map((a) => ({ duration: a.effect!.getTiming().duration, iterations: a.effect!.getTiming().iterations })));
  out[reduced ? "reducedMotion" : "default"] = r;
  await page.close();
}
writeFileSync("hackathon/visual/motion-extra.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
await browser.close();
