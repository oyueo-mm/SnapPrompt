import { describe, expect, it } from 'vitest';
import { changedRegions, diffMask } from './diff';

function img(w: number, h: number, v = 255) {
  return { data: new Uint8ClampedArray(w * h * 4).fill(v), width: w, height: h };
}
function paint(im: ReturnType<typeof img>, x: number, y: number, w: number, h: number, v: number) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const o = (j * im.width + i) * 4;
      im.data[o] = im.data[o + 1] = im.data[o + 2] = v;
    }
}

describe('diffMask', () => {
  it('identical images have no changes', () => {
    const r = diffMask(img(20, 20), img(20, 20));
    expect(r.changed).toBe(0);
    expect(r.bbox).toBeNull();
  });
  it('respects threshold and reports bbox', () => {
    const a = img(20, 20);
    const b = img(20, 20);
    paint(b, 5, 6, 3, 2, 0);
    paint(b, 0, 0, 1, 1, 240); // diff 15 <= 24
    const r = diffMask(a, b);
    expect(r.changed).toBe(6);
    expect(r.bbox).toEqual({ x: 5, y: 6, w: 3, h: 2 });
  });
  it('uses the intersection for mismatched sizes', () => {
    const a = img(30, 10);
    const b = img(10, 20);
    paint(b, 0, 15, 5, 5, 0); // outside intersection
    paint(b, 2, 2, 2, 2, 0);
    const r = diffMask(a, b);
    expect(r.width).toBe(10);
    expect(r.height).toBe(10);
    expect(r.changed).toBe(4);
  });
});

describe('changedRegions', () => {
  it('splits two separate blobs', () => {
    const a = img(200, 100);
    const b = img(200, 100);
    paint(b, 5, 5, 10, 10, 0);
    paint(b, 150, 60, 20, 20, 0);
    const { mask, width, height } = diffMask(a, b);
    const regions = changedRegions(mask, width, height);
    expect(regions).toHaveLength(2);
  });
  it('merges diagonal neighbours', () => {
    const m = new Uint8Array(64 * 64);
    m[1] = 1;
    m[20 * 64 + 20] = 1;
    expect(changedRegions(m, 64, 64)).toHaveLength(1);
  });
});
