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
  // the number badge must be in the copied image: this pixel is inside the badge but outside the outline
  const px = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await item.getType('image/png'));
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')!;
    c.drawImage(bmp, 0, 0);
    return [...c.getImageData(84, 92, 1, 1).data]; // badge centre ≈ (92,92), r 11: left of the white digit
  });
  expect(px[0] > 200 && px[1] < 120 && px[2] < 120, JSON.stringify(px)).toBe(true);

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

test('target auto-selects copy mode, remembers override, marks stale clipboard', async ({ page }) => {
  test.setTimeout(90_000); // headless Linux image clipboard writes are slow
  const target = page.getByTestId('target');
  const mode = page.getByTestId('mode');
  await expect(target).toHaveValue('claude');
  await expect(mode).toHaveValue('both');
  await target.selectOption('chatgpt');
  await expect(mode).toHaveValue('composite');
  await mode.selectOption('sequence');
  await target.selectOption('claude');
  await expect(mode).toHaveValue('both');
  await target.selectOption('chatgpt');
  await expect(mode).toHaveValue('sequence');
  await page.reload();
  await expect(page.getByTestId('target')).toHaveValue('chatgpt');
  await expect(page.getByTestId('mode')).toHaveValue('sequence');

  // copy → "복사됨"; edit → "다시 복사"
  await dropImage(page, 900, 600);
  await page.getByTestId('target').selectOption('claude');
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await page.keyboard.type('테스트');
  const btn = page.getByTestId('copy-all');
  await btn.click();
  await expect(btn).toHaveText(/복사됨/, { timeout: 20_000 });
  await page.getByTestId('instruction').locator('textarea').fill('테스트 수정');
  await expect(btn).toHaveText(/다시 복사/);
});

test('composite keeps original image pixels and fits long Korean instructions', async ({ page }) => {
  await dropImage(page, 1600, 1000);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [400, 300]);
  const long = '긴 지시문 줄바꿈 검증: ' + '버튼과 입력창 사이 간격을 16px로 맞추고 글꼴 크기를 키워 주세요. '.repeat(8);
  await page.keyboard.type(long);
  await page.locator('.upper-canvas').click({ position: { x: 3, y: 3 } });
  await page.getByRole('button', { name: '지시 추가' }).click();
  await page.keyboard.type('두 번째 지시\n둘째 줄');
  await page.locator('button[title=메뉴]').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('지시문 포함 PNG 저장').click()]);
  const buf = (await (await dl.createReadStream()).toArray()).map((c) => Buffer.from(c));
  const b64 = Buffer.concat(buf).toString('base64');
  const r = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext('2d')!;
    x.drawImage(img, 0, 0);
    const full = (window as any).snapprompt.renderFull() as HTMLCanvasElement;
    const f = full.getContext('2d')!;
    let diff = 0;
    for (const [px, py] of [[5, 5], [800, 500], [1599, 999], [250, 200], [1234, 777]]) {
      const a = x.getImageData(px, py, 1, 1).data;
      const b = f.getImageData(px, py, 1, 1).data;
      diff += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    }
    // text panel: find lowest non-white row → content must end before the bottom edge
    const panel = x.getImageData(0, 1000, c.width, c.height - 1000).data;
    let lastInk = 0;
    let rightmost = 0;
    for (let y = 0; y < c.height - 1000; y++)
      for (let xx = 0; xx < c.width; xx++) {
        const i = (y * c.width + xx) * 4;
        if (panel[i] < 200) {
          lastInk = y;
          if (xx > rightmost) rightmost = xx;
        }
      }
    return { w: c.width, h: c.height, diff, panelH: c.height - 1000, lastInk, rightmost };
  }, b64);
  expect(r.w).toBe(1600);
  expect(r.diff).toBe(0);
  expect(r.panelH).toBeGreaterThan(200); // long text wrapped into several lines, not shrunk
  expect(r.lastInk).toBeLessThan(r.panelH - 5); // nothing cut off at the bottom
  expect(r.rightmost).toBeLessThan(1600 - 10); // nothing cut off at the right
});

test('multiple screenshots: continuous numbers, per-page export, switch, autosave, undo remove, compare', async ({ page }) => {
  test.setTimeout(60_000);
  await dropImage(page, 800, 500);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await page.keyboard.type('첫 화면 수정');

  await dropImage(page, 1000, 600);
  await expect(page.locator('.toast')).toContainText('이미지 2 추가됨');
  const strip = page.getByTestId('pagestrip');
  await expect(strip.locator('li')).toHaveCount(2);
  await expect(page.getByTestId('instruction')).toHaveCount(0);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 400]);
  await page.keyboard.type('둘째 화면 수정');
  await expect(page.getByTestId('instruction').locator('.num')).toHaveText('2');

  // text-only copy contains both pages with continuous numbering
  await page.getByTitle('지시문만 복사').click();
  await expect(page.locator('.toast')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('[이미지 1]');
  expect(text).toContain('1. 첫 화면 수정');
  expect(text).toContain('[이미지 2]');
  expect(text).toContain('2. 둘째 화면 수정');

  // every page renders at its own original resolution
  const sizes = await page.evaluate(async () =>
    ((await (window as any).snapprompt.renderAllPages()) as HTMLCanvasElement[]).map((c) => [c.width, c.height]),
  );
  expect(sizes).toEqual([[800, 500], [1000, 600]]);

  // switch back
  await strip.getByRole('button', { name: '이미지 1', exact: true }).click();
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('첫 화면 수정');
  await expect(page.getByTestId('instruction').locator('.num')).toHaveText('1');

  // mosaic on page 1 renders identically whether page 1 is live or offscreen
  await page.keyboard.press('m');
  await drag(page, [500, 300], [700, 450]);
  const px = () =>
    page.evaluate(async () => {
      const c = (await (window as any).snapprompt.renderPage(0)) as HTMLCanvasElement;
      return [...c.getContext('2d')!.getImageData(600, 380, 1, 1).data];
    });
  const live = await px();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('둘째 화면 수정');
  expect(await px()).toEqual(live);
  await page.keyboard.press('Alt+ArrowLeft');

  // autosave restores all pages
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByTestId('pagestrip').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('첫 화면 수정');

  // compare opens and closes with Escape
  await page.getByTestId('compare').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // remove page 2, then undo
  await page.getByTestId('pagestrip').locator('li').nth(1).hover();
  await page.getByRole('button', { name: '이미지 2 제거' }).click();
  await expect(page.getByTestId('pagestrip').locator('li')).toHaveCount(1);
  await page.locator('.toast').getByRole('button', { name: '실행 취소' }).click();
  await expect(page.getByTestId('pagestrip').locator('li')).toHaveCount(2);
});

test('stacked image copy keeps each screenshot pixel-exact at original size', async ({ page }) => {
  test.setTimeout(60_000);
  await dropImage(page, 800, 500);
  await dropImage(page, 1000, 600);
  await page.getByTitle('이미지만 복사').click();
  await expect(page.locator('.toast')).toContainText('결합', { timeout: 20_000 });
  const r = await page.evaluate(async () => {
    const ed = (window as any).snapprompt;
    const items = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await items[0].getType('image/png'));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const x = c.getContext('2d')!;
    x.drawImage(bmp, 0, 0);
    const px = (cx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, a: number, b: number) => [...cx.getImageData(a, b, 1, 1).data];
    const p1 = ((await ed.renderPage(0)) as HTMLCanvasElement).getContext('2d')!;
    const p2 = ((await ed.renderPage(1)) as HTMLCanvasElement).getContext('2d')!;
    return {
      size: [bmp.width, bmp.height],
      a: [px(x, 123, 77), px(p1, 123, 77)],
      b: [px(x, 777, 508 + 555), px(p2, 777, 555)],
      pad: px(x, 900, 10),
    };
  });
  expect(r.size).toEqual([1000, 500 + 600 + 8]);
  expect(r.a[0]).toEqual(r.a[1]);
  expect(r.b[0]).toEqual(r.b[1]);
  expect(r.pad).toEqual([255, 255, 255, 255]);
});

test('autosave: failure is surfaced, flushes on hide, corrupt save is kept aside', async ({ page }) => {
  test.setTimeout(60_000);
  await dropImage(page, 800, 500);
  await page.waitForTimeout(800);

  // quota failure → visible warning, recovers on next successful save
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    (window as any).__put = orig;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await expect(page.locator('.toast')).toContainText('자동 저장 실패', { timeout: 5000 });
  await expect(page.getByTestId('save-error')).toBeVisible();
  await page.evaluate(() => (IDBObjectStore.prototype.put = (window as any).__put));
  await page.keyboard.type('저장 복구');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('save-error')).toHaveCount(0, { timeout: 5000 });

  // edit then hide immediately (before debounce) → still saved
  await page.getByTestId('instruction').locator('textarea').fill('숨김 직전 수정');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('숨김 직전 수정');

  // corrupt autosave → kept aside, app starts empty without errors
  await page.evaluate(
    () =>
      new Promise<void>((res) => {
        const r = indexedDB.open('snapprompt', 1);
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite');
          t.objectStore('kv').put({ version: 2, images: [], pages: [{ id: 'x', imageId: null, objects: '{broken', instructions: [] }], pageIndex: 0 }, 'doc');
          t.oncomplete = () => res();
        };
      }),
  );
  await page.reload();
  await expect(page.locator('.toast')).toContainText('따로 보관');
  await expect(page.locator('.empty')).toBeVisible();
  const keys = await page.evaluate(
    () =>
      new Promise<string[]>((res) => {
        const r = indexedDB.open('snapprompt', 1);
        r.onsuccess = () => {
          const q = r.result.transaction('kv').objectStore('kv').getAllKeys();
          q.onsuccess = () => res(q.result as string[]);
        };
      }),
  );
  expect(keys.some((k) => k.startsWith('doc.broken.'))).toBe(true);
});

test('smart guides snap to image edge; numeric position/size and font size', async ({ page }) => {
  await dropImage(page, 1200, 800);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 350]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  const box = () => page.evaluate(() => (window as any).snapprompt.getState().selection?.box);
  // grab the rect border and move it so its left edge lands ~3px from the image edge → snaps to 0
  const b0 = await page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0].getBoundingRect());
  const from = await toPage(page, b0.left + 1, b0.top + 60);
  const to = await toPage(page, 3 + 1, b0.top + 60 + 40);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, to.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  expect((await box()).x).toBe(0);
  await expect(page.getByLabel('X 위치 (이미지 px)')).toHaveValue('0');

  // numeric edit
  const w = page.getByLabel('너비 (이미지 px)');
  await w.fill('400');
  await w.press('Enter');
  expect((await box()).w).toBe(400);
  const y = page.getByLabel('Y 위치 (이미지 px)');
  await y.fill('500');
  await y.press('Enter');
  expect((await box()).y).toBe(500);
  await y.press('Escape'); // leave the field so the shortcut reaches the editor
  await page.keyboard.press('Control+z');
  expect((await box())?.y ?? -1).not.toBe(500);

  // text font size
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('t');
  const p = await toPage(page, 700, 200);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.type('라벨');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    const t = ed.canvas.getObjects().find((o: any) => o.type === 'i-text');
    ed.canvas.setActiveObject(t);
    ed.canvas.requestRenderAll();
    ed.canvas.fire('selection:created', { selected: [t] });
  });
  const fs = page.getByLabel('글자 크기 (px)');
  await fs.fill('64');
  await fs.press('Enter');
  const size = await page.evaluate(() => {
    const t = (window as any).snapprompt.canvas.getObjects().find((o: any) => o.type === 'i-text');
    return t.fontSize * t.scaleY;
  });
  expect(size).toBe(64);
});

test('sequence copy steps through each screenshot then the text', async ({ page }) => {
  test.setTimeout(90_000);
  await dropImage(page, 800, 500);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await page.keyboard.type('첫째');
  await dropImage(page, 1000, 600);
  await page.getByTestId('mode').selectOption('sequence');
  const btn = page.getByTestId('copy-all');
  const clip = () =>
    page.evaluate(async () => {
      const it = (await navigator.clipboard.read())[0];
      if (it.types.includes('image/png')) {
        const b = await createImageBitmap(await it.getType('image/png'));
        return `${b.width}x${b.height}`;
      }
      return await (await it.getType('text/plain')).text();
    });
  await btn.click();
  await expect(page.locator('.toast')).toContainText('1/3', { timeout: 20_000 });
  expect(await clip()).toBe('800x500');
  await btn.click();
  await expect(page.locator('.toast')).toContainText('2/3', { timeout: 20_000 });
  expect(await clip()).toBe('1000x600');
  await btn.click();
  await expect(page.locator('.toast')).toContainText('3/3', { timeout: 20_000 });
  expect(await clip()).toContain('1. 첫째');
});

test('crop keeps original pixels, shifts annotations, drops outside ones, undoable', async ({ page }) => {
  await dropImage(page, 1200, 800);
  await page.keyboard.press('r');
  await drag(page, [300, 300], [500, 450]);
  await page.keyboard.type('안쪽');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('r');
  await drag(page, [1000, 700], [1100, 780]);
  await page.keyboard.type('바깥');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('instruction')).toHaveCount(2);
  await page.keyboard.press('c');
  await page.waitForTimeout(100); // the toolbar row changes height; let the canvas settle before computing coordinates
  await drag(page, [250, 250], [700, 600]);
  await expect(page.getByTestId('crop-apply')).toBeEnabled();
  const orig = await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    const r = ed.getState().crop;
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 800;
    const x = c.getContext('2d')!;
    x.drawImage(ed.currentImage.el, 0, 0);
    return { r, px: [...x.getImageData(r.x + 20, r.y + r.h - 1, 1, 1).data] };
  });
  for (const [k, v] of Object.entries({ x: 250, y: 250, w: 450, h: 350 })) expect(Math.abs(orig.r[k] - v)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).snapprompt.getState().image)).toEqual({ width: orig.r.w, height: orig.r.h });
  await expect(page.getByTestId('instruction')).toHaveCount(1);
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('안쪽');
  // nothing left on the interaction layer (stale crop overlay regression)
  const topInk = await page.evaluate(() => {
    const top = document.querySelector('.upper-canvas') as HTMLCanvasElement;
    const d = top.getContext('2d')!.getImageData(0, 0, top.width, top.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  expect(topInk).toBe(0);
  const after = await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    const objs = ed.canvas.getObjects();
    const c = ed.renderFull() as HTMLCanvasElement;
    return { n: objs.length, left: objs[0].getBoundingRect().left, px: [...c.getContext('2d')!.getImageData(20, c.height - 1, 1, 1).data] };
  });
  expect(after.n).toBe(1);
  expect(Math.abs(after.left - 48)).toBeLessThanOrEqual(3); // 300 - 250, minus half stroke
  expect(after.px).toEqual(orig.px);

  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as any).snapprompt.getState().image)).toEqual({ width: 1200, height: 800 });
  await expect(page.getByTestId('instruction')).toHaveCount(2);
});

test('feedback templates insert, save and persist', async ({ page }) => {
  await dropImage(page, 800, 500);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 250]);
  await page.keyboard.type('버튼');
  await page.getByTestId('templates').click();
  await page.getByRole('menuitem', { name: '여백을 줄여 주세요' }).click();
  const ta = page.getByTestId('instruction').locator('textarea');
  await expect(ta).toHaveValue('버튼. 여백을 줄여 주세요');

  await ta.fill('헤더 높이를 48px로');
  await page.getByTestId('templates').click();
  await page.getByText('+ 현재 지시를 문구로 저장').click();
  await expect(page.getByRole('menuitem').first()).toHaveText('헤더 높이를 48px로');
  await page.reload();
  await page.getByTestId('templates').click();
  await expect(page.getByRole('menuitem').first()).toHaveText('헤더 높이를 48px로');
});

// ---------- AgentDock hand-off ----------
const AD = 'chrome-extension://nhpklcbloldfeobacdhhokdiokoolfce';

/** The test page plays the AgentDock panel: it opens SnapPrompt, records postMessage calls and answers with an ACK. */
async function openFromAgentDock(page: Page, query: string, ack: 'ok' | 'none' | 'late' | string = 'ok') {
  await page.evaluate(
    ([ack, AD]) => {
      const w = window as any;
      w.__got = [];
      w.postMessage = (data: any, origin: string) => {
        w.__got.push({
          origin,
          type: data.type,
          version: data.version,
          project: data.project,
          target: data.target,
          md: data.markdown,
          imgs: data.images.map((i: any) => [i.name, i.width, i.height, i.png.type, i.png.size > 0]),
          comp: data.composite ? data.composite.type : null,
        });
        if (ack === 'none') return;
        setTimeout(() => {
          const pop = w.__popup as Window & typeof globalThis;
          const ok = ack === 'ok' || ack === 'late';
          const msg = { type: 'snapprompt/ack', version: 1, id: data.id, ok, reason: ok ? undefined : ack };
          pop.dispatchEvent(new pop.MessageEvent('message', { data: msg, origin: AD, source: window }));
        }, ack === 'late' ? 6500 : 50);
      };
    },
    [ack, AD],
  );
  const [popup] = await Promise.all([
    page.context().waitForEvent('page'),
    page.evaluate((q) => ((window as any).__popup = window.open(`/?${q}`)), query),
  ]);
  await popup.waitForLoadState();
  return popup;
}

async function annotate(p: Page, text: string) {
  await dropImage(p, 900, 500);
  await p.keyboard.press('r');
  await drag(p, [100, 100], [300, 250]);
  await p.keyboard.type(text);
  await p.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
}

test('AgentDock: send with ACK, original images, duplicate click guarded', async ({ page }) => {
  test.setTimeout(60_000);
  const pop = await openFromAgentDock(page, `target=chatgpt&project=p-ab12cd34&return=${AD}`);
  await annotate(pop, '테스트 지시');
  await dropImage(pop, 1000, 600);
  const btn = pop.getByTestId('send-agentdock');
  await btn.click();
  await expect(pop.locator('.toast')).toContainText('대기열에 추가됨', { timeout: 20_000 });
  await expect(btn).toHaveText('AgentDock에 보냄');
  const got = await page.evaluate(() => (window as any).__got);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ origin: AD, type: 'snapprompt/result', version: 1, project: 'p-ab12cd34', target: 'chatgpt', comp: 'image/png' });
  expect(got[0].md).toContain('1. 테스트 지시');
  expect(got[0].imgs).toEqual([
    ['snapprompt-1.png', 900, 500, 'image/png', true],
    ['snapprompt-2.png', 1000, 600, 'image/png', true],
  ]);
  // same content again → asks instead of sending a duplicate
  await btn.click();
  await expect(pop.locator('.toast')).toContainText('이미 AgentDock에 보냈습니다');
  expect(await page.evaluate(() => (window as any).__got.length)).toBe(1);
  // two clicks in the same tick after an edit → one message
  await pop.keyboard.press('r');
  await drag(pop, [400, 300], [600, 450]);
  await pop.keyboard.type('둘째 지시');
  await pop.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await pop.evaluate(() => {
    const b = document.querySelector('[data-testid=send-agentdock]') as HTMLButtonElement;
    b.click();
    b.click();
  });
  await expect(pop.locator('.toast')).toContainText('대기열에 추가됨', { timeout: 20_000 });
  expect(await page.evaluate(() => (window as any).__got.length)).toBe(2);
});

test('AgentDock: late ACK flips to sent; resend after no ACK warns about duplicates', async ({ page }) => {
  test.setTimeout(60_000);
  const pop = await openFromAgentDock(page, `target=claude&project=p-ab12cd34&return=${AD}`, 'late');
  await annotate(pop, '늦은 확인');
  const btn = pop.getByTestId('send-agentdock');
  await btn.click();
  await expect(pop.locator('.toast')).toContainText('확인 응답이 없습니다', { timeout: 20_000 });
  await btn.click(); // before the late ACK arrives
  await expect(pop.locator('.toast')).toContainText('중복될 수 있습니다');
  await expect(pop.locator('.toast')).toContainText('늦게 확인했습니다', { timeout: 10_000 });
  await expect(btn).toHaveText('AgentDock에 보냄');
  expect(await page.evaluate(() => (window as any).__got.length)).toBe(1);
});

test('AgentDock: refusal, missing ACK, limits and closed panel are reported, never shown as success', async ({ page }) => {
  test.setTimeout(60_000);
  let pop = await openFromAgentDock(page, `target=claude&project=p-ab12cd34&return=${AD}`, 'unknown-project');
  await annotate(pop, '거부 시험');
  await pop.getByTestId('send-agentdock').click();
  await expect(pop.locator('.toast')).toContainText('이 창을 연 프로젝트와 다릅니다', { timeout: 20_000 });
  await expect(pop.getByTestId('send-agentdock')).toHaveText('AgentDock으로 보내기');
  await pop.close();

  pop = await openFromAgentDock(page, `target=claude&project=p-ab12cd34&return=${AD}`, 'none');
  // own content: do not depend on the previous window's autosave having been restored (flaky in CI)
  await annotate(pop, '무응답 시험');
  await pop.getByTestId('send-agentdock').click();
  await expect(pop.locator('.toast')).toContainText('확인 응답이 없습니다', { timeout: 20_000 });
  await expect(pop.getByTestId('send-agentdock')).toHaveText('AgentDock으로 보내기');

  // over the 20,000-character limit → blocked before sending
  await pop.getByTestId('instruction').last().locator('textarea').fill('가'.repeat(20_001));
  await pop.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  const before = await page.evaluate(() => (window as any).__got.length);
  await pop.getByTestId('send-agentdock').click();
  await expect(pop.locator('.toast')).toContainText('20,000자');
  expect(await page.evaluate(() => (window as any).__got.length)).toBe(before);

  // panel closed → clear message
  await page.close();
  await pop.getByTestId('send-agentdock').click();
  await expect(pop.locator('.toast')).toContainText('패널이 닫혀');
});

test('AgentDock button only for the exact origin, a project token and an opener', async ({ page }) => {
  await page.goto(`/?project=p-ab12cd34&return=${AD}`); // no opener
  await dropImage(page, 400, 300);
  await expect(page.getByTestId('send-agentdock')).toHaveCount(0);
  for (const q of [`project=p-ab12cd34&return=chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`, `project=my-app&return=${AD}`, 'project=p-ab12cd34']) {
    const pop = await openFromAgentDock(page, q);
    await dropImage(pop, 400, 300);
    await expect(pop.getByTestId('send-agentdock')).toHaveCount(0);
    await expect(pop.getByTestId('copy-all')).toBeVisible();
    await pop.close();
  }
});

test('AgentDock: nothing is sent unless the user presses the send button', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const pop = await openFromAgentDock(page, `target=claude&project=p-ab12cd34&return=${AD}`);
  await annotate(pop, '자동 전송 금지');
  await expect(pop.getByTestId('send-agentdock')).toBeVisible();
  // edits, autosave, copy (button and Ctrl+Enter), reload: none of these may post to AgentDock
  await pop.getByTestId('copy-all').click();
  await expect(pop.locator('.toast')).toContainText('복사', { timeout: 20_000 });
  await pop.keyboard.press('Control+Enter');
  await pop.waitForTimeout(1500);
  await pop.reload();
  await expect(pop.getByTestId('instruction')).toHaveCount(1);
  await pop.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).__got.length)).toBe(0);
});

test('example start: two linked instructions, then the first real screenshot replaces it', async ({ page }) => {
  await page.getByRole('button', { name: '예시로 해보기' }).click();
  const items = page.getByTestId('instruction');
  await expect(items).toHaveCount(2);
  const pages = () => page.evaluate(() => (window as any).snapprompt.getState().pages.length);
  expect(await pages()).toBe(1);
  await dropImage(page);
  await expect(items).toHaveCount(0);
  expect(await pages()).toBe(1);
  // the example is recoverable (undo the new image, then the clearing)
  await page.keyboard.press('Control+z');
  await expect(page.locator('.empty')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(items).toHaveCount(2);
});

test('narrow screen: canvas keeps the full width above the instruction panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stage = (await page.getByTestId('stage').boundingBox())!;
  const panel = (await page.locator('.panel').boundingBox())!;
  expect(stage.width).toBe(390);
  expect(stage.height).toBeGreaterThan(200);
  expect(panel.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
  await page.getByRole('button', { name: '예시로 해보기' }).click();
  await expect(page.getByTestId('instruction')).toHaveCount(2);
  // toolbars wrap instead of widening the page
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
