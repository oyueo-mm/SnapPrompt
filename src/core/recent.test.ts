import { describe, expect, it } from 'vitest';
import { ago, normalizeRecent, pushRecent, titleOf, type RecentMeta } from './recent';

const m = (id: string, at = 0): RecentMeta => ({ id, at, title: id, images: 1, items: 0, thumb: '' });

describe('recent work list', () => {
  it('puts the newest first, drops duplicates and reports evicted ids', () => {
    let list: RecentMeta[] = [];
    for (const id of ['a', 'b', 'c']) list = pushRecent(list, m(id), 2).list;
    expect(list.map((x) => x.id)).toEqual(['c', 'b']);
    const r = pushRecent(list, m('d'), 2);
    expect(r.evicted).toEqual(['b']);
    expect(pushRecent(r.list, m('c', 5), 2).list.map((x) => [x.id, x.at])).toEqual([
      ['c', 5],
      ['d', 0],
    ]);
  });
  it('titles from the first instruction', () => {
    expect(titleOf(['', '  버튼   색 변경 ', 'x'], 2)).toBe('버튼 색 변경');
    expect(titleOf([], 2)).toBe('이미지 2장');
    expect(titleOf([], 0)).toBe('빈 작업');
    expect(titleOf(['가'.repeat(80)], 1)).toHaveLength(60);
  });
  it('ignores broken stored lists and formats age', () => {
    expect(normalizeRecent(null)).toEqual([]);
    expect(normalizeRecent([m('a'), { id: 1 }, null])).toHaveLength(1);
    const now = Date.UTC(2026, 11, 22, 12);
    expect(ago(now - 10_000, now)).toBe('방금');
    expect(ago(now - 5 * 60_000, now)).toBe('5분 전');
    expect(ago(now - 3 * 3600_000, now)).toBe('3시간 전');
    expect(ago(now - 3 * 86400_000, now)).toMatch(/12월 19일/);
  });
});
