import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
// 1. Report top (headline)
await page.goto("http://localhost:3000/report?demo=1", { waitUntil: "networkidle" });
await page.waitForSelector(".headline-figure", { timeout: 60000 });
await page.waitForTimeout(800);
await page.screenshot({ path: "docs/report.png", clip: { x: 0, y: 0, width: 1440, height: 900 } });
// 2. Proof drawer
const row = page.locator("tr.row").nth(1);
await row.click();
await page.waitForSelector(".proof");
await page.waitForTimeout(400);
const drawer = page.locator("tr.drawer");
await row.scrollIntoViewIfNeeded();
const sy = await page.evaluate(() => window.scrollY);
const rb = (await row.boundingBox())!;
const db = (await drawer.boundingBox())!;
await page.screenshot({ path: "docs/proof.png", clip: { x: rb.x, y: rb.y + sy - 8, width: rb.width, height: db.y + db.height - rb.y + 16 }, fullPage: true });
// 3. Drills
await page.goto("http://localhost:3000/drills", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Run all/ }).click();
await page.waitForFunction(() => document.querySelectorAll(".badge-ok, .badge-leak").length >= 7, null, { timeout: 120000 });
await page.waitForTimeout(500);
await page.screenshot({ path: "hackathon/shots-drills/drills-run-desk.png", fullPage: true });
const missing = page.locator("#missing-hop");
await missing.screenshot({ path: "docs/drill.png" });
console.log("badges", await page.locator(".badge-ok").count(), "pass,", await page.locator(".badge-leak").count(), "fail");
await browser.close();
