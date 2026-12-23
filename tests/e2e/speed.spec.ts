import { expect, test } from '@playwright/test';

test('a large blur is computed once per area and zoom, looks the same as in the export, and follows its mark', async ({ page }) => {
  await page.goto('/');
  const r = await page.evaluate(async () => {
    const ed = (window as any).snapprompt;
    const c = document.createElement('canvas');
    c.width = 4000;
    c.height = 2400;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 40; i++) {
      x.fillStyle = i % 2 ? '#203040' : '#e0a060';
      x.fillRect(i * 100, 0, 100, 2400);
    }
    await ed.addImage(await new Promise((res) => c.toBlob((b) => res(b!))));
    ed.setTool('blur');
    ed.addAtCenter();
    const cv = ed.canvas;
    const o = cv.getActiveObject();
    cv.discardActiveObject();

    let blurs = 0;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: any[]) {
      if (this.filter !== 'none') blurs++;
      return (draw as any).apply(this, a);
    } as any;
    const frames = (n: number) => {
      const before = blurs;
      for (let i = 0; i < n; i++) {
        cv.relativePan({ x: 1, y: 0 });
        cv.renderAll();
      }
      return blurs - before;
    };
    cv.renderAll();
    const panning = frames(5);

    const full = ed.renderFull() as HTMLCanvasElement;
    const afterExport = frames(3);
    // zoomed out on screen vs. export at the same image points
    const at = (px: number, py: number) => {
      const v = cv.viewportTransform;
      const d = cv.getRetinaScaling();
      const s = cv.getContext().getImageData(Math.round((px * v[0] + v[4]) * d), Math.round((py * v[3] + v[5]) * d), 1, 1).data;
      const e = full.getContext('2d')!.getImageData(px, py, 1, 1).data;
      return Math.max(...[0, 1, 2].map((k) => Math.abs(s[k] - e[k])));
    };
    cv.renderAll();
    const cx = o.left + o.width / 2;
    const cy = o.top + o.height / 2;
    const mid = Math.round(cx / 100) * 100 + 50; // middle of a stripe: no edge under the sampled pixel
    const diff = [-200, -100, 0, 100, 200].map((dx) => at(mid + dx, Math.round(cy)));

    o.set({ left: o.left + 150 });
    const moved = frames(1);
    return { panning, afterExport, diff, moved };
  });
  expect(r.panning).toBe(0);
  expect(r.afterExport).toBe(0);
  expect(Math.max(...r.diff)).toBeLessThanOrEqual(6);
  expect(r.moved).toBe(1);
});
