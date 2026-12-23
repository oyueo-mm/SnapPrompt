import { describe, expect, it } from 'vitest';
import type { Instruction } from './types';
import { blankMarks, defaultHeader, displayNumbers, guideLines, itemText, positionText, formatMeasurement, headerLine, MAX_HEADER, move, normalizeDpr, numberMap, prune, toHtml, toMarkdown, toMarkdownPages } from './instructions';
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

describe('blank marks', () => {
  it('numbers across pages, skipping done, text-only, written and "keep" ones', () => {
    const pages: Instruction[][] = [
      [{ id: 'a', objectId: 'o1', text: '' }, { id: 'b', objectId: 'o2', text: 'x', done: true }, { id: 'c', text: '' }],
      [{ id: 'd', objectId: 'o4', text: '', intent: 'keep' }, { id: 'e', objectId: 'o5', text: ' ' }],
    ];
    expect(blankMarks(pages)).toEqual([{ page: 0, sid: 'o1', n: 1 }, { page: 1, sid: 'o5', n: 4 }]);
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

import { fromLink, normalize, pasteHint, prefsKey, resolveMode, setMode } from './targets';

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

import { AGENTDOCK_ORIGIN, checkLimits, parseLink, readAck } from './agentdock';
describe('agentdock hand-off', () => {
  const p = (q: string) => parseLink(new URLSearchParams(q));
  it('accepts only the exact extension origin and a project token', () => {
    expect(p(`project=p-ab12cd34&return=${AGENTDOCK_ORIGIN}`)).toEqual({ project: 'p-ab12cd34', returnOrigin: AGENTDOCK_ORIGIN });
    expect(p(`project=p-ab12cd34&return=${AGENTDOCK_ORIGIN}/`)).toBeNull();
    expect(p('project=p-ab12cd34&return=chrome-extension://otherid')).toBeNull();
    expect(p(`project=my-app&return=${AGENTDOCK_ORIGIN}`)).toBeNull();
    expect(p(`project=p-AB12CD34&return=${AGENTDOCK_ORIGIN}`)).toBeNull();
    expect(p('project=p-ab12cd34')).toBeNull();
  });
  it('reports every limit, never silently passes', () => {
    const MB = 1048576;
    expect(checkLimits('1. x', [{ size: MB }])).toEqual([]);
    expect(checkLimits('  ', [])).toHaveLength(1);
    expect(checkLimits('a'.repeat(20_001), [])[0]).toContain('20,000');
    expect(checkLimits('x', Array(21).fill({ size: 1 }))[0]).toContain('21장');
    const big = checkLimits('x', [{ size: 11 * MB }, { size: 5 * MB }]);
    expect(big[0]).toContain('이미지 1');
    const total = checkLimits('x', Array(6).fill({ size: 9 * MB }));
    expect(total.join()).toContain('합계');
    expect(checkLimits('x', [{ size: 9 * MB }], { size: 11 * MB })[0]).toContain('합성');
  });
  it('acks must come from the opener, the extension origin and match the id', () => {
    const ack = { type: 'snapprompt/ack', version: 1, id: 'm1', ok: true };
    expect(readAck(ack, AGENTDOCK_ORIGIN, true, 'm1')?.ok).toBe(true);
    expect(readAck(ack, AGENTDOCK_ORIGIN, false, 'm1')).toBeNull();
    expect(readAck(ack, 'https://evil.example', true, 'm1')).toBeNull();
    expect(readAck(ack, AGENTDOCK_ORIGIN, true, 'm2')).toBeNull();
    expect(readAck({ ...ack, ok: false, reason: 'unknown-project' }, AGENTDOCK_ORIGIN, true, 'm1')?.reason).toBe('unknown-project');
  });
});

describe('prompt header and CSS px conversion', () => {
  const list = [{ id: 'a', objectId: 's', text: '고치기' }];
  it('uses a custom header with {n} and falls back when blank', () => {
    expect(toMarkdownPages([list, list], { imageCount: 2, hasMeasurements: false, header: '스크린샷 {n}장 확인' }).split('\n')[0]).toBe('스크린샷 2장 확인');
    expect(toMarkdown(list, { imageCount: 1, hasMeasurements: false, header: '  ' }).split('\n')[0]).toBe(defaultHeader(1));
    expect(headerLine(0, undefined)).toBe('아래 지시대로 수정해 주세요.');
    expect(headerLine(1, 'x'.repeat(MAX_HEADER + 50)).length).toBe(MAX_HEADER);
  });
  it('multi-line header keeps its lines before the list', () => {
    const md = toMarkdown(list, { imageCount: 1, hasMeasurements: false, header: '1행\n2행' });
    expect(md.split('\n').slice(0, 4)).toEqual(['1행', '2행', '', '1. 고치기']);
  });
  it('formats measurements in image px, adding CSS px only when a scale is set', () => {
    const m = { dx: -300, dy: 400, distance: 500 };
    expect(formatMeasurement(m)).toBe('거리 500px (가로 300px, 세로 400px)');
    expect(formatMeasurement(m, 2)).toBe('거리 500px (가로 300px, 세로 400px) ≈ CSS 250px (가로 150, 세로 200) @2x');
    expect(formatMeasurement(m, 1.5)).toContain('CSS 333px');
    const note = toMarkdown(list, { imageCount: 1, hasMeasurements: true, dpr: 2 });
    expect(note).toContain('화면 배율 2x');
  });
  it('normalizes stored screen scale', () => {
    expect(normalizeDpr(2)).toBe(2);
    expect(normalizeDpr(1.333)).toBe(1.33);
    expect([normalizeDpr('2'), normalizeDpr(0), normalizeDpr(9), normalizeDpr(NaN)]).toEqual([1, 1, 1, 1]);
  });
});

describe('checked-off instructions', () => {
  const list = [
    { id: 'a', objectId: 'o1', text: '하나' },
    { id: 'b', objectId: 'o2', text: '둘', done: true },
    { id: 'c', objectId: 'o3', text: '셋' },
  ];
  it('are skipped by numbering, so badges and the prompt stay in step', () => {
    expect([...numberMap(list, 2)]).toEqual([
      ['o1', 3],
      ['o3', 4],
    ]);
    expect(displayNumbers(list)).toEqual([1, null, 2]);
    const md = toMarkdownPages([list], { imageCount: 1, hasMeasurements: false });
    expect(md).toContain('1. 하나\n2. 셋');
    expect(md).not.toContain('둘');
  });
  it('leave nothing to copy when all are done', () => {
    expect(toMarkdownPages([[{ id: 'x', text: '끝', done: true }]], { imageCount: 1, hasMeasurements: false })).toBe('');
  });
});

describe('prompt positions and closing notes', () => {
  it('adds the mark position after the first line only', () => {
    expect(positionText([0.123, 0.4, 0.3, 0.552])).toBe('(위치: 가로 12~30%, 세로 40~55%)');
    expect(positionText([0.5, 0.5, 0.502, 0.9])).toBe('(위치: 가로 50%, 세로 50~90%)');
    expect(itemText({ id: 'a', text: '두 줄\n설명' }, [0, 0, 1, 1])).toBe('두 줄 (위치: 가로 0~100%, 세로 0~100%)\n설명');
    const md = toMarkdownPages([[{ id: 'a', objectId: 'o1', text: '색 변경' }, { id: 'b', text: '여백' }]], {
      imageCount: 1,
      hasMeasurements: false,
      marks: [{ o1: [0.1, 0.2, 0.3, 0.4] }],
      guide: { redactions: 2 },
    });
    expect(md).toContain('1. 색 변경 (위치: 가로 10~30%, 세로 20~40%)\n2. 여백');
    expect(md).toContain('2곳은 민감한 정보를 가린 것');
    expect(md.trim().endsWith('표시하지 않은 부분은 바꾸지 말아 주세요.')).toBe(true);
  });
  it('has no notes without images, and no redaction line without redactions', () => {
    expect(guideLines(0, 3)).toEqual([]);
    expect(guideLines(1, 0).join()).not.toContain('가린');
  });
  it('sizes composite text by the long side so it survives the model downscale', () => {
    const tall = compositeLayout(1200, 6000, () => 100).fontSize;
    expect((tall * 1568) / 6000).toBeGreaterThanOrEqual(15.9);
    expect(compositeLayout(1920, 1080, () => 100).fontSize).toBe(32);
  });
});

describe('Claude Code target', () => {
  it('copies one part at a time and tells which key pastes images', () => {
    expect(resolveMode({ target: 'claudecode', overrides: {} })).toBe('sequence');
    expect(pasteHint('claudecode', true)).toContain('Alt+V');
    expect(pasteHint('claudecode', false)).toContain('Ctrl+V');
  });
  it('names where to paste for a known service only', () => {
    expect(pasteHint('claude', true)).toBe('Claude에 Ctrl+V로 붙여넣으세요');
    expect(pasteHint('claude', false, true)).toBe('Claude에 붙여넣으세요'); // phone: no keys
    expect(pasteHint('other', true)).toBeUndefined();
  });
});

describe('instruction intent', () => {
  it('is shown as a label before the text, and "keep" needs no text', () => {
    expect(itemText({ id: 'a', text: '로그인 버튼이 안 눌림', intent: 'bug' })).toBe('[버그] 로그인 버튼이 안 눌림');
    expect(itemText({ id: 'b', text: '', intent: 'keep' })).toBe('[유지] 이 부분은 그대로 두세요');
    expect(itemText({ id: 'c', text: '두 줄\n둘째', intent: 'ask' }, [0, 0, 0.5, 0.5])).toBe('[질문] 두 줄 (위치: 가로 0~50%, 세로 0~50%)\n둘째');
  });
});

describe('positions in a stacked composite', () => {
  it('name the screenshot they refer to', () => {
    expect(itemText({ id: 'a', text: '색' }, [0.1, 0.2, 0.3, 0.4], 2)).toBe('색 (이미지 2 위치: 가로 10~30%, 세로 20~40%)');
  });
});
