import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto("http://localhost:3000" + process.argv[2], { waitUntil: "networkidle" });
await page.waitForTimeout(7000);
const out = await page.evaluate(() => {
  const res: string[] = [];
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const r = (el as HTMLElement).getBoundingClientRect();
    if (r.right > window.innerWidth + 1) {
      let p: HTMLElement | null = el.parentElement, clipped = false;
      while (p) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "hidden" || o === "scroll") { clipped = true; break; } p = p.parentElement; }
      if (!clipped) res.push(`${el.tagName}.${(el as HTMLElement).className} right=${Math.round(r.right)}`);
    }
  }
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    const cs = getComputedStyle(el);
    if ((cs.overflowX === "auto" || cs.overflowX === "hidden" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) {
      res.push(`HIDDEN-SCROLL ${el.tagName}.${el.className} hides ${el.scrollWidth - el.clientWidth}px`);
    }
  }
  return res.slice(0, 15);
});
console.log(out.join("\n"));
await browser.close();
