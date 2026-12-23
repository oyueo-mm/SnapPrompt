import { tr } from '../core/lang';
import { CanvasTooLarge, canvasFits, compositeLayout, stackSize, wrapText } from '../core/layout';

const FONT = 'system-ui, -apple-system, "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

/** Image (original size, never scaled) + numbered instruction list rendered below it. */
export function composite(img: HTMLCanvasElement, items: string[], notes: string[] = []): HTMLCanvasElement {
  const probe = document.createElement('canvas').getContext('2d')!;
  const blocks = (width: number, font: number) => {
    probe.font = `500 ${font}px ${FONT}`;
    const numW = probe.measureText('00. ').width;
    const measure = (s: string) => probe.measureText(s).width;
    return [
      ...items.map((text, i) => ({ n: `${i + 1}.`, lines: wrapText(text, width - numW, measure), numW, note: false })),
      ...notes.map((text) => ({ n: '', lines: wrapText(text, width, measure), numW: 0, note: true })),
    ];
  };
  const lh = (f: number) => Math.round(f * 1.5);
  const textHeight = (width: number, font: number) =>
    blocks(width, font).reduce((h, b) => h + b.lines.length * lh(font) + Math.round(font * 0.5), 0);
  const L = compositeLayout(img.width, img.height, textHeight);
  if (!canvasFits(L.width, L.height)) throw new CanvasTooLarge(L.width, L.height);
  const out = document.createElement('canvas');
  out.width = L.width;
  out.height = L.height;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(img, 0, L.imageY);
  ctx.fillStyle = '#d0d4da';
  ctx.fillRect(0, L.panelY, out.width, Math.max(1, Math.round(L.fontSize / 12)));
  let y = L.panelY + L.padding;
  ctx.textBaseline = 'top';
  for (const b of blocks(L.width - L.padding * 2, L.fontSize)) {
    ctx.font = `700 ${L.fontSize}px ${FONT}`;
    ctx.fillStyle = '#e5484d';
    ctx.fillText(b.n, L.padding, y);
    ctx.font = `500 ${L.fontSize}px ${FONT}`;
    ctx.fillStyle = b.note ? '#5b6470' : '#111418';
    for (const line of b.lines) {
      ctx.fillText(line, L.padding + b.numW, y);
      y += lh(L.fontSize);
    }
    y += Math.round(L.fontSize * 0.5);
  }
  return out;
}

export const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr('PNG 인코딩 실패', 'PNG encoding failed')))), 'image/png'));

/** Stack screenshots vertically at original size (no scaling) with a thin neutral gap. */
export function stack(canvases: HTMLCanvasElement[]): HTMLCanvasElement {
  if (canvases.length === 1) return canvases[0];
  const { width, height, gap } = stackSize(canvases);
  if (!canvasFits(width, height)) throw new CanvasTooLarge(width, height);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#d0d4da';
  ctx.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const c of canvases) {
    ctx.clearRect(0, y, out.width, c.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(c.width, y, out.width - c.width, c.height);
    ctx.drawImage(c, 0, y);
    y += c.height + gap;
  }
  return out;
}
