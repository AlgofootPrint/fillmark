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
const fonts = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz@9..144&family=Geist+Mono&family=Geist:wght@400;500&display=swap" rel="stylesheet">`;
await shot(
  `<html><head>${fonts}</head><body style="margin:0;width:1200px;height:630px;background:#f4f2eb;color:#17160f;font-family:Geist,sans-serif;position:relative;overflow:hidden">
  <div style="position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:14px">${img(44)}<span style="font-family:Fraunces;font-size:36px;letter-spacing:-0.03em">fillmark</span></div>
  <div style="position:absolute;left:72px;top:168px;font-family:Fraunces;font-size:92px;line-height:0.98;letter-spacing:-0.03em">You saw one price.<br>You got <i style="color:#c63a17">another.</i></div>
  <div style="position:absolute;left:72px;bottom:64px;right:72px;display:flex;justify-content:space-between;align-items:flex-end;border-top:1.5px solid #17160f;padding-top:20px">
    <span style="font-size:22px;color:#4a473d;max-width:720px">Execution-quality reports for Solana wallets — every swap measured against the Coingecko arrival price.</span>
    <span style="font-family:'Geist Mono';font-size:15px;color:#4a473d;border:1px solid #d8d4c6;border-radius:99px;padding:6px 14px;background:#fbfaf6">Data by Coingecko API</span>
  </div>
  <svg style="position:absolute;right:72px;top:170px" width="300" height="200" viewBox="0 0 300 200"><line x1="0" y1="120" x2="300" y2="120" stroke="#b9b4a2" stroke-width="2"/><rect x="88" y="44" width="5" height="96" fill="#17160f"/><rect x="92" y="116" width="128" height="8" rx="4" fill="#c63a17"/><circle cx="222" cy="120" r="13" fill="#c63a17" stroke="#f4f2eb" stroke-width="4"/></svg>
  </body></html>`,
  1200, 630, "public/og.png",
);
await shot(`<body style="margin:0;padding:16px;display:flex;gap:24px;align-items:end;background:#fff">${img(16)}${img(32)}${img(128)}<div style="background:#13130f;padding:16px;display:flex;gap:24px;align-items:end">${img(16)}${img(32)}${img(128)}</div></body>`, 560, 200, "hackathon/logo-sizes.png");
await browser.close();
console.log("ok");
