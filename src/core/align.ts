import { tr } from './lang';

/** Alignment, distribution and size matching for several boxes (image px). Pure: returns per-box changes. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type AlignOp = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'distH' | 'distV' | 'sameW' | 'sameH';

export interface BoxChange {
  dx: number;
  dy: number;
  /** target size (only for sameW/sameH) */
  w?: number;
  h?: number;
}

export const canAlign = (n: number, op: AlignOp) => (op === 'distH' || op === 'distV' ? n >= 3 : n >= 2);

/** Size matching uses the first box (the first selected object) as the reference. */
export function align(boxes: Box[], op: AlignOp): BoxChange[] {
  const none = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (!canAlign(boxes.length, op)) return none;
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  switch (op) {
    case 'left':
      return boxes.map((b) => ({ dx: minX - b.x, dy: 0 }));
    case 'right':
      return boxes.map((b) => ({ dx: maxX - (b.x + b.w), dy: 0 }));
    case 'hcenter':
      return boxes.map((b) => ({ dx: (minX + maxX) / 2 - (b.x + b.w / 2), dy: 0 }));
    case 'top':
      return boxes.map((b) => ({ dx: 0, dy: minY - b.y }));
    case 'bottom':
      return boxes.map((b) => ({ dx: 0, dy: maxY - (b.y + b.h) }));
    case 'vcenter':
      return boxes.map((b) => ({ dx: 0, dy: (minY + maxY) / 2 - (b.y + b.h / 2) }));
    case 'distH':
    case 'distV': {
      const hz = op === 'distH';
      const pos = (b: Box) => (hz ? b.x : b.y);
      const len = (b: Box) => (hz ? b.w : b.h);
      const order = boxes.map((_, i) => i).sort((a, b) => pos(boxes[a]) - pos(boxes[b]) || a - b);
      const total = boxes.reduce((s, b) => s + len(b), 0);
      const gap = ((hz ? maxX - minX : maxY - minY) - total) / (boxes.length - 1);
      const out = none.slice();
      let at = hz ? minX : minY;
      for (const i of order) {
        const d = at - pos(boxes[i]);
        out[i] = hz ? { dx: d, dy: 0 } : { dx: 0, dy: d };
        at += len(boxes[i]) + gap;
      }
      return out;
    }
    case 'sameW':
      return boxes.map((_, i) => (i === 0 ? { dx: 0, dy: 0 } : { dx: 0, dy: 0, w: boxes[0].w }));
    case 'sameH':
      return boxes.map((_, i) => (i === 0 ? { dx: 0, dy: 0 } : { dx: 0, dy: 0, h: boxes[0].h }));
  }
}

/** Gaps between neighbours along an axis after sorting (for tests and the UI hint). */
export function gaps(boxes: Box[], axis: 'x' | 'y'): number[] {
  const s = [...boxes].sort((a, b) => a[axis] - b[axis]);
  const len = axis === 'x' ? 'w' : 'h';
  return s.slice(1).map((b, i) => b[axis] - (s[i][axis] + s[i][len]));
}

/**
 * Empty space between two boxes on each axis (0 when they overlap on that axis).
 * Negative values never appear: overlapping boxes have no gap on that axis.
 */
export function gapBetween(a: Box, b: Box): { h: number; v: number } {
  const h = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const v = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return { h, v };
}

export function formatGap(g: { h: number; v: number }, dpr = 1): string {
  const r = Math.round;
  const h = tr('가로', 'horizontal');
  const v = tr('세로', 'vertical');
  const css = dpr !== 1 ? ` ≈ CSS ${h} ${r(g.h / dpr)}, ${v} ${r(g.v / dpr)} @${dpr}x` : '';
  return `${tr('간격', 'Gap')}: ${h} ${r(g.h)}px, ${v} ${r(g.v)}px${css}`;
}
