import { expect, type Page, test } from '@playwright/test';

/** OCR runs in the page from this site's own ./ocr/ files. Test image is drawn here (no real screenshots). */
async function textImage(page: Page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 400;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, 1000, 400);
    x.fillStyle = '#111111';
    x.font = '48px sans-serif';
    x.fillText('Save changes', 60, 110);
    x.fillText('SECRET 4242', 60, 300);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'text.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.empty')).toHaveCount(0);
}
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
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

test('OCR: on-device only, region → numbered instruction, redacted text is not read', async ({ page }) => {
  test.setTimeout(120_000);
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url());
  });
  await page.goto('/');
  await textImage(page);

  // whole image from the menu
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 90_000 });
  const all = await page.getByTestId('ocr-text').inputValue();
  expect(all).toMatch(/Save\s*changes/i);
  expect(all).toMatch(/SECRET/i);
  await page.locator('.help').click({ position: { x: 5, y: 5 } });

  // redact the secret line, then OCR the whole image again: it must not come back
  await page.keyboard.press('x');
  await drag(page, [40, 240], [700, 330]);
  await page.keyboard.press('Escape');
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 60_000 });
  const redacted = await page.getByTestId('ocr-text').inputValue();
  expect(redacted).toMatch(/Save/i);
  expect(redacted).not.toMatch(/SECRET|4242/);
  await page.locator('.help').click({ position: { x: 5, y: 5 } });

  // region via the crop tool → numbered rectangle with the quoted text
  await page.keyboard.press('c');
  await drag(page, [40, 50], [500, 140]);
  await page.getByTestId('crop-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 60_000 });
  expect(await page.getByTestId('ocr-text').inputValue()).toMatch(/Save\s*changes/i);
  await page.getByTestId('ocr-add').click();
  await expect(page.getByTestId('crop-apply')).toHaveCount(0); // left crop mode, image not cropped
  const ins = page.getByTestId('instruction').last().locator('textarea');
  await expect(ins).toHaveValue(/^"Save\s*changes" $/i);
  expect(await page.evaluate(() => (window as any).snapprompt.currentImage.width)).toBe(1000);

  expect(outside, 'no request leaves the site').toEqual([]);
});

test('OCR works offline after one online use (installed app / PWA)', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // controlled by the service worker from here on
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await textImage(page);
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 90_000 });

  await context.setOffline(true);
  await page.reload();
  await textImage(page);
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 90_000 });
  expect(await page.getByTestId('ocr-text').inputValue()).toMatch(/Save\s*changes/i);
  await context.setOffline(false);
});

test('sensitive text finder covers emails, phone numbers and keys after confirmation', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 420;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, 1000, 420);
    x.fillStyle = '#111111';
    x.font = '40px sans-serif';
    x.fillText('Settings', 60, 80);
    x.fillText('Email test.user@example.com', 60, 170);
    x.fillText('Phone 010-1234-5678', 60, 260);
    x.fillText('Key sk-test-AbCdEf1234567890XyZ', 60, 350);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'text.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.empty')).toHaveCount(0);
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-sensitive').click();
  const list = page.getByTestId('sensitive-list');
  await expect(list).toBeVisible({ timeout: 120_000 });
  await expect(list).toContainText('이메일');
  await expect(list).toContainText('전화번호');
  await expect(list).toContainText('API 키');
  await expect(list).not.toContainText('test.user@example.com'); // masked in the list
  const n = await list.locator('li').count();
  await page.getByTestId('sensitive-apply').click();
  const redacts = () => page.evaluate(() => (window as any).snapprompt.canvas.getObjects().filter((o: any) => o.role === 'redact').length);
  expect(await redacts()).toBe(n);

  // what was covered is not read back
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-ocr').click();
  await expect(page.getByTestId('ocr-text')).toBeVisible({ timeout: 60_000 });
  const text = await page.getByTestId('ocr-text').inputValue();
  expect(text).toMatch(/Settings/);
  expect(text).not.toMatch(/example\.com|5678|AbCdEf/);
  await page.locator('.help').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  expect(await redacts()).toBe(0);
});
