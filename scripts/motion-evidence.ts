// Records motion from the browser's own timeline (DOM samples + Web Animations API), with and without reduced motion.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const out: Record<string, unknown> = {};
for (const reduced of [false, true]) {
  const page = await browser.newPage({ reducedMotion: reduced ? "reduce" : "no-preference" });
  await page.addInitScript(() => {
    (window as any).__s = [];
    document.addEventListener("DOMContentLoaded", () =>
      new MutationObserver(() => {
        const el = document.querySelector(".headline-figure span");
        if (el) (window as any).__s.push([Math.round(performance.now()), el.textContent]);
      }).observe(document.body, { subtree: true, childList: true, characterData: true }),
    );
  });
  await page.goto("http://localhost:3000/report?demo=1");
  await page.waitForSelector(".headline-figure", { timeout: 90000 });
  await page.waitForTimeout(1500);
  const s = (await page.evaluate(() => (window as any).__s)) as [number, string][];
  const rowsTotal = await page.locator(".ledger tr.row").count();
  const rowsInBefore = await page.locator(".ledger tr.row.in").count();
  const spanBefore = await page.locator(".ledger tr.row").last().locator(".gap .span").evaluate((e) => getComputedStyle(e).transform);
  for (let y = 0; y < 12; y++) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(600);
  const rowsInAfter = await page.locator(".ledger tr.row.in").count();
  const spanAfter = await page.locator(".ledger tr.row").last().locator(".gap .span").evaluate((e) => getComputedStyle(e).transform);
  const vals = s.map((x) => x[1]);
  await page.goto("http://localhost:3000/");
  const anims = await page.evaluate(() =>
    document.getAnimations().map((a) => {
      const t = (a.effect as KeyframeEffect).target as Element;
      const timing = a.effect!.getTiming();
      return { target: t?.getAttribute("class") ?? t?.tagName, name: (a as CSSAnimation).animationName, delay: timing.delay, duration: timing.duration };
    }),
  );
  out[reduced ? "reducedMotion" : "default"] = {
    ledgerDrawIn: { rowsTotal, rowsInBeforeScroll: rowsInBefore, rowsInAfterScroll: rowsInAfter, lastRowGapTransformBefore: spanBefore, lastRowGapTransformAfter: spanAfter },
    countUpFrames: s.length,
    first: vals.slice(0, 3),
    last: vals.at(-1),
    anyNegative: vals.some((v) => v.startsWith("−")),
    heroAnimations: anims.filter((a) => /ex-|hero|reveal/.test(String(a.target)) || /grow|pop|fade|rise/.test(String(a.name))).slice(0, 12),
  };
  await page.close();
}
writeFileSync("hackathon/visual/motion-evidence.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
await browser.close();
