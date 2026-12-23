// Cross-repo compatibility check: the REAL built SnapPrompt (./dist) against a REAL built AgentDock
// extension, in headless Chrome. Nothing is contacted on the network: claude.ai is AgentDock's synthetic
// fixture page and oyueo-mm.github.io/SnapPrompt/ is served from ./dist. Test image and text only.
//   npm run build && AGENTDOCK_DIR=../agentdock EXPECT=ack node scripts/agentdock-compat.mjs
// EXPECT=ack  → AgentDock ≥0.8.0 (sends snapprompt/ack): success, duplicate-free queue, wrong project refused
// EXPECT=none → AgentDock 0.7.0 (no ACK): SnapPrompt must warn, never claim success; draft still queued
import { chromium } from 'playwright';
import { mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const adDir = path.resolve(process.env.AGENTDOCK_DIR ?? '../agentdock');
const ext = path.join(adDir, 'dist');
const expectAck = (process.env.EXPECT ?? 'ack') === 'ack';
const fixture = await readFile(path.join(adDir, 'tests/fixtures/claude-code-fake.html'), 'utf8');
const dist = path.resolve('dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const chrome = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), 'spad-')), {
  ...(chrome ? { executablePath: chrome } : {}),
  headless: true,
  locale: 'ko-KR',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-sandbox'],
});
await ctx.route('https://claude.ai/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixture }));
await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
await ctx.route('https://oyueo-mm.github.io/**', async (r) => {
  const u = new URL(r.request().url());
  let rel = u.pathname.replace(/^\/SnapPrompt\/?/, '') || 'index.html';
  const file = path.join(dist, rel);
  if (!u.pathname.startsWith('/SnapPrompt') || !file.startsWith(dist) || !existsSync(file)) return r.fulfill({ status: 404, body: 'nf' });
  r.fulfill({ status: 200, contentType: types[path.extname(file)] ?? 'application/octet-stream', body: await readFile(file) });
});

let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent('serviceworker');
const extId = new URL(sw.url()).host;
assert.equal(extId, 'nhpklcbloldfeobacdhhokdiokoolfce');
const version = await sw.evaluate(() => chrome.runtime.getManifest().version);
const queue = async () => (await sw.evaluate(() => chrome.storage.local.get('queue'))).queue ?? [];
async function waitFor(desc, fn, ms = 10_000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timeout: ${desc}`); await new Promise((r) => setTimeout(r, 200)); }
}

const claude = await ctx.newPage();
await claude.goto('https://claude.ai/code/session_compat');
const panel = await ctx.newPage();
await panel.goto(`chrome-extension://${extId}/sidepanel/sidepanel.html`);
await panel.waitForSelector('li', { state: 'attached' });
await panel.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
await sw.evaluate(() => chrome.storage.local.set({ queue: [] }));

async function openSnap() {
  const opened = ctx.waitForEvent('page', { timeout: 10_000 });
  await panel.locator('li', { hasText: 'Fake Project A' }).locator('button', { hasText: 'SnapPrompt' }).first().click();
  const sp = await opened;
  await sp.goto(sp.url()); // extension-opened windows skip routing on first load
  return sp;
}
async function annotate(sp, text, w = 1200, h = 700) {
  await sp.evaluate(async ([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#336699'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(100, 100, 80, 40);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'test.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [w, h]);
  await sp.waitForSelector('.upper-canvas');
  await sp.waitForFunction(() => !document.querySelector('.empty'));
  const b = await sp.locator('.upper-canvas').boundingBox();
  await sp.keyboard.press('r');
  await sp.mouse.move(b.x + b.width / 2 - 60, b.y + b.height / 2 - 40);
  await sp.mouse.down(); await sp.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 40, { steps: 5 }); await sp.mouse.up();
  await sp.keyboard.type(text);
  await sp.locator('.upper-canvas').click({ position: { x: 5, y: 5 } });
}
const toast = (sp) => sp.locator('.toast');
const results = [];
async function step(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); }
}

await step(`AgentDock ${version}: real SnapPrompt send → project queue`, async () => {
  const sp = await openSnap();
  assert.match(new URL(sp.url()).searchParams.get('project'), /^p-[a-z0-9]{8}$/);
  await annotate(sp, '호환성 테스트 지시 A');
  await annotate(sp, '호환성 테스트 지시 B', 900, 500);
  const btn = sp.getByTestId('send-agentdock');
  await btn.click();
  if (expectAck) {
    await toast(sp).filter({ hasText: '대기열에 추가됨' }).waitFor({ timeout: 10_000 });
    assert.equal(await btn.innerText(), 'AgentDock에 보냄');
  } else {
    await toast(sp).filter({ hasText: '확인 응답이 없습니다' }).waitFor({ timeout: 15_000 });
    assert.equal(await btn.innerText(), 'AgentDock으로 보내기', 'no success without ACK');
  }
  const q = await waitFor('queued', async () => { const v = await queue(); return v.length ? v : null; });
  assert.equal(q.length, 1);
  assert.equal(q[0].targetKey, 'claude-code-web:/code/project/chan_fakeA');
  assert.match(q[0].text, /\[이미지 1\][\s\S]*1\. 호환성 테스트 지시 A[\s\S]*\[이미지 2\][\s\S]*2\. 호환성 테스트 지시 B/);
  // images reach AgentDock: ≥0.8.0 stores them with the queue item (local IndexedDB), 0.7.0 keeps them in panel memory
  if (q[0].images !== undefined) assert.equal(q[0].images, 2, 'two images stored with the item');
  else {
    await panel.waitForSelector('#snapBox:not([hidden]) #snapImages button');
    assert.equal(await panel.locator('#snapImages button').count(), 2, 'two image copy buttons');
  }
  await sp.close();
});

await step('wrong project from an AgentDock-opened window is refused, not queued', async () => {
  await sw.evaluate(() => chrome.storage.local.set({ queue: [] }));
  const sp = await openSnap();
  const u = new URL(sp.url()); u.searchParams.set('project', 'p-zzzzzzzz');
  await sp.goto(u.toString()); // same window (AgentDock still knows it), different project token
  await annotate(sp, '잘못된 프로젝트');
  await sp.getByTestId('send-agentdock').click();
  if (expectAck) await toast(sp).filter({ hasText: '이 창을 연 프로젝트와 다릅니다' }).waitFor({ timeout: 10_000 });
  else await toast(sp).filter({ hasText: '확인 응답이 없습니다' }).waitFor({ timeout: 15_000 });
  assert.match(await panel.locator('#snapMsg').innerText(), /받지 않았습니다/);
  assert.equal((await queue()).length, 0);
  await sp.close();
});

await step('panel closed → SnapPrompt refuses to send and keeps the copy path', async () => {
  const sp = await openSnap();
  await annotate(sp, '패널 닫힘');
  await panel.close();
  await sp.getByTestId('send-agentdock').click().catch(() => {});
  const btnCount = await sp.getByTestId('send-agentdock').count();
  if (btnCount) await toast(sp).filter({ hasText: '패널이 닫혀 있어' }).waitFor({ timeout: 10_000 });
  assert.ok(await sp.getByRole('button', { name: /복사/ }).first().isVisible(), 'copy still available');
  assert.equal(await sp.getByTestId('send-agentdock').innerText(), 'AgentDock으로 보내기');
  await sp.close();
});

console.log(results.join('\n'));
await ctx.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
