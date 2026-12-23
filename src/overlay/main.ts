/**
 * Area-selection overlay of the desktop app (desktop/src-tauri: `open_overlay`). Shows the frozen
 * screenshot of one monitor; the user drags a rectangle; the app crops the original pixels.
 * Only the rectangle goes back (`overlay_done`), never image data. In a browser it does nothing.
 */
import { lang, tr } from '../core/lang';
import { bigEnough, toImageRect } from '../core/area';
import type { IRect } from '../core/crop';

interface TauriCore { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> }
const core = (window as unknown as { __TAURI__?: { core: TauriCore } }).__TAURI__?.core;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const hint = document.getElementById('hint')!;
const ctx = canvas.getContext('2d')!;
document.documentElement.lang = lang;
document.title = tr('SnapPrompt 영역 선택', 'SnapPrompt area selection');
hint.textContent = tr('드래그해 영역 선택 · Enter 화면 전체 · Esc 취소', 'Drag to select an area · Enter: whole screen · Esc: cancel');
let img: ImageBitmap | null = null;
let start: [number, number] | null = null;
let end: [number, number] | null = null;
let done = false;

const view = (): [number, number] => [window.innerWidth, window.innerHeight];
const rect = (): IRect | null => (img && start && end ? toImageRect(start, end, view(), [img.width, img.height]) : null);

function draw() {
  if (!img) return;
  const dpr = window.devicePixelRatio || 1;
  const [vw, vh] = view();
  if (canvas.width !== Math.round(vw * dpr)) canvas.width = Math.round(vw * dpr);
  if (canvas.height !== Math.round(vh * dpr)) canvas.height = Math.round(vh * dpr);
  const kx = canvas.width / img.width;
  const ky = canvas.height / img.height;
  ctx.imageSmoothingEnabled = kx < 1;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  const r = rect();
  if (!r || !r.w || !r.h) {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const [x, y, w, h] = [r.x * kx, r.y * ky, r.w * kx, r.h * ky];
  ctx.fillRect(0, 0, canvas.width, y);
  ctx.fillRect(0, y + h, canvas.width, canvas.height - y - h);
  ctx.fillRect(0, y, x, h);
  ctx.fillRect(x + w, y, canvas.width - x - w, h);
  ctx.strokeStyle = '#0090ff';
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const label = `${r.w} × ${r.h}`;
  ctx.font = `${12 * dpr}px system-ui, sans-serif`;
  const tw = ctx.measureText(label).width + 8 * dpr;
  const ly = y > 22 * dpr ? y - 20 * dpr : y + h + 2 * dpr;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(x, ly, tw, 18 * dpr);
  ctx.fillStyle = '#fff';
  ctx.fillText(label, x + 4 * dpr, ly + 13 * dpr);
}

async function finish(r: IRect | null) {
  if (done || !core) return;
  done = true;
  try {
    await core.invoke('overlay_done', { rect: r ? [r.x, r.y, r.w, r.h] : null });
  } catch {
    done = false; // never leave a topmost window that ignores Esc
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 2) return void finish(null);
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  start = end = [e.clientX, e.clientY];
  hint.hidden = true;
  draw();
});
canvas.addEventListener('pointermove', (e) => {
  if (!start) return;
  end = [e.clientX, e.clientY];
  draw();
});
canvas.addEventListener('pointerup', () => {
  const r = rect();
  if (r && bigEnough(r)) return void finish(r);
  start = end = null; // a click: keep selecting
  draw();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void finish(null);
  else if (e.key === 'Enter' && img) {
    const r = rect();
    void finish(r && bigEnough(r) ? r : { x: 0, y: 0, w: img.width, h: img.height });
  }
});
window.addEventListener('resize', draw);

if (core) {
  core
    .invoke<ArrayBuffer>('overlay_image')
    .then((buf) => createImageBitmap(new Blob([buf], { type: 'image/png' })))
    .then((bmp) => {
      img = bmp;
      draw();
      requestAnimationFrame(() => void core.invoke('overlay_ready'));
    })
    .catch(() => void finish(null));
} else {
  hint.textContent = tr('SnapPrompt 데스크톱 앱 전용 화면입니다', 'This screen is only for the SnapPrompt desktop app');
}
