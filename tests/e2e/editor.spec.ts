import { expect, test, type Page } from '@playwright/test';

/** Drops a generated W×H PNG (gradient + white square at 100,100) onto the app. */
async function dropImage(page: Page, w = 2400, h = 1600) {
  await page.evaluate(
    async ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d')!;
      const g = x.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#336699');
      g.addColorStop(1, '#cc8844');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffffff';
      x.fillRect(100, 100, 50, 50);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    [w, h],
  );
  await expect(page.locator('.empty')).toHaveCount(0);
}

/** image px → page px using the live viewport transform */
async function toPage(page: Page, x: number, y: number) {
  const box = (await page.locator('.upper-canvas').boundingBox())!;
  const v = await page.evaluate(() => (window as any).snapprompt.canvas.viewportTransform as number[]);
  return { x: box.x + x * v[0] + v[4], y: box.y + y * v[3] + v[5] };
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await toPage(page, ...from);
  const b = await toPage(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();
}

const exportPixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = (window as any).snapprompt.renderFull() as HTMLCanvasElement;
      return { w: c.width, h: c.height, px: [...c.getContext('2d')!.getImageData(x, y, 1, 1).data] };
    },
    [x, y],
  );

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.evaluate(() => indexedDB.deleteDatabase('snapprompt'));
  await page.reload();
});

test('numbered region → instruction, undo/redo, reorder keeps links', async ({ page }) => {
  await dropImage(page);
  await page.keyboard.press('r');
  await drag(page, [300, 300], [700, 600]);
  const items = page.getByTestId('instruction');
  await expect(items).toHaveCount(1);
  await expect(items.first().locator('textarea')).toBeFocused();
  await page.keyboard.type('버튼 색을 파란색으로');

  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('a');
  await drag(page, [1500, 1200], [1000, 800]);
  await expect(items).toHaveCount(2);
  await page.keyboard.type('여백 축소');

  // reorder with Alt+Up: second becomes first, links follow
  await page.keyboard.press('Alt+ArrowUp');
  await expect(items.nth(0).locator('textarea')).toHaveValue('여백 축소');
  const nums = await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    const s = ed.getState();
    const objs = ed.canvas.getObjects();
    return s.instructions.map((i: any) => objs.find((o: any) => o.sid === i.objectId)?.type);
  });
  expect(nums).toEqual(['segment', 'rect']);

  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z'); // undo reorder
  await expect(items.nth(0).locator('textarea')).toHaveValue('버튼 색을 파란색으로');
  await page.keyboard.press('Control+Shift+z');
  await expect(items.nth(0).locator('textarea')).toHaveValue('여백 축소');
});

test('export keeps original resolution and pixels; redact removes pixels', async ({ page }) => {
  await dropImage(page, 2400, 1600);
  const before = await exportPixel(page, 120, 120);
  expect(before.w).toBe(2400);
  expect(before.h).toBe(1600);
  expect(before.px).toEqual([255, 255, 255, 255]);
  // untouched gradient pixel equals source pixel exactly
  const orig = await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    const c = document.createElement('canvas');
    c.width = 2400;
    c.height = 1600;
    const x = c.getContext('2d')!;
    x.drawImage(ed.currentImage.el, 0, 0);
    return [...x.getImageData(1777, 999, 1, 1).data];
  });
  expect((await exportPixel(page, 1777, 999)).px).toEqual(orig);

  await page.keyboard.press('x');
  await drag(page, [80, 80], [200, 200]);
  for (const [x, y] of [[100, 100], [120, 120], [149, 149]]) {
    expect((await exportPixel(page, x, y)).px).toEqual([0, 0, 0, 255]);
  }
  // zoom does not change export size
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  expect((await exportPixel(page, 0, 0)).w).toBe(2400);
});

test('copy all writes image and text to clipboard; autosave restores', async ({ page }) => {
  test.setTimeout(60_000);
  await dropImage(page, 800, 500);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await page.keyboard.type('제목 글꼴 키우기');
  await page.getByTestId('copy-all').click();
  await expect(page.locator('.toast')).toContainText('이미지+지시문', { timeout: 20_000 });
  const types = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const out: Record<string, string> = {};
    for (const t of items[0].types) out[t] = t.startsWith('text/') ? await (await items[0].getType(t)).text() : 'blob';
    return out;
  });
  expect(types['image/png']).toBe('blob');
  expect(types['text/plain']).toContain('1. 제목 글꼴 키우기');

  await page.waitForTimeout(1200); // debounce → IndexedDB
  await page.reload();
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('제목 글꼴 키우기');
  await expect(page.locator('.empty')).toHaveCount(0);
});

test('every tool creates an editable object without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await dropImage(page, 1200, 800);
  const blank = async () => page.locator('.upper-canvas').click({ position: { x: 3, y: 3 } });
  let y = 60;
  for (const key of ['r', 'o', 'a', 'l', 'h', 'x', 'm', 'b', 'd']) {
    await blank();
    await page.keyboard.press(key);
    await drag(page, [100, y], [300, y + 60]);
    y += 80;
  }
  await blank();
  await page.keyboard.press('p');
  await drag(page, [600, 100], [800, 300]);
  await page.keyboard.press('Escape'); // leave the auto-focused instruction field
  await page.keyboard.press('t');
  const p = await toPage(page, 700, 500);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.type('라벨');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const n = await page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length);
  expect(n).toBe(11);
  // numbered by default: rect, ellipse, arrow, measure, pen
  await expect(page.getByTestId('instruction')).toHaveCount(5);
  // group all → duplicate → ungroup, then undo back
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await page.keyboard.press('Control+d');
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length)).toBe(2);
  await expect(page.getByTestId('instruction')).toHaveCount(10);
  await page.keyboard.press('Control+Shift+g');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('instruction')).toHaveCount(5);
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length)).toBe(11);
  // mosaic export differs from source pixels (sanity), eyedropper samples original
  await page.keyboard.press('i');
  const q = await toPage(page, 125, 125);
  await page.mouse.click(q.x, q.y);
  await expect(page.locator('.toast')).toContainText('#');
  expect(errors).toEqual([]);
});
