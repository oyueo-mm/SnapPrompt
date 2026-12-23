import { expect, type Page, test } from '@playwright/test';
import { drag, dropPng, makePng } from './helpers';

// Cases where finished work could be lost or changed without the user noticing.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    indexedDB.deleteDatabase('snapprompt');
    localStorage.clear();
  });
  await page.reload();
});

const mark = async (page: Page, x: number, y: number, text: string) => {
  await page.keyboard.press('r');
  await drag(page, [x, y], [x + 150, y + 100]);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
};
const boxes = (page: Page) =>
  page.evaluate(() =>
    (window as any).snapprompt.canvas.getObjects().map((o: any) => {
      const xs = o.getCoords().map((p: any) => p.x);
      const ys = o.getCoords().map((p: any) => p.y);
      return [Math.min(...xs), Math.min(...ys)].map(Math.round);
    }),
  );
const texts = (page: Page) => page.getByTestId('instruction').locator('textarea').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
const openRecentList = async (page: Page) => {
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-recent').click();
  return page.getByTestId('recent-list').locator('li');
};
const autosaved = (page: Page) => page.waitForTimeout(700);

test('marks moved together stay where they are after undo/redo, page switch and reload', async ({ page }) => {
  await dropPng(page);
  await mark(page, 200, 200, '하나');
  await mark(page, 600, 400, '둘');
  const start = await boxes(page);
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+a');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.evaluate(() => (window as any).snapprompt.commit());
  const moved = start.map(([x, y]: number[]) => [x + 30, y]);
  expect(await boxes(page)).toEqual(moved);

  await page.keyboard.press('Control+z');
  await expect.poll(() => boxes(page)).toEqual(start);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => boxes(page)).toEqual(moved);

  // still selected while another screenshot arrives
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Shift+ArrowDown');
  const last = moved.map(([x, y]: number[]) => [x, y + 10]);
  await dropPng(page, 800, 600, '#993333');
  await expect.poll(() => boxes(page)).toEqual([]);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect.poll(() => boxes(page)).toEqual(last);

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Shift+ArrowDown');
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => boxes(page)).toEqual(last.map(([x, y]: number[]) => [x, y + 10]));
});

test('work saved from another window goes to recent work instead of being overwritten', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await dropPng(page);
  await mark(page, 200, 200, '첫 창의 작업');
  await autosaved(page);
  await dropPng(other, 800, 600, '#993333');
  await mark(other, 200, 200, '둘째 창의 작업');
  await expect(other.locator('.toast')).toContainText('다른 창');
  await autosaved(other);

  // taking turns keeps one entry per window
  await page.getByTestId('instruction').locator('textarea').fill('첫 창의 작업 수정');
  await autosaved(page);
  await other.getByTestId('instruction').locator('textarea').fill('둘째 창의 작업 수정');
  await autosaved(other);
  await page.close();
  await other.reload();
  await expect.poll(() => texts(other)).toEqual(['둘째 창의 작업 수정']);
  const items = await openRecentList(other);
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('첫 창의 작업 수정');
  await expect(items.first().locator('img')).toHaveCount(1);
  await items.first().locator('.recent-open').click();
  await expect.poll(() => texts(other)).toEqual(['첫 창의 작업 수정']);
});

test('opening a second window or leaving a field unedited does not count as an edit', async ({ page, context }) => {
  await dropPng(page);
  await mark(page, 200, 200, '원래 작업');
  await autosaved(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect.poll(() => texts(other)).toEqual(['원래 작업']);
  await other.getByTestId('instruction').locator('textarea').focus();
  await other.keyboard.press('Escape');
  await autosaved(other);
  await page.bringToFront();
  await page.getByTestId('instruction').locator('textarea').fill('이어서 수정');
  await autosaved(page);
  await expect(await openRecentList(page)).toHaveCount(0);
});

test('text typed right before the window closes is saved', async ({ page, context }) => {
  await dropPng(page);
  await mark(page, 200, 200, '처음');
  await autosaved(page);
  await page.getByTestId('instruction').locator('textarea').focus();
  await page.keyboard.type(' 마지막 글자');
  await page.close({ runBeforeUnload: true });
  const next = await context.newPage();
  await next.goto('/');
  await expect.poll(() => texts(next)).toEqual(['처음 마지막 글자']);
});

test('a save that fails while being written to disk is reported', async ({ page }) => {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: [unknown, IDBValidKey?]) {
      const r = put.apply(this, a);
      r.addEventListener('success', () => this.transaction.abort());
      return r;
    };
  });
  await dropPng(page);
  await expect(page.getByTestId('save-error')).toBeVisible();
  let asked = false;
  page.on('dialog', (d) => {
    asked = d.type() === 'beforeunload';
    void d.accept();
  });
  await page.mouse.click(400, 400); // browsers only ask after an interaction
  await page.reload();
  expect(asked).toBe(true);
});

test('opening a project file keeps the current work in recent work', async ({ page }) => {
  await dropPng(page);
  await mark(page, 200, 200, '파일에 담길 작업');
  await page.getByTitle('메뉴').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: '프로젝트 파일 저장' }).click()]);
  const path = await file.path();
  await page.getByTitle('메뉴').click();
  await page.getByTestId('menu-new').click();
  await dropPng(page, 800, 600, '#993333');
  await mark(page, 200, 200, '저장 안 한 작업');

  const input = page.locator('input[accept*="json"]');
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
  await expect(page.locator('.toast')).toContainText('프로젝트 파일이 아닙니다');
  expect(await texts(page)).toEqual(['저장 안 한 작업']);

  await input.setInputFiles(path);
  await expect.poll(() => texts(page)).toEqual(['파일에 담길 작업']);
  await expect(page.locator('.toast')).toContainText('최근 작업에 보관');
  await expect((await openRecentList(page)).first()).toContainText('저장 안 한 작업');
});

test('one unreadable screenshot does not take the rest of the autosaved work with it', async ({ page }) => {
  const good = (await makePng(page, 400, 300, '#336699')).toString('base64');
  await page.evaluate(async (good) => {
    const blob = await (await fetch(`data:image/png;base64,${good}`)).blob();
    const page = (id: string, text: string) => ({ id, imageId: `img-${id}`, objects: '[]', instructions: [{ id: `i-${id}`, text }] });
    const doc = {
      version: 2,
      images: [{ id: 'img-a', blob }, { id: 'img-b', blob: new Blob(['damaged'], { type: 'image/png' }) }],
      pages: [page('a', '읽히는 이미지'), page('b', '손상된 이미지')],
      pageIndex: 0,
    };
    await new Promise<void>((res) => {
      const r = indexedDB.open('snapprompt', 1);
      r.onsuccess = () => {
        const t = r.result.transaction('kv', 'readwrite');
        t.objectStore('kv').put(doc, 'doc');
        t.oncomplete = () => (r.result.close(), res());
      };
    });
  }, good);
  await page.reload();
  await expect(page.locator('.toast')).toContainText('이미지 1장을 읽지 못했습니다');
  expect(await texts(page)).toEqual(['읽히는 이미지']);
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(() => texts(page)).toEqual(['손상된 이미지']);
  await page.getByTestId('instruction').locator('textarea').fill('계속 편집');
  await autosaved(page);
  await expect(page.getByTestId('save-error')).toHaveCount(0);
});

test('grouped marks: deleting or checking off one instruction affects only its own mark', async ({ page }) => {
  await dropPng(page);
  await mark(page, 200, 200, '하나');
  await mark(page, 600, 200, '둘');
  await mark(page, 600, 500, '셋');
  await page.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await page.getByRole('button', { name: '지시사항 2 삭제', exact: true }).click();
  expect(await texts(page)).toEqual(['하나', '셋']);
  const inside = () => page.evaluate(() => (window as any).snapprompt.canvas.getObjects()[0].getObjects().map((o: any) => o.visible));
  expect(await inside()).toEqual([true, true]);

  // checking off and back keeps the type of the instruction
  await page.getByLabel('지시사항 1 종류').selectOption('bug');
  await page.getByRole('button', { name: '지시사항 1 완료', exact: true }).click();
  expect(await inside()).toEqual([false, true]);
  await page.getByRole('button', { name: /완료 취소/ }).click();
  expect(await inside()).toEqual([true, true]);
  await expect(page.getByLabel('지시사항 1 종류')).toHaveValue('bug');
});

test('text typed after an undo is not thrown away by redo', async ({ page }) => {
  await dropPng(page);
  await mark(page, 200, 200, '하나');
  await mark(page, 600, 200, '둘');
  await page.waitForTimeout(700);
  await page.evaluate(async () => {
    const ed = (window as any).snapprompt;
    await ed.undo();
    ed.editInstruction(ed.getState().instructions[0].id, '새로 쓴 내용');
    await ed.redo();
  });
  expect((await texts(page))[0]).toBe('새로 쓴 내용');
});

test('a screenshot that arrives while saved work is still loading is added to it, not lost', async ({ page, context }) => {
  await dropPng(page);
  await mark(page, 200, 200, '저장된 작업');
  await autosaved(page);
  await page.evaluate(() => {
    // keep the storage busy, as on a slow disk
    const r = indexedDB.open('snapprompt', 1);
    r.onsuccess = () => {
      const s = r.result.transaction('kv', 'readwrite').objectStore('kv');
      const until = performance.now() + 1500;
      const spin = () => {
        if (performance.now() < until) s.get('x').onsuccess = spin;
      };
      spin();
    };
  });
  const next = await context.newPage();
  await next.goto('/');
  await dropPng(next, 800, 600, '#993333');
  await expect(next.getByTestId('pagestrip').locator('li')).toHaveCount(2);
  await next.waitForTimeout(1500);
  expect(await next.evaluate(() => (window as any).snapprompt.allPages().map((p: any) => p.image.width))).toEqual([1200, 800]);
});
