import { expect, type Page } from '@playwright/test';

/** Generated W×H PNG (solid `color`, white square at 100,100) as a File inside the page, then dropped or returned. */
export async function makePng(page: Page, w: number, h: number, color: string): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([w, h, color]) => {
      const c = document.createElement('canvas');
      c.width = +w;
      c.height = +h;
      const x = c.getContext('2d')!;
      x.fillStyle = color as string;
      x.fillRect(0, 0, +w, +h);
      x.fillStyle = '#ffffff';
      x.fillRect(100, 100, 50, 50);
      return c.toDataURL('image/png').split(',')[1];
    },
    [w, h, color] as const,
  );
  return Buffer.from(b64, 'base64');
}

export async function dropPng(page: Page, w = 1200, h = 800, color = '#336699') {
  await page.evaluate(
    async ([w, h, color]) => {
      const c = document.createElement('canvas');
      c.width = +w;
      c.height = +h;
      const x = c.getContext('2d')!;
      x.fillStyle = color as string;
      x.fillRect(0, 0, +w, +h);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    [w, h, color] as const,
  );
  await expect(page.locator('.empty')).toHaveCount(0);
}

/** image px → page px using the live viewport transform */
export async function toPage(page: Page, x: number, y: number) {
  const box = (await page.locator('.upper-canvas').boundingBox())!;
  const v = await page.evaluate(() => (window as any).snapprompt.canvas.viewportTransform as number[]);
  return { x: box.x + x * v[0] + v[4], y: box.y + y * v[3] + v[5] };
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await toPage(page, ...from);
  const b = await toPage(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();
}

export const exportPixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = (window as any).snapprompt.renderFull() as HTMLCanvasElement;
      return { w: c.width, h: c.height, px: [...c.getContext('2d')!.getImageData(x, y, 1, 1).data] };
    },
    [x, y],
  );

/** Select a canvas object by index and let the UI see it. */
export const selectObject = (page: Page, i: number) =>
  page.evaluate((i) => {
    const ed = (window as any).snapprompt;
    const o = ed.canvas.getObjects()[i];
    ed.canvas.setActiveObject(o);
    ed.canvas.requestRenderAll();
    ed.canvas.fire('selection:created', { selected: [o] });
  }, i);
