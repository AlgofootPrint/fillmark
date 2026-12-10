import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [w, name] of [[1440, "desk"], [390, "mob"]] as const) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
  await page.goto("http://localhost:3000/report?demo=1", { waitUntil: "networkidle" });
  await page.waitForSelector(".ruler", { timeout: 60000 });
  await page.waitForTimeout(2000);
  await page.locator(".headline > div").first().screenshot({ path: `hackathon/visual/ruler-${name}.png` });
  await page.close();
}
await browser.close();
console.log("ok");
