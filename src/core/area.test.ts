import { describe, expect, it } from 'vitest';
import { bigEnough, toImageRect } from './area';

describe('area overlay mapping', () => {
  it('scales CSS px to screenshot px (150% display scaling)', () => {
    // 2560x1440 monitor at 150% → 1706.67x960 CSS px viewport
    expect(toImageRect([100, 100], [300, 200], [2560 / 1.5, 960], [2560, 1440])).toEqual({ x: 150, y: 150, w: 300, h: 150 });
  });
  it('normalises reverse drags and clamps to the image', () => {
    expect(toImageRect([500, 400], [-20, 10], [1000, 500], [1000, 500])).toEqual({ x: 0, y: 10, w: 500, h: 390 });
  });
  it('rejects click-sized selections', () => {
    expect(bigEnough({ x: 0, y: 0, w: 3, h: 50 })).toBe(false);
    expect(bigEnough({ x: 0, y: 0, w: 4, h: 4 })).toBe(true);
  });
});
