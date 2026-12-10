import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto("http://localhost:3000/report?demo=1", { waitUntil: "networkidle" });
await page.waitForSelector(".headline-figure", { timeout: 60000 });
await page.waitForTimeout(1500);
// Detail crops only: sticky chrome would be stitched mid-image by a full-page capture, so it is unstuck here (not in the product).
await page.addStyleTag({ content: ".site-head,.report-index{position:static !important}" });
for (const [sel, name] of [[".chart", "mob-chart"], [".guard-table", "mob-guard"], [".ledger", "mob-ledger"]] as const) {
  const el = page.locator(sel).first();
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  await page.screenshot({ path: `hackathon/visual/${name}.png`, clip: { x: 0, y: box.y + (await page.evaluate(() => scrollY)), width: 390, height: Math.min(box.height + 40, 900) }, fullPage: true });
}
await browser.close();
console.log("ok");
