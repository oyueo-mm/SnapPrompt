import { expect, test } from '@playwright/test';
import { drag, dropPng } from './helpers';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [100, 300], [300, 450]);
  await page.keyboard.type('파란색으로');
  await page.keyboard.press('Escape');
});

test('deleting a written instruction can be undone from the notice', async ({ page }) => {
  const item = page.getByTestId('instruction');
  await item.hover();
  await page.getByRole('button', { name: '지시사항 1 삭제' }).click();
  await expect(item).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText('지시 1번을 삭제했습니다');
  await page.locator('.toast').getByRole('button', { name: '실행 취소' }).click();
  await expect(item.locator('textarea')).toHaveValue('파란색으로');
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length)).toBe(1);
});

test('copying says which marks have no instruction and leads there; marks to keep are not reported', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [500, 300], [700, 450]);
  await page.keyboard.press('Escape');
  await page.getByTestId('mode').selectOption('text');
  await page.getByTestId('copy-all').click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText('지시문 복사됨 · 2번은 지시가 비어 있음'); // copied anyway
  await toast.getByRole('button', { name: '지시 입력' }).click();
  await expect(page.getByRole('textbox', { name: '지시사항 2' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByLabel('지시사항 2 종류').selectOption('keep');
  await page.getByTestId('copy-all').click();
  await expect(toast).toHaveText('지시문 복사됨');
});

test('a notice stays while the pointer is on it', async ({ page }) => {
  await page.getByTestId('mode').selectOption('text');
  await page.getByTestId('copy-all').click();
  const toast = page.locator('.toast');
  await expect(toast).toHaveText('지시문 복사됨');
  await toast.hover();
  await page.waitForTimeout(2600); // longer than the notice normally lasts
  await expect(toast).toBeVisible();
  await page.mouse.move(5, 300);
  await expect(toast).toHaveCount(0, { timeout: 4000 });
});
