import { expect, test } from '@playwright/test';
import { drag, dropPng, selectObject } from './helpers';

const objects = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).snapprompt.canvas.getObjects().length);

test('menu closes on Esc and on a press outside, and keys stay in the menu', async ({ page }) => {
  await page.goto('/');
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [500, 400]);
  await page.keyboard.press('Escape'); // leave the instruction field
  await selectObject(page, 0);
  const button = page.getByTitle('메뉴');
  const menu = page.getByRole('menu', { name: '메뉴' });

  await button.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Delete'); // would delete the selected mark
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('menu-new')).toBeFocused();
  await page.keyboard.press('ArrowUp'); // wraps to the last item
  await expect(page.getByRole('menuitem', { name: /의견 보내기/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await objects(page)).toBe(1);

  await button.click();
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await expect(menu).toHaveCount(0);

  await button.click();
  await button.click(); // the button itself toggles
  await expect(menu).toHaveCount(0);
});

test('menu: theme is chosen in place and Enter runs the focused item', async ({ page }) => {
  await page.goto('/');
  await page.getByTitle('메뉴').click();
  await page.getByRole('menuitemradio', { name: '다크' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByTitle('메뉴').click();
  await expect(page.getByRole('menuitemradio', { name: '다크' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '최근 작업' })).toBeVisible();
});
