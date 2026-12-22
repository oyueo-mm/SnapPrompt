import { expect, test } from '@playwright/test';
import { drag, dropPng, exportPixel, toPage } from './helpers';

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

test('copied prompt says where each mark is and how to read the marks; both can be turned off', async ({ page }) => {
  await dropPng(page, 1000, 1000);
  // mark covering image px ~100..300 × ~500..700, measured from the page's own mapping
  const a = await toPage(page, 100, 500);
  const b = await toPage(page, 300, 700);
  await page.keyboard.press('r');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.type('버튼 키우기');
  await page.keyboard.press('Escape');
  await page.keyboard.press('x');
  await drag(page, [500, 120], [560, 160]);
  await page.keyboard.press('Escape');

  let text = await copyText(page);
  expect(text).toMatch(/1\. 버튼 키우기 \(위치: 가로 (9|10)~(30|31)%, 세로 (49|50)~(70|71)%\)/);
  expect(text).toContain('번호 원과 표시 도형은 제가 덧붙인 것');
  expect(text).toContain('1곳은 민감한 정보를 가린 것');
  expect(text).toContain('표시하지 않은 부분은 바꾸지 말아 주세요');

  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-header').click();
  await page.getByTestId('extra-positions').uncheck();
  await page.getByTestId('extra-guide').uncheck();
  await page.getByTestId('header-save').click();
  text = await copyText(page);
  expect(text).toContain('1. 버튼 키우기');
  expect(text).not.toContain('위치:');
  expect(text).not.toContain('※');
});

test('Claude Code target copies the image first and says which key pastes it', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [300, 300]);
  await page.keyboard.type('간격 줄이기');
  await page.keyboard.press('Escape');
  await page.getByTestId('target').selectOption('claudecode');
  await expect(page.getByTestId('mode')).toHaveValue('sequence');
  await page.getByTestId('copy-all').click();
  await expect(page.locator('.toast')).toContainText(/1\/2 이미지 복사됨.*Claude Code에서 이미지는 (Ctrl|Alt)\+V/);
});

test('instruction kind goes before its text in the copy, and survives undo/redo', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [300, 300]);
  await page.keyboard.type('저장 버튼이 안 눌림');
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: '지시사항 1 종류' }).selectOption('bug');
  const text = await copyText(page);
  expect(text).toMatch(/1\. \[버그\] 저장 버튼이 안 눌림/);
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('combobox', { name: '지시사항 1 종류' })).toHaveValue('');
});

const drawRectAt = async (page: import('@playwright/test').Page, x0: number, y0: number, x1: number, y1: number, text: string) => {
  const a = await toPage(page, x0, y0);
  const b = await toPage(page, x1, y1);
  await page.keyboard.press('r');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
};

test('number badge sits outside the marked box so it never covers what was marked', async ({ page }) => {
  await dropPng(page, 1200, 800, '#336699');
  await drawRectAt(page, 200, 200, 400, 300, '금액 확인');
  // just inside the box's top-left corner: still the screenshot, not the badge
  expect((await exportPixel(page, 208, 208)).px.slice(0, 3)).toEqual([0x33, 0x66, 0x99]);
  // just outside that corner, toward where the badge centre is: badge colour
  const out = (await exportPixel(page, 183, 191)).px; // badge centre ≈ (191,191), r = 12; left of the digit
  expect(out[0]).toBeGreaterThan(0xc0);
  expect(out[2]).toBeLessThan(0x80);
});

test('composite of a very long capture suggests sequence copy, and says what the positions refer to', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await dropPng(page, 800, 4000);
  await drawRectAt(page, 100, 100, 300, 200, '버튼 키우기');
  await page.getByTestId('target').selectOption('chatgpt');
  await expect(page.getByTestId('mode')).toHaveValue('composite');
  await page.getByTestId('copy-all').click();
  await expect(page.locator('.toast')).toContainText('연속 복사로 나눠 붙이면', { timeout: 15_000 });
  await expect(page.locator('.toast').getByRole('button', { name: '연속 복사' })).toBeVisible();
});
