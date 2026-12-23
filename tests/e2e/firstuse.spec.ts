import { expect, type Page, test } from '@playwright/test';
import { drag, dropPng } from './helpers';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.locator('.empty')).toBeVisible(); // the editor listens from here on
});

const paste = (page: Page, kind: 'image' | 'text' | 'both') =>
  page.evaluate(async (kind) => {
    const dt = new DataTransfer();
    if (kind !== 'image') dt.setData('text/plain', '글자');
    if (kind !== 'text') {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 600;
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
      dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    }
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, kind);
const pages = (page: Page) => page.evaluate(() => (window as any).snapprompt.getState().pages.length as number);
const toast = (page: Page) => page.locator('.toast');

test('actions that cannot work yet say why', async ({ page }) => {
  await paste(page, 'text');
  await expect(toast(page)).toContainText('클립보드에 이미지가 없습니다');
  await page.keyboard.press('r');
  await page.mouse.click(300, 200);
  await expect(toast(page)).toContainText('먼저 스크린샷을 넣어 주세요');
  const prevented = await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['{}'], 'work.json', { type: 'application/json' }));
    return !window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  expect(prevented).toBe(true); // otherwise the browser leaves the editor to show the file
  await expect(toast(page)).toContainText('이미지 파일만');
});

test('the first screenshot is shown whole, also after the panel is hidden', async ({ page }) => {
  await dropPng(page, 1600, 1000);
  const margins = () =>
    page.evaluate(() => {
      const { canvas } = (window as any).snapprompt;
      const [z, , , , x] = canvas.viewportTransform;
      return Math.abs(x - (canvas.width - x - 1600 * z));
    });
  await expect.poll(margins).toBeLessThan(2);
  await page.keyboard.press('\\');
  await expect.poll(margins).toBeLessThan(2);
  // a view chosen by the user stays
  await page.evaluate(() => (window as any).snapprompt.zoomTo(1));
  await page.keyboard.press('\\');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as any).snapprompt.getState().zoom)).toBe(1);
});

test('a screenshot pasted while typing an instruction is added; text stays text', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type('크게');
  await paste(page, 'both');
  await page.waitForTimeout(200);
  expect(await pages(page)).toBe(1);
  await paste(page, 'image');
  await expect.poll(() => pages(page)).toBe(2);
  await page.getByTestId('pagestrip').getByRole('button', { name: '이미지 1', exact: true }).click();
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('크게');
});

test('dragging again after a shape offers the drawing tool', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await drag(page, [200, 500], [400, 600]);
  await toast(page).getByRole('button', { name: '영역 그리기' }).click();
  await drag(page, [200, 500], [400, 600]);
  await expect(page.getByTestId('instruction')).toHaveCount(2);
  // selecting marks by dragging around them gets no notice
  await page.waitForTimeout(100);
  await page.evaluate(() => (window as any).snapprompt.canvas.discardActiveObject());
  await drag(page, [150, 150], [500, 650]);
  expect(await page.evaluate(() => (window as any).snapprompt.canvas.getActiveObjects().length)).toBe(2);
  await expect(toast(page)).toHaveCount(0);
});

test('step-by-step copy: the button names the next part and starts over for other content', async ({ page }) => {
  await dropPng(page);
  await page.keyboard.press('r');
  await drag(page, [200, 200], [400, 300]);
  await page.keyboard.type('크게');
  await page.getByTestId('mode').selectOption('sequence');
  const btn = page.getByTestId('copy-all');
  await btn.click();
  await expect(btn).toHaveText(/다음 복사 2\/2/);
  await page.getByTestId('instruction').locator('textarea').fill('더 크게');
  await expect(btn).toHaveText(/다시 복사/);
  await btn.click();
  await expect(toast(page)).toContainText('1/2 이미지 복사됨');
  await expect(btn).toHaveText(/다음 복사 2\/2/);
  await btn.click();
  await expect(toast(page)).toContainText('2/2 지시문 복사됨');
  await expect(btn).toHaveText(/복사됨/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('더 크게');
  // new work does not offer to copy "again"
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-new').click();
  await expect(btn).toHaveText(/전체 복사/);
});

test('step-by-step copy started from the long-image notice continues with the main button', async ({ page }) => {
  await dropPng(page, 400, 1600);
  await page.keyboard.press('r');
  await drag(page, [50, 200], [300, 500]);
  await page.keyboard.type('크게');
  await page.getByTestId('mode').selectOption('composite');
  const btn = page.getByTestId('copy-all');
  await btn.click();
  await toast(page).getByRole('button', { name: '연속 복사' }).click();
  await expect(btn).toHaveText(/다음 복사 2\/2/);
  await btn.click();
  await expect(toast(page)).toContainText('2/2 지시문 복사됨');
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  test('the phone start screen offers choosing a screenshot, not Ctrl+V', async ({ page }) => {
    await expect(page.getByRole('button', { name: '스크린샷 고르기' })).toBeVisible();
    await expect(page.locator('.empty kbd').first()).toBeHidden();
  });
});
