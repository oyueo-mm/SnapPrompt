// Large-image performance & memory probe (local, not CI: timings depend on the machine).
//   npm run build && node scripts/perf-large.mjs            (CHROME_PATH=... to pick a browser)
// Generates test images in the page (no real screenshots), measures load / draw / export / PNG encode
// and JS heap via CDP. Prints one JSON line per size.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const SIZES = (process.env.SIZES ?? '3840x2160,7680x4320,10240x5760').split(',').map((s) => s.split('x').map(Number));
const port = 4179;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const chrome = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch(chrome ? { executablePath: chrome } : {});
try {
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, locale: 'ko-KR' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      const m = (await cdp.send('Performance.getMetrics')).metrics;
      return Math.round(m.find((x) => x.name === 'JSHeapUsedSize').value / 1048576);
    };
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://localhost:${port}/`);
    await page.evaluate(() => indexedDB.deleteDatabase('snapprompt'));
    await page.reload();
    const heap0 = await heap();
    const r = await page.evaluate(
      async ([w, h]) => {
        const ed = window.snapprompt;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#336699');
        g.addColorStop(1, '#cc8844');
        x.fillStyle = g;
        x.fillRect(0, 0, w, h);
        for (let i = 0; i < 400; i++) {
          x.fillStyle = `hsl(${i * 7},60%,50%)`;
          x.fillText('SnapPrompt perf 성능 측정', (i * 97) % w, (i * 53) % h);
        }
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        c.width = c.height = 0;
        const t = () => performance.now();
        let t0 = t();
        await ed.addImage(blob);
        const load = t() - t0;
        return { load };
      },
      [w, h],
    );
    // a few annotations with the real pointer, incl. mosaic/blur which re-sample the source image
    let t1 = Date.now();
    const box = await page.locator('.upper-canvas').boundingBox();
    const vt = await page.evaluate(() => window.snapprompt.canvas.viewportTransform);
    const at = (px, py) => [box.x + px * vt[0] + vt[4], box.y + py * vt[3] + vt[5]];
    for (const [i, key] of ['r', 'm', 'b', 'x'].entries()) {
      await page.keyboard.press('Escape');
      await page.keyboard.press(key);
      await page.mouse.move(...at(w * (0.05 + i * 0.22), h * 0.2));
      await page.mouse.down();
      await page.mouse.move(...at(w * (0.12 + i * 0.22), h * 0.3), { steps: 4 });
      await page.mouse.move(...at(w * (0.2 + i * 0.22), h * 0.45), { steps: 4 });
      await page.mouse.up();
    }
    const draw = Date.now() - t1;
    const r2 = await page.evaluate(
      async () => {
        const ed = window.snapprompt;
        const t = () => performance.now();
        let t0;
        const objects = ed.canvas.getObjects().length;
        ed.zoomTo(1);
        ed.canvas.renderAll(); // first frame at 100% (texture upload)
        t0 = t();
        for (let k = 0; k < 5; k++) {
          ed.canvas.relativePan({ x: -40, y: -20 });
          ed.canvas.renderAll();
        }
        const pan = (t() - t0) / 5;
        ed.fit();
        t0 = t();
        ed.canvas.renderAll();
        const fitFrame = t() - t0;
        t0 = t();
        const full = ed.renderFull();
        const render = t() - t0;
        t0 = t();
        const png = await new Promise((r) => full.toBlob(r, 'image/png'));
        const encode = t() - t0;
        return { objects, pan, fitFrame, render, encode, out: `${full.width}x${full.height}`, pngMB: +(png.size / 1048576).toFixed(1) };
      },
    );
    const heap1 = await heap();
    const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && !Number.isInteger(v) && k !== 'pngMB' ? Math.round(v) : v]));
    console.log(JSON.stringify({ size: `${w}x${h}`, ...round({ ...r, draw, ...r2 }), heapMB: { before: heap0, after: heap1 }, errors }));
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
