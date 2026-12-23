/* global process, URL, window, document, navigator, DataTransfer, File, DragEvent, FileReader, Blob */
// Microsoft Store screenshots (1920×1080), the README demos and the link preview, taken from the built editor.
// Run from the repo root after `npm run build`:
//   npx vite preview --port 4173 & node desktop/store/screenshots.mjs
// Writes screenshots/ko and /en, docs/images/demo.<lang>.gif (needs ffmpeg) and public/og.png. The app under review is a fictional page
// (no real data) and the desktop shell is faked, so the capture button and settings look as they do on Windows.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:4173/';
const out = fileURLToPath(new URL('./screenshots/', import.meta.url));
const pub = fileURLToPath(new URL('../../public/', import.meta.url));
const docs = fileURLToPath(new URL('../../docs/images/', import.meta.url));
for (const l of ['ko', 'en']) mkdirSync(`${out}${l}/`, { recursive: true });
mkdirSync(docs, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });

/** Everything that differs between the Korean and English pictures. */
const TEXT = {
  ko: {
    brand: '모아팀',
    nav: ['대시보드', '프로젝트', '팀원', '결제', '설정'],
    title: '팀원 관리',
    sub: '함께 일하는 사람을 초대하고 권한을 정합니다.',
    invite: '팀원 초대',
    stats: [
      ['전체', '24명'],
      ['활동 중', '18명'],
      ['초대 대기', '3명'],
    ],
    head: ['이름', '이메일', '권한', '상태'],
    rows: [
      ['김하늘', 'haneul', '관리자', '활동 중'],
      ['이준서', 'junseo', '편집자', '활동 중'],
      ['박서연', 'seoyeon', '편집자', '초대 대기'],
      ['최도윤', 'doyun', '보기 전용', '활동 중'],
      ['정유나', 'yuna', '보기 전용', '초대 대기'],
    ],
    button: '버튼이 너무 작습니다. 높이 48px로 키워 주세요',
    gap: '카드 사이 간격을 20px로 똑같이 맞춰 주세요',
    status: '상태 글자가 흐려서 안 보입니다. 더 진하게 해 주세요',
    bigger: '초대 버튼을 더 크게 키워 주세요',
    settings: '캡처 설정…',
    sample: '예시로 해보기',
    paste: 'AI 대화창에',
    message: '메시지 입력',
  },
  en: {
    brand: 'Moa Team',
    nav: ['Dashboard', 'Projects', 'Members', 'Billing', 'Settings'],
    title: 'Team members',
    sub: 'Invite people and choose what they can do.',
    invite: 'Invite',
    stats: [
      ['Total', '24'],
      ['Active', '18'],
      ['Invited', '3'],
    ],
    head: ['Name', 'Email', 'Role', 'Status'],
    rows: [
      ['Hana Kim', 'hana', 'Admin', 'Active'],
      ['Leo Park', 'leo', 'Editor', 'Active'],
      ['Maya Cole', 'maya', 'Editor', 'Invited'],
      ['Omar Reyes', 'omar', 'Viewer', 'Active'],
      ['Nina Hart', 'nina', 'Viewer', 'Invited'],
    ],
    button: 'This button is too small. Make it 48px high',
    gap: 'Make the gaps between the cards an equal 20px',
    status: 'The status text is too faint to read. Make it darker',
    bigger: 'Make the invite button bigger',
    settings: 'Capture settings…',
    sample: 'Try an example',
    paste: 'In your AI chat, press',
    message: 'Type a message',
  },
};

/** Fictional team settings page; `fixed` is the version after the instructions were applied. */
const mock = (t, fixed) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1c2333;background:#f3f5f9;display:flex;height:710px}
nav{width:190px;background:#182238;color:#aeb9d0;padding:28px 0}nav b{display:block;color:#fff;font-size:21px;padding:0 28px 26px}
nav a{display:block;padding:11px 28px}nav a.on{background:#26345a;color:#fff}
main{flex:1;padding:36px 40px}h1{font-size:30px;margin:0 0 4px}p{margin:0;color:#66708a}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:30px}
.btn{background:#2f6fe4;color:#fff;font-weight:600;border-radius:8px;padding:${fixed ? '13px 26px' : '6px 12px'};font-size:${fixed ? 17 : 13}px}
.stats{display:flex;margin-bottom:30px}.stats div{flex:1;background:#fff;border:1px solid #dfe4ee;border-radius:10px;padding:18px 22px;color:#66708a}
.stats div+div{margin-left:20px}.stats div:nth-child(3){margin-left:${fixed ? 20 : 52}px}.stats strong{display:block;font-size:30px;color:#1c2333}
table{width:100%;background:#fff;border:1px solid #dfe4ee;border-radius:10px;border-spacing:0}td,th{text-align:left;padding:17px 22px;border-bottom:1px solid #edf0f6}
th{color:#66708a;font-weight:500}tr:last-child td{border:0}.st{color:${fixed ? '#5b647a' : '#d3d8e2'}}</style>
<nav><b>${t.brand}</b>${t.nav.map((n, i) => `<a${i === 2 ? ' class="on"' : ''}>${n}</a>`).join('')}</nav>
<main><div class="top"><div><h1>${t.title}</h1><p>${t.sub}</p></div><span class="btn">${t.invite}</span></div>
<div class="stats">${t.stats.map(([k, v]) => `<div>${k}<strong>${v}</strong></div>`).join('')}</div>
<table><tr>${t.head.map((h) => `<th>${h}</th>`).join('')}</tr>
${t.rows.map(([n, m, r, st]) => `<tr><td>${n}</td><td>${m}@example.com</td><td>${r}</td><td class="st">${st}</td></tr>`).join('')}</table></main>`;

/** The mock page as PNG plus the boxes the annotations point at (image px). */
async function shootMock(t, fixed) {
  const p = await browser.newPage({ viewport: { width: 1240, height: 710 } });
  await p.setContent(mock(t, fixed));
  const box = (sel, n = 0) => p.locator(sel).nth(n).boundingBox();
  const cell = async (r, c) => box(`tr:nth-child(${r}) td`, c);
  const r = {
    png: (await p.screenshot()).toString('base64'),
    btn: await box('.btn'),
    cards: [await box('.stats div', 0), await box('.stats div', 1), await box('.stats div', 2)],
    mail: [await cell(2, 1), await cell(6, 1)],
    status: [await cell(2, 3), await cell(6, 3)],
  };
  await p.close();
  return r;
}

/** Stand-in for the Tauri shell: same commands, no real capture. */
const fakeShell = (png) => {
  const settings = { open: 'Ctrl+Shift+Digit1', area: 'Ctrl+Shift+Digit2', full: 'Ctrl+Shift+Digit3', monitor: 'cursor' };
  window.__TAURI__ = {
    core: {
      async invoke(cmd) {
        if (cmd === 'get_settings') return settings;
        if (cmd === 'overlay_image' || cmd === 'take_capture') return Uint8Array.from(window.atob(png), (c) => c.charCodeAt(0)).buffer;
        return null;
      },
    },
    event: { listen: async () => () => {} },
  };
};

async function open({ lang, png = '', width, height, dpr = 1, desktop = true, path = '' }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    locale: lang === 'ko' ? 'ko-KR' : 'en-US',
    colorScheme: 'light',
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
  if (desktop) await ctx.addInitScript(fakeShell, png);
  const page = await ctx.newPage();
  await page.goto(base + path);
  if (!path) await page.locator('.empty').waitFor();
  return page;
}
async function add(page, png) {
  const id = await page.evaluate(() => window.snapprompt.currentImage?.id);
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(window.atob(b64), (c) => c.charCodeAt(0))], 'screen.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, png);
  await page.waitForFunction((id) => window.snapprompt.currentImage && window.snapprompt.currentImage.id !== id, id);
  await page.waitForTimeout(200);
  await page.keyboard.press('Shift+Digit1'); // the page strip narrows the canvas: fit again
  await page.waitForTimeout(100);
}
async function toPage(page, [ix, iy]) {
  const box = await page.locator('.upper-canvas').boundingBox();
  const v = await page.evaluate(() => window.snapprompt.canvas.viewportTransform);
  return { x: box.x + ix * v[0] + v[4], y: box.y + iy * v[3] + v[5] };
}
async function drag(page, key, a, b, step = async () => {}) {
  await page.keyboard.press(key);
  const p = await toPage(page, a),
    q = await toPage(page, b);
  await page.mouse.move(p.x, p.y);
  await step();
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(p.x + ((q.x - p.x) * i) / 6, p.y + ((q.y - p.y) * i) / 6);
    await step();
  }
  await page.mouse.up();
}
const blank = async (page) => {
  await page.locator('.upper-canvas').click({ position: { x: 3, y: 3 } });
  await page.keyboard.press('v');
  await page.evaluate(() => document.activeElement?.blur()); // no keyboard focus ring in the pictures
};
const clean = (page) => page.addStyleTag({ content: '.toast{display:none!important}' });
const pad = (b, n) => [
  [b.x - n, b.y - n],
  [b.x + b.width + n, b.y + b.height + n],
];
const span = ([a, b], x0, x1, y = 6) => [
  [a.x + x0, a.y + y],
  [a.x + x1, b.y + b.height - y],
];

/** All pictures for one language. */
async function run(lang) {
  const t = TEXT[lang];
  const before = await shootMock(t, false);
  const after = await shootMock(t, true);
  const marks = {
    button: ['r', ...pad(before.btn, 10), t.button],
    gap: ['a', [before.cards[2].x - 26, before.cards[2].y - 34], [before.cards[2].x - 26, before.cards[2].y + 40], t.gap],
    status: ['r', ...span(before.status, 8, 118), t.status],
  };
  async function mark(page, [key, a, b, text]) {
    await drag(page, key, a, b);
    await page.keyboard.type(text);
    await blank(page);
  }

  const full = { lang, png: before.png, width: 1280, height: 720, dpr: 1.5 };
  const shot = (page, name) => page.screenshot({ path: `${out}${lang}/${name}` });

  await Promise.all([annotate(), capture(), redact(), compare(), demo()]);

  // 1 marks and numbered instructions
  async function annotate() {
    const page = await open(full);
    await add(page, before.png);
    await clean(page);
    for (const m of Object.values(marks)) await mark(page, m);
    await shot(page, '1-annotate.png');

    // 5 shortcut settings (same document)
    await page.getByTestId('capture-menu').click();
    await page.getByRole('menuitem', { name: t.settings }).click();
    await page.waitForTimeout(200);
    await shot(page, '5-shortcuts.png');
    await page.context().close();
  }

  // 2 area capture overlay
  async function capture() {
    const page = await open({ ...full, path: 'overlay.html' });
    await page.waitForTimeout(400);
    {
      const k = 1280 / 1240; // the overlay stretches the frozen screen over the window
      await page.mouse.move(206 * k, 16);
      await page.mouse.down();
      await page.mouse.move(1222 * k, (656 * 720) / 710, { steps: 4 });
    }
    await shot(page, '2-capture.png');
    await page.context().close();
  }

  // 3 redaction and measurement
  async function redact() {
    const page = await open(full);
    await add(page, before.png);
    await clean(page);
    await drag(page, 'x', ...span(before.mail, 14, 210, 10));
    await blank(page);
    {
      const [, b, c] = before.cards;
      const y = b.y + b.height / 2;
      await drag(page, 'd', [b.x + b.width, y], [c.x, y]);
    }
    await blank(page);
    await mark(page, ['r', ...pad(before.btn, 10), t.bigger]);
    await shot(page, '3-redact-measure.png');
    await page.context().close();
  }

  // 4 before / after
  async function compare() {
    const page = await open(full);
    await add(page, before.png);
    await add(page, after.png);
    await clean(page);
    await page.getByTestId('compare').click();
    await page.waitForTimeout(300);
    {
      const box = await page.locator('.cmp-stage canvas').boundingBox();
      await page.mouse.click(box.x + box.width * 0.62, box.y + box.height / 2);
    }
    await shot(page, '4-compare.png');
    await page.context().close();
  }

  // README demo: mark, type, copy, and what lands in the AI's input box
  async function demo() {
    const page = await open({ lang, width: 1180, height: 680, desktop: false });
    const tmp = mkdtempSync(join(tmpdir(), 'demo-'));
    const frames = [];
    const snap = async (seconds) => {
      const f = join(tmp, `${String(frames.length).padStart(3, '0')}.png`);
      await page.screenshot({ path: f });
      frames.push([f, seconds]);
    };
    await add(page, before.png);
    await page.evaluate(() => {
      const c = document.createElement('div');
      c.innerHTML =
        '<svg width="20" height="26" viewBox="0 0 20 26"><path d="M2 2v18l4.6-4 3 7 3.4-1.4-3-6.8H16z" fill="#111" stroke="#fff" stroke-width="1.6"/></svg>';
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none';
      document.body.append(c);
      window.addEventListener('pointermove', (e) => (c.style.transform = `translate(${e.clientX - 2}px,${e.clientY - 2}px)`), true);
    });
    await page.mouse.move(560, 420);
    await snap(1.2);
    for (const [key, a, b, text] of [marks.button, marks.status]) {
      await drag(page, key, a, b, () => snap(0.06));
      await snap(0.4);
      for (let i = 0; i < text.length; i += 3) {
        await page.keyboard.type(text.slice(i, i + 3));
        await snap(0.07);
      }
      await snap(0.6);
      await blank(page);
    }
    {
      const b = await page.getByTestId('copy-all').boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await snap(0.6);
      await page.mouse.down();
      await page.mouse.up();
      await page.locator('.toast').first().waitFor();
      await page.waitForTimeout(200);
      await snap(1.4);
    }
    const clip = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const url = (blob) =>
        new Promise((r) => Object.assign(new FileReader(), { onload: (e) => r(e.target.result) }).readAsDataURL(new Blob([blob], { type: 'image/png' })));
      return { text: await (await item.getType('text/plain')).text(), image: await url(await item.getType('image/png')) };
    });
    const chat = `<!doctype html><meta charset="utf-8"><style>body{margin:0;height:100vh;display:grid;place-items:center;background:#f5f5f4;font:17px/1.6 system-ui,sans-serif;color:#26262a}
main{width:820px}h2{font-size:21px;font-weight:600;margin:0 0 16px;text-align:center}.box{background:#fff;border:1px solid #d9d9d6;border-radius:14px;padding:20px 22px;min-height:120px;white-space:pre-wrap}
img{display:block;width:440px;border:1px solid #ddd;border-radius:6px;margin-bottom:14px}.ph{color:#9a9a98}kbd{font:600 15px system-ui;border:1px solid #bbb;border-bottom-width:3px;border-radius:5px;padding:1px 8px;background:#fff}</style>
<main><h2>${t.paste} <kbd>Ctrl</kbd> + <kbd>V</kbd></h2><div class="box"></div></main>`;
    await page.setContent(chat);
    await page.evaluate((m) => (document.querySelector('.box').innerHTML = `<span class="ph">${m}</span>`), t.message);
    await snap(0.9);
    await page.evaluate(async ({ image, text }) => {
      const box = document.querySelector('.box');
      const img = Object.assign(new window.Image(), { src: image });
      await img.decode();
      box.replaceChildren(img, text);
    }, clip);
    await snap(3.5);
    const list = join(tmp, 'list.txt');
    writeFileSync(list, [...frames, [frames.at(-1)[0], 0]].map(([f, s]) => `file '${f}'\n${s ? `duration ${s}\n` : ''}`).join(''));
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      list,
      '-vf',
      'split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
      '-fps_mode',
      'vfr',
      `${docs}demo.${lang}.gif`,
    ]);
  }
}

/** Link preview: the example a first-time visitor sees. */
async function preview() {
  const page = await open({ lang: 'ko', width: 1200, height: 630, desktop: false });
  await page.getByText(TEXT.ko.sample).click();
  await page.waitForTimeout(600);
  await clean(page);
  await page.screenshot({ path: pub + 'og.png' });
}

await Promise.all([run('ko'), preview()]);
await run('en');
await browser.close();
