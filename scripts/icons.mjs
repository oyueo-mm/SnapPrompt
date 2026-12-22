// Draws every app icon from the two SVGs below (large with "1", simplified for 24px and under).
// Run from the repo root: node scripts/icons.mjs   (needs Playwright's Chromium; output is committed)
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const TOP = '#f0565b', BOTTOM = '#d5353b';
const grad = (h) => `<linearGradient id="t" x1="0" y1="0" x2="0" y2="${h}" gradientUnits="userSpaceOnUse"><stop stop-color="${TOP}"/><stop offset="1" stop-color="${BOTTOM}"/></linearGradient>`;

// numbered badge + marked area, the same shape the editor draws on a screenshot
const glyph = `
  <mask id="gap"><rect width="512" height="512" fill="#fff"/><circle cx="180" cy="186" r="127" fill="#000"/></mask>
  <rect x="180" y="186" width="236" height="218" rx="42" fill="none" stroke="#fff" stroke-width="40" mask="url(#gap)"/>
  <circle cx="180" cy="186" r="101" fill="#fff"/>
  <path d="M150 157 L189 126 H207 V247 H176 V168 L150 188 Z" fill="${BOTTOM}" stroke="${BOTTOM}" stroke-width="6" stroke-linejoin="round"/>`;
const svg = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">${body}</svg>`;

const LARGE = svg(512, `${grad(512)}<rect x="12" y="12" width="488" height="488" rx="112" fill="url(#t)"/>${glyph}`);
// drawn on a 16px grid so the edges stay sharp in the tray, title bar and browser tab
const SMALL = svg(16, `${grad(16)}<rect width="16" height="16" rx="3.5" fill="url(#t)"/><path d="M9.5 5H12.5Q13 5 13 5.5V12.5Q13 13 12.5 13H5.5Q5 13 5 12.5V9.5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="5" cy="5" r="3" fill="#fff"/>`);
// no rounded corners, content inside the maskable safe zone
const MASKABLE = svg(512, `${grad(512)}<rect width="512" height="512" fill="url(#t)"/><g transform="translate(256 256) scale(.78) translate(-258 -255)">${glyph}</g>`);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const page = await browser.newPage();
/** PNG of w×h with the icon centred at `size` px (default: fills the height). */
async function png(w, h = w, size = Math.min(w, h), art = size <= 24 ? SMALL : LARGE) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}img{position:absolute;left:${Math.round((w - size) / 2)}px;top:${Math.round((h - size) / 2)}px;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml,${encodeURIComponent(art)}">`,
  );
  await page.evaluate(() => globalThis.document.querySelector('img').decode());
  return page.screenshot({ omitBackground: true });
}

// web + PWA
writeFileSync('public/favicon.svg', SMALL + '\n');
writeFileSync('public/icons/icon-192.png', await png(192));
writeFileSync('public/icons/icon-512.png', await png(512));
writeFileSync('public/icons/icon-maskable-512.png', await png(512, 512, 512, MASKABLE));

// Tauri: the first .ico layer is also the tray and window icon, so 32px goes first
const T = 'desktop/src-tauri/icons/';
for (const [name, s] of [['32x32', 32], ['64x64', 64], ['128x128', 128], ['128x128@2x', 256], ['icon', 512]]) writeFileSync(`${T}${name}.png`, await png(s));
const layers = [];
for (const s of [32, 16, 20, 24, 40, 48, 64, 256]) layers.push([s, await png(s)]);
const head = Buffer.alloc(6 + 16 * layers.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(layers.length, 4);
let at = head.length;
layers.forEach(([s, data], i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s % 256, o);
  head.writeUInt8(s % 256, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(data.length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += data.length;
});
writeFileSync(`${T}icon.ico`, Buffer.concat([head, ...layers.map(([, d]) => d)]));

// MSIX: scale-* for high-DPI displays, unplated targetsize-* so the taskbar shows no coloured plate.
// pack.ps1 indexes these names into resources.pri; without it Windows only sees the unqualified files.
const A = 'desktop/msix/Assets/';
mkdirSync(A, { recursive: true });
for (const f of readdirSync(A)) if (f.endsWith('.png')) rmSync(A + f);
for (const scale of [100, 125, 150, 200, 400]) {
  const px = (n) => Math.round((n * scale) / 100);
  const q = scale === 100 ? '' : `.scale-${scale}`;
  writeFileSync(`${A}Square44x44Logo${q}.png`, await png(px(44)));
  writeFileSync(`${A}StoreLogo${q}.png`, await png(px(50)));
  writeFileSync(`${A}Square150x150Logo${q}.png`, await png(px(150), px(150), px(96)));
  writeFileSync(`${A}Wide310x150Logo${q}.png`, await png(px(310), px(150), px(96)));
}
for (const s of [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]) {
  const data = await png(s);
  for (const form of ['', '_altform-unplated', '_altform-lightunplated']) writeFileSync(`${A}Square44x44Logo.targetsize-${s}${form}.png`, data);
}

// Partner Center listing logo
writeFileSync('desktop/store/store-logo-300.png', await png(300));
await browser.close();
