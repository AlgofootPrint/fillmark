import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
// Usage: tsx scripts/shoot.ts <outDir> <path> [path...]   — captures desktop 1440x900 and mobile 390x844, full page.
const [out, ...paths] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const p of paths) {
  for (const [name, vp] of [["desk", { width: 1440, height: 900 }], ["mob", { width: 390, height: 844 }]] as const) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1, colorScheme: process.env.DARK ? "dark" : "light", reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:3000${p}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(Number(process.env.WAIT ?? 800));
    if (process.env.CLICK) { await page.locator(process.env.CLICK).first().click().catch(() => {}); await page.waitForTimeout(500); }
    const slug = p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";
    await page.screenshot({ path: `${out}/${slug}-${name}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(slug, name, "overflowX", overflow, errors.length ? "ERRORS " + errors.join(" | ").slice(0, 300) : "");
    await page.close();
  }
}
await browser.close();
