import { expect, test } from '@playwright/test';
import { drag, dropPng, exportPixel, makePng, selectObject } from './helpers';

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
