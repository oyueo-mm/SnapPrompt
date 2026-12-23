import { expect, test } from '@playwright/test';
import { drag, dropPng, exportPixel, makePng, selectObject, toPage } from './helpers';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.evaluate(() => {
    indexedDB.deleteDatabase('snapprompt');
    localStorage.clear();
  });
  await page.reload();
});

const copyText = async (page: import('@playwright/test').Page) => {
  await page.getByTitle('지시문만 복사').click();
  await expect(page.locator('.toast')).toContainText('복사');
  return page.evaluate(() => navigator.clipboard.readText());
};

test('rotation and stroke width by number, undoable', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.press('Escape');
  await selectObject(page, 0);
  const obj = () =>
    page.evaluate(() => {
      const o = (window as any).snapprompt.canvas.getObjects()[0];
      const c = o.getCenterPoint();
      return { angle: o.angle, sw: o.strokeWidth, cx: Math.round(c.x), cy: Math.round(c.y) };
    });
  const before = await obj();
  const ang = page.getByLabel('회전 각도 (°)');
  await ang.fill('30');
  await ang.press('Enter');
  const rotated = await obj();
  expect(rotated.angle).toBe(30);
  expect([rotated.cx, rotated.cy]).toEqual([before.cx, before.cy]); // rotates about its centre
  await ang.fill('-90');
  await ang.press('Enter');
  expect((await obj()).angle).toBe(270);
  await expect(ang).toHaveValue('270');

  const sw = page.getByLabel('선 두께 직접 입력 (px, 1–100)');
  await sw.fill('7');
  await sw.press('Enter');
  expect((await obj()).sw).toBe(7);
  await sw.fill('500'); // out of range → ignored
  await sw.press('Enter');
  expect((await obj()).sw).toBe(7);

  await sw.press('Escape');
  await page.keyboard.press('Control+z');
  expect((await obj()).sw).not.toBe(7);
});

test('measurement converts to CSS px at the chosen screen scale and remembers it', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('d');
  await drag(page, [100, 400], [500, 400]);
  const item = page.getByTestId('instruction').first().locator('textarea');
  await expect(item).toHaveValue(/^측정: 거리 \d+px/);
  const d = Number((await item.inputValue()).match(/거리 (\d+)px/)![1]);
  expect(Math.abs(d - 400)).toBeLessThanOrEqual(2); // pointer → image px rounding at fit zoom
  await page.keyboard.press('Escape');
  await selectObject(page, 0);
  await page.getByTestId('dpr').selectOption('2');
  await expect(item).toHaveValue(/≈ CSS \d+px \(가로 \d+, 세로 0\) @2x$/);
  const css = Number((await item.inputValue()).match(/CSS (\d+)px/)![1]);
  expect(Math.abs(css - d / 2)).toBeLessThanOrEqual(1);
  const text = await copyText(page);
  expect(text).toContain(`CSS ${css}px`);
  expect(text).toContain('화면 배율 2x로 나눈 환산값');

  await page.waitForTimeout(600); // autosave debounce
  await page.reload();
  await expect(item).toHaveValue(new RegExp(`CSS ${css}px`)); // autosaved text
  await selectObject(page, 0);
  await expect(page.getByTestId('dpr')).toHaveValue('2'); // remembered scale
  await page.getByTestId('dpr').selectOption('1');
  await expect(item).toHaveValue(`측정: 거리 ${d}px (가로 ${d}px, 세로 0px)`);
});

test('custom prompt header with {n}, reset to default', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type('여백 줄이기');
  await page.keyboard.press('Escape');
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-header').click();
  await page.getByTestId('header-text').fill('React 프로젝트입니다. 스크린샷 {n}장을 보고 고쳐 주세요.');
  await page.getByTestId('header-save').click();
  let text = await copyText(page);
  expect(text.split('\n')[0]).toBe('React 프로젝트입니다. 스크린샷 1장을 보고 고쳐 주세요.');
  expect(text).toContain('1. 여백 줄이기');

  await page.waitForTimeout(600); // autosave debounce
  await page.reload();
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-header').click();
  await expect(page.getByTestId('header-text')).toHaveValue(/React 프로젝트/);
  await page.getByRole('button', { name: '기본값' }).click();
  text = await copyText(page);
  expect(text.split('\n')[0]).toBe('첨부한 스크린샷에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.');
});

test('replace image keeps annotations and instructions, undo restores the old image', async ({ page }) => {
  await dropPng(page, 1200, 800, '#336699');
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type('제목 굵게');
  await page.keyboard.press('Escape');
  const old = await exportPixel(page, 10, 10);

  const png = await makePng(page, 1200, 800, '#cc3300');
  await page.getByTitle('메뉴').click();
  await page.getByTestId('replace-input').setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.toast')).toContainText('교체');
  const now = await exportPixel(page, 10, 10);
  expect(now.px.slice(0, 3)).toEqual([0xcc, 0x33, 0x00]);
  expect(now.w).toBe(1200);
  await expect(page.getByTestId('instruction')).toHaveCount(1);
  await expect(page.getByTestId('instruction').first().locator('textarea')).toHaveValue('제목 굵게');
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length)).toBe(1);
  expect(await page.evaluate(() => (window as any).snapprompt.getState().pages.length)).toBe(1);

  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  expect((await exportPixel(page, 10, 10)).px).toEqual(old.px);
});

test('align, distribute and match size of several objects, undoable', async ({ page }) => {
  await dropPng(page);
  for (const [a, b] of [
    [[100, 100], [250, 160]],
    [[420, 300], [480, 420]],
    [[800, 200], [900, 260]],
  ] as [[number, number], [number, number]][]) {
    await page.keyboard.press('Escape');
    await page.keyboard.press('r');
    await drag(page, a, b);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  const boxes = () =>
    page.evaluate(() =>
      (window as any).snapprompt.canvas.getObjects().map((o: any) => {
        const r = o.getBoundingRect();
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      }),
    );
  const before = await boxes();
  const align = page.getByTestId('align');
  await align.selectOption('top');
  const top = await boxes();
  expect(new Set(top.map((b: any) => b.y)).size).toBe(1);
  expect(top[0].y).toBe(Math.min(...before.map((b: any) => b.y)));
  expect(top.map((b: any) => b.x)).toEqual(before.map((b: any) => b.x));

  await align.selectOption('distH');
  const d = (await boxes()).sort((a: any, b: any) => a.x - b.x);
  // unrounded: rounding each edge on its own can add up to more than the 1px allowed here
  const [g1, g2] = await page.evaluate(() => {
    const r = (window as any).snapprompt.canvas.getObjects().map((o: any) => o.getBoundingRect());
    r.sort((a: any, b: any) => a.left - b.left);
    return [r[1].left - (r[0].left + r[0].width), r[2].left - (r[1].left + r[1].width)];
  });
  expect(Math.abs(g1 - g2)).toBeLessThanOrEqual(1);
  expect(d[0].x).toBe(before[0].x);

  await align.selectOption('sameW');
  const w = await boxes();
  expect(w.map((b: any) => Math.abs(b.w - w[0].w) <= 1)).toEqual([true, true, true]);
  await expect(page.getByTestId('instruction')).toHaveCount(3); // links untouched

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await boxes()).toEqual(before);
});

test('clicking a number badge selects its shape and focuses its instruction', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [300, 300], [600, 500]);
  await page.keyboard.type('첫째');
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await drag(page, [700, 300], [900, 500]);
  await page.keyboard.type('둘째');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  expect(await page.evaluate(() => (window as any).snapprompt.getState().selection)).toBeNull();

  // badge of the first shape is centred on its top-left corner, mostly outside the shape
  const p = await toPage(page, 300 - 7, 300 - 7);
  await page.mouse.click(p.x, p.y);
  const sel = await page.evaluate(() => {
    const ed = (window as any).snapprompt;
    return { sids: ed.getState().selection?.sids, first: ed.canvas.getObjects()[0].sid };
  });
  expect(sel.sids).toEqual([sel.first]);
  await expect(page.getByTestId('instruction').first().locator('textarea')).toBeFocused();
  await expect(page.getByTestId('instruction').first()).toHaveClass(/active/);

  // empty-area click still clears the selection
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  expect(await page.evaluate(() => (window as any).snapprompt.getState().selection)).toBeNull();
});

test('gap between two selected objects, added as an instruction', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [300, 200]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await drag(page, [400, 300], [500, 400]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  const b = await page.evaluate(() =>
    (window as any).snapprompt.canvas.getObjects().map((o: any) => {
      const r = o.getBoundingRect();
      return { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height };
    }),
  );
  const h = Math.round(b[1].l - b[0].r);
  const v = Math.round(b[1].t - b[0].b);
  await expect(page.getByTestId('gap')).toHaveText(`↔ ${h} ↕ ${v}`);
  await page.getByTestId('gap').click();
  const items = page.getByTestId('instruction');
  await expect(items).toHaveCount(3);
  await expect(items.nth(2).locator('textarea')).toHaveValue(`간격: 가로 ${h}px, 세로 ${v}px`);
});

test('number badge can be dragged away from its shape; kept in export, undo and autosave', async ({ page }) => {
  await dropPng(page, 1200, 800, '#336699');
  await page.keyboard.press('r');
  await drag(page, [300, 300], [600, 500]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  const red = (px: number[]) => px[0] > 200 && px[1] < 120 && px[2] < 120;
  // default badge just outside the top-left corner: centre (291,291), r 12; sample left of the white digit
  expect(red((await exportPixel(page, 283, 291)).px)).toBe(true);

  await drag(page, [291, 291], [148, 648]);
  const off = await page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0].badgeOffset);
  expect(Math.abs(off.x - -143)).toBeLessThanOrEqual(3);
  expect(Math.abs(off.y - 357)).toBeLessThanOrEqual(3);
  const oldPx = (await exportPixel(page, 283, 291)).px;
  expect(red(oldPx), JSON.stringify(oldPx)).toBe(false);
  expect(red((await exportPixel(page, 283 + off.x, 291 + off.y)).px)).toBe(true); // and drawn at its new place
  // the shape itself did not move, and no rubber-band selection happened
  const box = await page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0].getBoundingRect());
  expect(Math.round(box.left)).toBeLessThanOrEqual(300);
  expect(await page.evaluate(() => (window as any).snapprompt.getState().selection?.count)).toBe(1);

  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0]?.badgeOffset)).toEqual(off);
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await drag(page, [291 + off.x, 291 + off.y], [301 + off.x, 291 + off.y]); // small move again
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0].badgeOffset)).toEqual(off);
});

test('selecting something moves neither the toolbar, the image nor the instruction list', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [300, 300], [600, 500]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  const layout = async () => [
    await page.locator('.toolbar').boundingBox(),
    await page.getByTitle('메뉴').boundingBox(),
    await page.getByTestId('stage').boundingBox(),
    await page.getByTestId('instruction').boundingBox(),
  ];
  const l0 = await layout();
  const before = await toPage(page, 300, 300);
  await selectObject(page, 0);
  const bar = page.getByRole('toolbar', { name: '선택 개체 속성' });
  await expect(bar).toBeVisible();
  expect(await layout()).toEqual(l0);
  // at fit zoom the bar leaves the whole image reachable
  const b = (await bar.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual((await toPage(page, 0, 0)).y);
  await expect.poll(async () => Math.round((await toPage(page, 300, 300)).y)).toBe(Math.round(before.y));
  // dragging the selected shape right after selecting still moves it by the pointer delta
  const a = await toPage(page, 450, 300);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 50, a.y + 50, { steps: 4 });
  await page.mouse.up();
  const z = await page.evaluate(() => (window as any).snapprompt.canvas.getZoom());
  const box = await page.evaluate(() => (window as any).snapprompt.getState().selection.box);
  expect(Math.abs(box.y - (298 + 50 / z))).toBeLessThanOrEqual(8); // pointer rounding at fit zoom
});

test('adding the next capture offers a before/after comparison with the previous one', async ({ page }) => {
  await dropPng(page, 1200, 800, '#336699');
  await page.waitForTimeout(200);
  await expect(page.locator('.toast')).toHaveCount(0); // nothing to compare with yet
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type('버튼 정렬');
  await page.keyboard.press('Escape');
  await dropPng(page, 1200, 800, '#336688');
  await page.locator('.toast').getByRole('button', { name: '이전과 비교' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('이미지 1');
  await expect(dlg).toContainText('이미지 2');
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});

test('a drag whose moves were dropped (busy page) still draws the shape at the release point', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  const a = await toPage(page, 200, 200);
  const b = await toPage(page, 400, 300);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  // release far away with no move event in between
  await page.evaluate(([x, y]) => {
    const init = { clientX: x, clientY: y, bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
    const el = document.querySelector('.upper-canvas')!;
    el.dispatchEvent(new PointerEvent('pointerup', init));
    el.dispatchEvent(new MouseEvent('mouseup', init));
  }, [b.x, b.y]);
  await expect.poll(() => page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length)).toBe(1);
  const size = await page.evaluate(() => {
    const o = (window as any).snapprompt.canvas.getObjects()[0];
    return [Math.round(o.width), Math.round(o.height)];
  });
  expect(Math.abs(size[0] - 200) <= 2 && Math.abs(size[1] - 100) <= 2, `size ${size}`).toBe(true);
  await page.mouse.up();
  await expect(page.getByTestId('instruction')).toHaveCount(1);
});

test('everything to click is at least 24px, or spaced like it (WCAG 2.5.8)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [300, 300], [600, 500]);
  await page.keyboard.press('Escape');
  await selectObject(page, 0);
  await expect(page.getByRole('toolbar', { name: '선택 개체 속성' })).toBeVisible();
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, select, input:not([type=color]), [draggable=true]')]
      .filter((el) => el.offsetParent && !el.classList.contains('rm')) // .rm grows through ::after
      .map((el) => ({ what: el.title || el.className, w: el.offsetWidth, h: el.offsetHeight }))
      .filter((x) => x.w < 24 || x.h < 24),
  );
  expect(small).toEqual([]);
});
