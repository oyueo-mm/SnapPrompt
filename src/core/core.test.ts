import { describe, expect, it } from 'vitest';
import { move, numberMap, prune, toHtml, toMarkdown } from './instructions';
import { History } from './history';
import { canvasFits, compositeLayout, stackSize, wrapText } from './layout';

const list = [
  { id: 'a', objectId: 'o1', text: '버튼 색상 변경' },
  { id: 'b', text: '전체 여백 축소' },
  { id: 'c', objectId: 'o3', text: '두 줄\n설명' },
];

describe('instructions', () => {
  it('numbers follow order and survive reorder', () => {
    expect([...numberMap(list)]).toEqual([['o1', 1], ['o3', 3]]);
    const r = move(list, 2, 0);
    expect(numberMap(r).get('o3')).toBe(1);
    expect(numberMap(r).get('o1')).toBe(2);
    expect(r.map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });
  it('prune removes dangling links only', () => {
    expect(prune(list, new Set(['o1'])).map((i) => i.id)).toEqual(['a', 'b']);
    expect(prune(list, new Set(['o1', 'o3']))).toBe(list);
  });
  it('markdown', () => {
    const md = toMarkdown(list, { imageCount: 1, hasMeasurements: true });
    expect(md).toContain('1. 버튼 색상 변경');
    expect(md).toContain('3. 두 줄\n   설명');
    expect(md).toContain('CSS 픽셀');
    expect(toMarkdown([], { imageCount: 1, hasMeasurements: false })).toBe('');
    expect(toMarkdown([{ id: 'x', text: ' ' }], { imageCount: 1, hasMeasurements: false })).toContain('1. (이미지의 표시 참고)');
  });
  it('html escapes and lists', () => {
    const html = toHtml(toMarkdown([{ id: 'x', text: '<b>&' }], { imageCount: 1, hasMeasurements: false }));
    expect(html).toContain('<ol><li>&lt;b&gt;&amp;</li></ol>');
  });
});

describe('history', () => {
  it('undo/redo', () => {
    const h = new History(0);
    h.push(1);
    h.push(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(0);
    expect(h.undo()).toBeUndefined();
    expect(h.redo()).toBe(1);
    h.push(5);
    expect(h.canRedo).toBe(false);
    expect(h.push(5)).toBe(false);
  });
});

describe('layout', () => {
  const m = (s: string) => [...s].length * 10;
  it('wraps words and hard-breaks long tokens', () => {
    expect(wrapText('aaa bbb ccc', 75, m)).toEqual(['aaa bbb', 'ccc']);
    expect(wrapText('가나다라마바사아자차', 50, m)).toEqual(['가나다라마', '바사아자차']);
    expect(wrapText('a\n\nb', 100, m)).toEqual(['a', '', 'b']);
  });
  it('never shrinks the image', () => {
    const l = compositeLayout(3840, 2160, () => 200);
    expect(l.width).toBe(3840);
    expect(l.height).toBeGreaterThan(2160 + 200);
    expect(compositeLayout(200, 100, () => 10).width).toBe(560);
  });
});

import { fromLink, normalize, prefsKey, resolveMode, setMode } from './targets';

describe('copy targets', () => {
  it('auto defaults per target, overrides remembered per target', () => {
    let p = normalize(null);
    expect(p.target).toBe('claude');
    expect(resolveMode(p)).toBe('both');
    p = { ...p, target: 'chatgpt' };
    expect(resolveMode(p)).toBe('composite');
    p = setMode(p, 'sequence');
    expect(resolveMode(p)).toBe('sequence');
    expect(resolveMode({ ...p, target: 'claude' })).toBe('both');
    p = setMode(p, 'composite'); // back to default → override cleared
    expect(p.overrides.chatgpt).toBeUndefined();
    expect(normalize({ target: 'bogus', overrides: 3 })).toEqual({ target: 'claude', overrides: {} });
  });
});

describe('canvas limits', () => {
  it('stackSize sums heights with gap and takes max width', () => {
    expect(stackSize([{ width: 800, height: 500 }])).toEqual({ width: 800, height: 500, gap: 0 });
    const s = stackSize([{ width: 2400, height: 1600 }, { width: 1000, height: 600 }]);
    expect(s).toEqual({ width: 2400, height: 1600 + 600 + 12, gap: 12 });
  });
  it('canvasFits rejects side and area overflow', () => {
    expect(canvasFits(3840, 2160 * 10)).toBe(true);
    expect(canvasFits(1000, 40000)).toBe(false);
    expect(canvasFits(20000, 20000)).toBe(false);
    expect(canvasFits(0, 10)).toBe(false);
  });
});

describe('deep link', () => {
  const base = normalize(null);
  it('applies target and mode, ignores unknown values', () => {
    const p = fromLink(base, new URLSearchParams('target=chatgpt&mode=sequence'));
    expect(p.target).toBe('chatgpt');
    expect(resolveMode(p)).toBe('sequence');
    const q = fromLink(base, new URLSearchParams('target=evil&mode=rm'));
    expect(q).toEqual(base);
  });
  it('project key is sanitized', () => {
    expect(prefsKey(new URLSearchParams('project=my-app.v2'))).toBe('copy:my-app.v2');
    expect(prefsKey(new URLSearchParams('project=../x y'))).toBe('copy');
    expect(prefsKey(new URLSearchParams(''))).toBe('copy');
  });
});

import { snapBox } from './snap';
describe('snapBox', () => {
  const targets = { xs: [0, 500, 1000], ys: [0, 300, 600] };
  it('snaps nearest edge or centre within threshold', () => {
    const r = snapBox({ left: 497, top: 100, width: 100, height: 50 }, targets, 6);
    expect(r).toEqual({ dx: 3, dy: 0, gx: 500, gy: null });
    const c = snapBox({ left: 448, top: 276, width: 100, height: 50 }, targets, 6); // centre x 498, centre y 301
    expect(c).toEqual({ dx: 2, dy: -1, gx: 500, gy: 300 });
  });
  it('does nothing outside threshold', () => {
    expect(snapBox({ left: 520, top: 120, width: 10, height: 10 }, targets, 6)).toEqual({ dx: 0, dy: 0, gx: null, gy: null });
  });
});

import { dragRect, intersects } from './crop';
describe('crop', () => {
  it('dragRect normalizes direction, rounds and clamps', () => {
    expect(dragRect(300.4, 200.6, 100.2, 50.1, 1000, 800)).toEqual({ x: 100, y: 50, w: 200, h: 151 });
    expect(dragRect(-20, -5, 1200, 900, 1000, 800)).toEqual({ x: 0, y: 0, w: 1000, h: 800 });
  });
  it('intersects excludes boxes fully outside', () => {
    const r = { x: 100, y: 100, w: 100, h: 100 };
    expect(intersects(r, { left: 150, top: 150, width: 10, height: 10 })).toBe(true);
    expect(intersects(r, { left: 0, top: 0, width: 100, height: 100 })).toBe(false);
    expect(intersects(r, { left: 190, top: 0, width: 50, height: 120 })).toBe(true);
  });
});

import { addTemplate, applyTemplate, normalizeTemplates, removeTemplate, DEFAULT_TEMPLATES } from './templates';
describe('templates', () => {
  it('normalizes stored lists', () => {
    expect(normalizeTemplates(null)).toBe(DEFAULT_TEMPLATES);
    expect(normalizeTemplates([' a ', 'a', 3, '', 'b'])).toEqual(['a', 'b']);
  });
  it('adds to front without duplicates, removes', () => {
    expect(addTemplate(['x'], '  새  문구 ')).toEqual(['새 문구', 'x']);
    expect(addTemplate(['x'], 'x')).toEqual(['x']);
    expect(removeTemplate(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('applies to empty or existing text', () => {
    expect(applyTemplate('', '여백을 줄여 주세요')).toBe('여백을 줄여 주세요');
    expect(applyTemplate('버튼 색 변경', '정렬')).toBe('버튼 색 변경. 정렬');
    expect(applyTemplate('끝났다. ', '정렬')).toBe('끝났다. 정렬');
  });
});
