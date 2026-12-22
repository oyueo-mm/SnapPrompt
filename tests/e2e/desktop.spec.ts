import { expect, type Page, test } from '@playwright/test';

/**
 * Desktop app (Tauri) web side with a FAKE `window.__TAURI__`: the Rust shell is not running here.
 * Checks the contract the shell relies on (commands, args, events). Real capture = Windows only.
 */
async function fakeTauri(page: Page, opts: { png?: [number, number]; refuse?: string } = {}) {
  await page.context().addInitScript(
    ({ png, refuse }) => {
      const w = window as any;
      const listeners: Record<string, ((e: { payload: unknown }) => void)[]> = {};
      w.__calls = [];
      w.__settings = { area: 'Ctrl+Shift+Digit2', full: 'Ctrl+Shift+Digit3', open: 'Ctrl+Shift+Digit1', monitor: 'cursor' };
      const makePng = async () => {
        const c = document.createElement('canvas');
        [c.width, c.height] = png;
        const x = c.getContext('2d')!;
        x.fillStyle = '#336699';
        x.fillRect(0, 0, c.width, c.height);
        x.fillStyle = '#ffffff';
        x.fillRect(200, 200, 400, 200);
        const b: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
        return b.arrayBuffer();
      };
      w.__emit = (name: string, payload: unknown) => (listeners[name] ?? []).forEach((f) => f({ payload }));
      w.__TAURI__ = {
        core: {
          async invoke(cmd: string, args?: Record<string, unknown>) {
            w.__calls.push([cmd, args ?? null]);
            if (cmd === 'get_settings') return { ...w.__settings };
            if (cmd === 'set_settings') {
              const n = args!.next as { area: string };
              if (refuse && n.area === refuse) throw '영역 캡처 단축키를 등록할 수 없습니다 (다른 앱이 사용 중일 수 있음)';
              w.__settings = { ...(args!.next as object) };
              return w.__settings;
            }
            if (cmd === 'take_capture' || cmd === 'overlay_image') return makePng();
            if (cmd === 'copy_png_file') {
              const u = args as unknown as Uint8Array;
              w.__calls[w.__calls.length - 1] = [cmd, { raw: u instanceof Uint8Array, sig: Array.from(u.slice(0, 4)) }];
              return 'C:\\Users\\me\\AppData\\Local\\Temp\\SnapPrompt\\snapprompt-1.png';
            }
            return null;
          },
        },
        event: {
          async listen(name: string, cb: (e: { payload: unknown }) => void) {
            (listeners[name] ??= []).push(cb);
            return () => {};
          },
        },
      };
    },
    { png: opts.png ?? [1600, 900], refuse: opts.refuse ?? null },
  );
}
const calls = (p: Page) => p.evaluate(() => (window as any).__calls as [string, unknown][]);

test('desktop: area capture arrives without crop mode; full capture opens crop', async ({ page }) => {
  await fakeTauri(page);
  await page.goto('/');
  await expect(page.getByTestId('empty-capture')).toBeVisible();
  await expect(page.getByTestId('empty-capture-key')).toHaveText('Ctrl+Shift+2');
  await page.getByTestId('empty-capture').click();
  expect(await calls(page)).toContainEqual(['capture_now', { area: true }]);
  await page.evaluate(() => (window as any).__emit('capture-ready', { crop: false }));
  await expect(page.locator('.empty')).toHaveCount(0);
  await expect(page.getByTestId('crop-apply')).toHaveCount(0);
  await page.evaluate(() => (window as any).__emit('capture-ready', { crop: true }));
  await expect(page.getByTestId('crop-apply')).toBeVisible();
  await page.evaluate(() => (window as any).__emit('capture-error', '모니터를 찾을 수 없습니다'));
  await expect(page.locator('.toast')).toContainText('캡처 실패: 모니터를 찾을 수 없습니다');
});

test('desktop: capture menu and shortcut settings (record, reject, save, refusal kept)', async ({ page }) => {
  await fakeTauri(page, { refuse: 'Ctrl+Alt+KeyQ' });
  await page.goto('/');
  await page.getByTestId('capture-menu').click();
  await expect(page.getByRole('menuitem', { name: /전체 화면 캡처/ })).toContainText('Ctrl+Shift+3');
  await page.getByRole('menuitem', { name: /전체 화면 캡처/ }).click();
  expect(await calls(page)).toContainEqual(['capture_now', { area: false }]);
  await page.getByTestId('capture-menu').click();
  await page.getByRole('menuitem', { name: '캡처 설정…' }).click();
  const area = page.getByTestId('key-area');
  await area.click();
  await expect(area).toHaveValue('키 조합을 누르세요…');
  await page.keyboard.press('Shift+KeyA');
  await expect(page.locator('.capture-settings .err')).toContainText('Ctrl, Alt 또는 Win');
  await page.keyboard.press('Control+Alt+KeyQ');
  await expect(area).toHaveValue('Ctrl+Alt+Q');
  await page.getByTestId('capture-settings-save').click();
  await expect(page.getByTestId('capture-settings-error')).toContainText('등록할 수 없습니다');
  // same key for both → save disabled
  await page.getByTestId('key-full').click();
  await page.keyboard.press('Control+Alt+KeyQ');
  await expect(page.getByTestId('capture-settings-save')).toBeDisabled();
  await page.getByTestId('key-full').click();
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('key-full')).toHaveValue('없음');
  await area.click();
  await page.keyboard.press('Control+Alt+KeyS');
  // window-only shortcut: defaults to Ctrl+Shift+1, can't reuse a capture key
  const openKey = page.getByTestId('key-open');
  await expect(openKey).toHaveValue('Ctrl+Shift+1');
  await openKey.click();
  await page.keyboard.press('Control+Alt+KeyS');
  await expect(page.getByTestId('capture-settings-save')).toBeDisabled();
  await openKey.click();
  await page.keyboard.press('Control+Alt+KeyO');
  await page.getByTestId('mon-all').check();
  await page.getByTestId('capture-settings-save').click();
  await expect(page.locator('.toast')).toContainText('열기 Ctrl+Alt+O · 영역 Ctrl+Alt+S · 전체 없음');
  expect(await calls(page)).toContainEqual(['set_settings', { next: { area: 'Ctrl+Alt+KeyS', full: '', open: 'Ctrl+Alt+KeyO', monitor: 'all' } }]);
  await page.getByTestId('capture-menu').click();
  await expect(page.getByRole('menuitem', { name: /영역 캡처/ })).toContainText('Ctrl+Alt+S');
});

test('desktop: no capture UI in the browser', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('capture-menu')).toHaveCount(0);
  await expect(page.getByTestId('empty-capture')).toHaveCount(0);
  await expect(page.getByTestId('copy-file')).toHaveCount(0);
});

test('area overlay: drag maps to screenshot pixels; click keeps selecting; Esc/Enter', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 450 }); // 1600x900 shot → 2x (like 200% scaling)
  await fakeTauri(page);
  await page.goto('/overlay.html');
  await expect.poll(async () => (await calls(page)).some(([c]) => c === 'overlay_ready')).toBe(true);
  await page.mouse.click(50, 50); // a click is not a selection
  expect((await calls(page)).some(([c]) => c === 'overlay_done')).toBe(false);
  await page.mouse.move(100, 100);
  await page.mouse.down();
  await page.mouse.move(250, 160, { steps: 4 });
  await page.mouse.move(300, 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await calls(page)).find(([c]) => c === 'overlay_done')).toEqual(['overlay_done', { rect: [200, 200, 400, 200] }]);
  // only one result even if more input follows
  await page.keyboard.press('Escape');
  expect((await calls(page)).filter(([c]) => c === 'overlay_done')).toHaveLength(1);
});

test('area overlay: Esc cancels, Enter takes the whole monitor', async ({ page }) => {
  await fakeTauri(page);
  await page.goto('/overlay.html');
  await expect.poll(async () => (await calls(page)).some(([c]) => c === 'overlay_ready')).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await calls(page)).find(([c]) => c === 'overlay_done')).toEqual(['overlay_done', { rect: null }]);
  const p2 = await page.context().newPage();
  await p2.goto('/overlay.html');
  await expect.poll(async () => (await calls(p2)).some(([c]) => c === 'overlay_ready')).toBe(true);
  await p2.keyboard.press('Enter');
  await expect.poll(async () => (await calls(p2)).find(([c]) => c === 'overlay_done')).toEqual(['overlay_done', { rect: [0, 0, 1600, 900] }]);
});

test('desktop: copy as file sends the annotated PNG as raw bytes, then offers the prompt', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fakeTauri(page);
  await page.goto('/');
  await expect(page.getByTestId('empty-capture')).toBeVisible();
  await page.evaluate(() => (window as any).__emit('capture-ready', { crop: false }));
  await expect(page.locator('.empty')).toHaveCount(0);
  await page.keyboard.press('r');
  const box = (await page.locator('.upper-canvas').boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 280, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.type('제목 키우기');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('instruction').locator('textarea')).toHaveValue('제목 키우기');
  await expect(page.getByTestId('copy-file')).toBeEnabled();
  await page.getByTestId('copy-file').click();
  await expect.poll(() => page.evaluate(() => (window as any).__calls.map((c: any) => c[0])), { timeout: 20000 }).toContain('copy_png_file');
  await expect(page.locator('.toast')).toContainText('파일로 복사함');
  await expect(page.locator('.toast')).toContainText('snapprompt-1.png');
  const call = await page.evaluate(() => (window as any).__calls.find((c: any) => c[0] === 'copy_png_file'));
  expect(call[1]).toEqual({ raw: true, sig: [0x89, 0x50, 0x4e, 0x47] });
  await page.locator('.toast').getByRole('button', { name: '이어서 지시문 복사' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('1. 제목 키우기');
});
