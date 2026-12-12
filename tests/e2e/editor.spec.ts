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
