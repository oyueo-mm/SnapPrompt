import { expect, type Page, test } from '@playwright/test';
import { drag, dropPng } from './helpers';

test.use({ locale: 'en-US' });

/** Korean text or tooltips anywhere on the page, apart from the language switch itself. */
const koreanLeft = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const ko = /[가-힣]/;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[lang="ko"]')) continue;
      for (const n of el.childNodes) if (n.nodeType === 3 && ko.test(n.textContent!)) out.push(n.textContent!);
      for (const a of ['title', 'aria-label', 'placeholder']) if (ko.test(el.getAttribute(a) ?? '')) out.push(el.getAttribute(a)!);
    }
    return out;
  });

test('non-Korean browser: English screen and English prompt', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Mark up screenshots/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('to paste a screenshot')).toBeVisible();
  expect(await koreanLeft(page)).toEqual([]);

  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByTestId('instruction')).toHaveCount(2);
  await page.getByTitle('Menu').click();
  expect(await koreanLeft(page)).toEqual([]);
  await page.getByTestId('menu-header').click();
  expect(await koreanLeft(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByTestId('templates').click();
  expect(await koreanLeft(page)).toEqual([]);
  await page.evaluate(() => (window as any).snapprompt.selectAll()); // selection properties in the toolbar
  await expect(page.getByTestId('align')).toBeVisible();
  expect(await koreanLeft(page)).toEqual([]);
  await page.locator('.stage').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible();
  expect(await koreanLeft(page)).toEqual([]);
});

test('text copy is English', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [400, 300]);
  await page.keyboard.type('Make this blue');
  await page.getByTestId('mode').selectOption('text');
  await page.getByTestId('copy-all').click();
  await expect(page.getByRole('status')).toContainText('Instructions copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Please fix the numbered parts in the attached screenshot');
  expect(text).toMatch(/1\. Make this blue \(position: \d+~\d+% from left/);
  expect(text).not.toMatch(/[가-힣]/);
});

test('switching the language keeps the work and is remembered', async ({ page }) => {
  await page.goto('/?lang=en&target=chatgpt');
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [100, 100], [400, 300]);
  await page.keyboard.type('keep me');
  await page.getByTitle('Menu').click();
  await page.getByRole('menuitemradio', { name: '한국어' }).click();
  await expect(page.getByTestId('copy-all')).toHaveText(/전체 복사/);
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('keep me');
  expect(new URL(page.url()).search).toBe('?target=chatgpt');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
});
