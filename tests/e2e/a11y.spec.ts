import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { dropPng } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    indexedDB.deleteDatabase('snapprompt');
    localStorage.clear();
  });
  await page.reload();
});

const objects = (page: Page) =>
  page.evaluate(() => (window as any).snapprompt.canvas.getObjects().map((o: any) => ({ type: o.type, x: Math.round(o.left), y: Math.round(o.top), w: Math.round(o.width), h: Math.round(o.height) })));
const tool = (page: Page) => page.evaluate(() => (window as any).snapprompt.getState().tool);

for (const theme of ['light', 'dark'] as const)
  test(`no WCAG A/AA violations found by axe (${theme})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: theme });
    const check = async (where: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await check('empty');
    await page.getByRole('button', { name: '예시로 해보기' }).click();
    await expect(page.getByTestId('instruction')).toHaveCount(2);
    await page.getByRole('button', { name: '지시사항 1 완료', exact: true }).click();
    await page.getByLabel('지시사항 1 종류').selectOption('keep');
    await check('instructions');
    await page.getByTestId('stage').focus();
    await page.keyboard.press('Control+a');
    await check('selection');
    await page.getByTitle('메뉴').click();
    await check('menu');
    await page.keyboard.press('Escape');
    for (const [open, name] of [['?', '단축키']] as const) {
      await page.getByTestId('stage').focus();
      await page.keyboard.press(open);
      await expect(page.getByRole('dialog', { name })).toBeVisible();
      await check(name);
      await page.keyboard.press('Escape');
    }
    await page.getByTitle('메뉴').click();
    await page.getByTestId('menu-header').click();
    await check('prompt settings');
    await page.keyboard.press('Escape');
    await dropPng(page, 800, 600); // takes the place of the example
    await dropPng(page, 1200, 800);
    await page.getByTestId('compare').click();
    await check('compare');
  });

test('marks can be added, moved, sized and picked with the keyboard alone', async ({ page }) => {
  await dropPng(page);
  const stage = page.getByTestId('stage');
  await stage.focus();
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  await page.keyboard.type('키보드로 추가');
  await expect(page.getByLabel('지시사항 1', { exact: true })).toHaveValue('키보드로 추가');
  const [a] = await objects(page);
  // in the middle of what is visible, a quarter of it in size
  expect(Math.abs(a.x + a.w / 2 - 600)).toBeLessThan(60);
  expect(Math.abs(a.y + a.h / 2 - 400)).toBeLessThan(40);
  expect(a.w).toBeGreaterThan(200);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowDown');
  expect((await objects(page))[0]).toMatchObject({ x: a.x + 10, y: a.y + 1 });

  for (const key of ['a', 'x']) {
    await stage.focus();
    await page.keyboard.press(key);
    await page.keyboard.press('Enter');
  }
  expect(await objects(page)).toHaveLength(3);
  const live = page.locator('.sr-only[aria-live]');
  await expect(live).toHaveText('가리기 선택됨');
  await stage.focus();
  await page.keyboard.press('Enter');
  await expect(live).toHaveText('표시 1번 선택됨');
  await page.keyboard.press('Shift+Enter');
  await expect(live).toHaveText('가리기 선택됨');

  await stage.focus();
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await page.keyboard.type('hello');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).snapprompt.canvas.getObjects().at(-1).text)).toBe('hello');
});

test('Space and Enter work on focused buttons; after a click they still act on the canvas', async ({ page }) => {
  await dropPng(page);
  const box = page.locator('[data-tool=rect]');
  await page.locator('[data-tool=crop]').focus();
  await page.keyboard.press('Tab');
  await expect(box).toBeFocused();
  await page.keyboard.press('Space');
  expect(await tool(page)).toBe('rect');

  // crop bar: Enter on "cancel" must cancel, not crop
  const size = () => page.evaluate(() => (window as any).snapprompt.getState().image);
  const pending = () => page.evaluate(() => (window as any).snapprompt.set({ crop: { x: 0, y: 0, w: 100, h: 100 } }));
  await page.keyboard.press('c');
  await pending();
  await page.getByTestId('crop-ocr').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '취소 (Esc)' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await tool(page)).toBe('select');
  expect(await size()).toEqual({ width: 1200, height: 800 });

  await page.locator('[data-tool=crop]').click();
  await pending();
  await page.keyboard.press('Enter');
  await expect.poll(size).toEqual({ width: 100, height: 100 });
});

test('dialogs hold the keyboard and give focus back; the canvas behind does not react', async ({ page }) => {
  await dropPng(page);
  await page.getByTestId('stage').focus();
  await page.keyboard.press('x');
  await page.keyboard.press('Enter');
  expect(await objects(page)).toHaveLength(1);

  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-recent').click();
  const dlg = page.getByRole('dialog', { name: '최근 작업' });
  await expect(dlg.getByRole('button', { name: '닫기' })).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('r');
  expect(await objects(page)).toHaveLength(1);
  expect(await tool(page)).toBe('select');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(page.getByTitle('메뉴')).toBeFocused();
});

test('screenshots are reordered with Alt+Shift+arrows', async ({ page }) => {
  await dropPng(page, 1200, 800);
  await dropPng(page, 800, 600, '#993333');
  const widths = () => page.evaluate(() => (window as any).snapprompt.allPages().map((p: any) => p.image.width));
  await expect.poll(widths).toEqual([1200, 800]);
  await page.getByTestId('stage').focus();
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  await expect.poll(widths).toEqual([800, 1200]);
});
