import { compositeLayout, wrapText } from '../core/layout';
import type { Instruction } from '../core/types';

const FONT = 'system-ui, -apple-system, "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

/** Image (original size, never scaled) + numbered instruction list rendered below it. */
export function composite(img: HTMLCanvasElement, list: Instruction[]): HTMLCanvasElement {
  const probe = document.createElement('canvas').getContext('2d')!;
  const blocks = (width: number, font: number) => {
    probe.font = `500 ${font}px ${FONT}`;
    const numW = probe.measureText('00. ').width;
    return list.map((ins, i) => ({
      n: `${i + 1}.`,
      lines: wrapText(ins.text.trim() || '(이미지의 표시 참고)', width - numW, (s) => probe.measureText(s).width),
      numW,
    }));
  };
  const lh = (f: number) => Math.round(f * 1.5);
  const textHeight = (width: number, font: number) =>
    blocks(width, font).reduce((h, b) => h + b.lines.length * lh(font) + Math.round(font * 0.5), 0);
  const L = compositeLayout(img.width, img.height, textHeight);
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
    ctx.fillStyle = '#111418';
    for (const line of b.lines) {
      ctx.fillText(line, L.padding + b.numW, y);
      y += lh(L.fontSize);
    }
    y += Math.round(L.fontSize * 0.5);
  }
  return out;
}

export const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG 인코딩 실패'))), 'image/png'));
