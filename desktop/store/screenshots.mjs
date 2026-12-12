/* global process, URL, console, window, document, indexedDB, DataTransfer, File, DragEvent */
// Store listing screenshots (1920×1080) from the built editor. Run from repo root after `npm run build`:
//   npx vite preview --port 4173 & node desktop/store/screenshots.mjs
// Uses a synthetic mock page as the screenshot subject (no real user data).
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:4173/';
const out = new URL('./screenshots/', import.meta.url).pathname;
await import('node:fs').then((fs) => fs.mkdirSync(out, { recursive: true }));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'ko-KR' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const page = await ctx.newPage();
await page.goto(base);
await page.evaluate(() => indexedDB.deleteDatabase('snapprompt'));
await page.reload();

// synthetic "app under review": a sign-up form with a few deliberate layout problems
await page.evaluate(async () => {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 1000;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f6fa'; x.fillRect(0, 0, 1600, 1000);
  x.fillStyle = '#1f2a44'; x.fillRect(0, 0, 1600, 72);
  x.fillStyle = '#fff'; x.font = 'bold 28px sans-serif'; x.fillText('Acme Dashboard', 32, 46);
  x.fillStyle = '#fff'; x.fillRect(400, 140, 800, 700);
  x.strokeStyle = '#d5dbe6'; x.strokeRect(400, 140, 800, 700);
  x.fillStyle = '#1f2a44'; x.font = 'bold 34px sans-serif'; x.fillText('Create account', 460, 220);
  const field = (y, label) => { x.fillStyle = '#5b6578'; x.font = '20px sans-serif'; x.fillText(label, 460, y); x.strokeStyle = '#c3cad8'; x.strokeRect(460, y + 14, 680, 56); };
  field(290, 'Email'); field(400, 'Password'); field(520, 'Confirm password');
  x.fillStyle = '#2d6cdf'; x.fillRect(460, 690, 300, 64);
  x.fillStyle = '#fff'; x.font = 'bold 24px sans-serif'; x.fillText('Sign up', 560, 731);
  x.fillStyle = '#9aa3b2'; x.font = '15px sans-serif'; x.fillText('By continuing you agree to the terms', 800, 728);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const dt = new DataTransfer();
  dt.items.add(new File([blob], 'form.png', { type: 'image/png' }));
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
});
await page.locator('.empty').waitFor({ state: 'detached' });

async function toPage(ix, iy) {
  const box = await page.locator('.upper-canvas').boundingBox();
  const v = await page.evaluate(() => window.snapprompt.canvas.viewportTransform);
  return { x: box.x + ix * v[0] + v[4], y: box.y + iy * v[3] + v[5] };
}
async function drag(a, b) {
  const p = await toPage(...a), q = await toPage(...b);
  await page.mouse.move(p.x, p.y); await page.mouse.down();
  await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up();
}
const blank = () => page.locator('.upper-canvas').click({ position: { x: 3, y: 3 } });

await page.keyboard.press('r');
await drag([450, 680], [770, 764]);
await page.keyboard.type('가입 버튼을 입력창과 같은 너비로 늘려 주세요');
await blank();
await page.keyboard.press('o');
await drag([790, 700], [1150, 745]);
await page.keyboard.type('약관 문구가 너무 흐립니다. 대비를 높여 주세요');
await blank();
await page.keyboard.press('a');
await drag([1300, 260], [1150, 330]);
await page.keyboard.type('입력창 사이 간격을 24px로 통일');
await blank();
await page.keyboard.press('v');
await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
await page.waitForTimeout(300);
await page.screenshot({ path: out + '1-annotate.png' });

await browser.close();
console.log('saved to', out);
