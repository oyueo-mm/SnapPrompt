import { expect, test } from '@playwright/test';
import { drag, dropPng } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    indexedDB.deleteDatabase('snapprompt');
    localStorage.clear();
  });
  await page.reload();
});

const mark = async (page: import('@playwright/test').Page, text: string) => {
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
};

test('new work keeps the previous one in recent work; reopening swaps them', async ({ page }) => {
  await dropPng(page);
  await mark(page, '첫 작업 지시');
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-new').click();
  await expect(page.locator('.empty')).toBeVisible();
  await expect(page.locator('.toast')).toContainText('최근 작업에 보관');

  await dropPng(page, 800, 600, '#993333');
  await mark(page, '두 번째 지시');

  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-recent').click();
  const items = page.getByTestId('recent-list').locator('li');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('첫 작업 지시');
  await expect(items.first()).toContainText('이미지 1 · 지시 1');
  await expect(items.first().locator('img')).toHaveCount(1);
  await items.first().locator('.recent-open').click();

  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('첫 작업 지시');
  const size = await page.evaluate(() => (window as any).snapprompt.getState().image);
  expect(size).toEqual({ width: 1200, height: 800 });

  // the work that was open is now the one kept, and survives a reload
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('첫 작업 지시');
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-recent').click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('두 번째 지시');
  await items.first().getByRole('button', { name: /삭제/ }).click();
  await expect(items).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '최근 작업' })).toHaveCount(0);
});

test('the example is not kept; recent work opens from the empty screen', async ({ page }) => {
  await page.getByRole('button', { name: '예시로 해보기' }).click();
  await expect(page.locator('.empty')).toHaveCount(0);
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-new').click();
  await expect(page.locator('.empty')).toBeVisible();
  await page.getByTestId('empty-recent').click();
  await expect(page.getByTestId('recent-list').locator('li')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '최근 작업' })).toContainText('여기에 보관');
});

test('checking off an instruction renumbers the rest and leaves it out of copy and image', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [150, 150], [300, 250]);
  await page.keyboard.type('첫째');
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await drag(page, [400, 150], [550, 250]);
  await page.keyboard.type('둘째');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '지시사항 1 완료', exact: true }).click();
  const items = page.getByTestId('instruction');
  await expect(items.nth(0)).toHaveClass(/done/);
  await expect(items.nth(1).locator('.num')).toHaveText('1');
  const visible = () => page.evaluate(() => (window as any).snapprompt.canvas.getObjects().map((o: any) => o.visible));
  expect(await visible()).toEqual([false, true]);

  await page.getByTitle('지시문만 복사').click();
  await expect(page.locator('.toast')).toContainText('복사');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('1. 둘째');
  expect(text).not.toContain('첫째');

  // survives reload, and undo brings it back
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByTestId('instruction').nth(0)).toHaveClass(/done/);
  expect(await visible()).toEqual([false, true]);
  await page.getByRole('button', { name: /완료 취소/ }).click();
  await expect(page.getByTestId('instruction').nth(0).locator('.num')).toHaveText('1');
  await expect(page.getByTestId('instruction').nth(1).locator('.num')).toHaveText('2');
  expect(await visible()).toEqual([true, true]);
});
