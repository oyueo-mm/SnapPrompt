import { describe, expect, it } from 'vitest';
import { align, canAlign, formatGap, gapBetween, gaps, type Box } from './align';

const apply = (bs: Box[], op: Parameters<typeof align>[1]) =>
  align(bs, op).map((c, i) => ({ x: bs[i].x + c.dx, y: bs[i].y + c.dy, w: c.w ?? bs[i].w, h: c.h ?? bs[i].h }));

const boxes: Box[] = [
  { x: 10, y: 50, w: 100, h: 20 },
  { x: 200, y: 10, w: 40, h: 80 },
  { x: 400, y: 30, w: 60, h: 30 },
];

describe('align', () => {
  it('aligns edges and centres to the selection bounds', () => {
    expect(apply(boxes, 'left').map((b) => b.x)).toEqual([10, 10, 10]);
    expect(apply(boxes, 'right').map((b) => b.x + b.w)).toEqual([460, 460, 460]);
    expect(apply(boxes, 'hcenter').map((b) => b.x + b.w / 2)).toEqual([235, 235, 235]);
    expect(apply(boxes, 'top').map((b) => b.y)).toEqual([10, 10, 10]);
    expect(apply(boxes, 'bottom').map((b) => b.y + b.h)).toEqual([90, 90, 90]);
    expect(apply(boxes, 'vcenter').map((b) => b.y + b.h / 2)).toEqual([50, 50, 50]);
  });
  it('distributes equal gaps, keeping the outer boxes in place, in any selection order', () => {
    const shuffled = [boxes[2], boxes[0], boxes[1]];
    const out = apply(shuffled, 'distH');
    expect(gaps(out, 'x')).toEqual([125, 125]);
    expect(out[1].x).toBe(10);
    expect(out[0].x).toBe(400);
    const v = apply(boxes, 'distV');
    const g = gaps(v, 'y');
    expect(Math.abs(g[0] - g[1])).toBeLessThan(1e-9);
  });
  it('matches size to the first box and needs enough boxes', () => {
    expect(apply(boxes, 'sameW').map((b) => b.w)).toEqual([100, 100, 100]);
    expect(apply(boxes, 'sameH').map((b) => b.h)).toEqual([20, 20, 20]);
    expect(canAlign(2, 'distH')).toBe(false);
    expect(canAlign(1, 'left')).toBe(false);
    expect(align(boxes.slice(0, 2), 'distV')).toEqual([{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }]);
  });
});

describe('gapBetween', () => {
  it('measures empty space per axis, 0 when overlapping on that axis', () => {
    expect(gapBetween({ x: 0, y: 0, w: 100, h: 50 }, { x: 124, y: 10, w: 30, h: 30 })).toEqual({ h: 24, v: 0 });
    expect(gapBetween({ x: 124, y: 80, w: 30, h: 30 }, { x: 0, y: 0, w: 100, h: 50 })).toEqual({ h: 24, v: 30 });
    expect(formatGap({ h: 24, v: 0 })).toBe('간격: 가로 24px, 세로 0px');
    expect(formatGap({ h: 24, v: 0 }, 2)).toBe('간격: 가로 24px, 세로 0px ≈ CSS 가로 12, 세로 0 @2x');
  });
});
