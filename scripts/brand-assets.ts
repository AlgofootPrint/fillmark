// Renders brand PNGs from the SVG mark: apple-icon (180), icon-512, OG image (1200x630), and a legibility sheet.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const svg = readFileSync("public/icon.svg", "utf8");
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage();
const shot = async (html: string, w: number, h: number, path: string) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.screenshot({ path, omitBackground: false });
};
const img = (s: number) => `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${s}" height="${s}" style="display:block">`;
await shot(`<body style="margin:0">${img(180)}</body>`, 180, 180, "public/apple-icon.png");
await shot(`<body style="margin:0">${img(512)}</body>`, 512, 512, "public/icon-512.png");
const fonts = `<link href="https://fonts.googleapis.com/css2?family=Sora:wght@300;400;500&family=Geist+Mono&family=Geist:wght@400;500&display=swap" rel="stylesheet">`;
const cells = (n: number, lit: number) =>
  Array.from({ length: n }, (_, i) => `<span style="display:inline-block;width:14px;height:44px;margin-right:5px;border-radius:3px;background:${i < lit ? "#0b100e" : "#eef2f0"};border:1px solid ${i < lit ? "#0b100e" : "#e5ebe8"}"></span>`).join("");
const dots = `background-image:radial-gradient(#dfe7e2 1.2px, transparent 1.4px);background-size:24px 24px;`;
await shot(
  `<html><head>${fonts}</head><body style="margin:0;width:1200px;height:630px;background:#fff;${dots}color:#0b100e;font-family:Geist,sans-serif;position:relative;overflow:hidden">
  <div style="position:absolute;inset:0;background:radial-gradient(ellipse 60% 70% at 30% 40%, rgba(255,255,255,0) 0%, #fff 75%)"></div>
  <div style="position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:14px">${img(44)}<span style="font-family:Sora;font-weight:500;font-size:32px;letter-spacing:-0.03em">slipmark<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#22c55e;margin-left:3px;box-shadow:0 0 0 4px #e3f8ea"></span></span></div>
  <div style="position:absolute;left:72px;top:170px;font-family:Sora;font-weight:300;font-size:84px;line-height:1;letter-spacing:-0.04em">What Solana trading<br>apps <span style="color:#0b7a43;font-weight:400;background:linear-gradient(transparent 62%,#e3f8ea 62%,#e3f8ea 92%,transparent 92%)">really cost.</span></div>
  <div style="position:absolute;left:72px;top:418px">${cells(28, 15)}</div>
  <div style="position:absolute;left:72px;bottom:56px;right:72px;display:flex;justify-content:space-between;align-items:flex-end;border-top:1px solid #e5ebe8;padding-top:18px">
    <span style="font-size:21px;color:#39443f;max-width:760px">Fees measured from real swaps, execution vs the block before yours, every number recomputable.</span>
    <span style="font-family:'Geist Mono';font-size:14px;color:#39443f;border:1px solid #e5ebe8;border-radius:99px;padding:6px 14px;background:#fff">Data by Coingecko API</span>
  </div>
  </body></html>`,
  1200, 630, "public/og.png",
);
await shot(`<body style="margin:0;padding:16px;display:flex;gap:24px;align-items:end;background:#fff">${img(16)}${img(32)}${img(128)}<div style="background:#13130f;padding:16px;display:flex;gap:24px;align-items:end">${img(16)}${img(32)}${img(128)}</div></body>`, 560, 200, "hackathon/logo-sizes.png");
await browser.close();
console.log("ok");
