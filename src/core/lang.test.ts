import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectLang } from './lang';

describe('detectLang', () => {
  it('link, then saved choice, then the browser languages', () => {
    expect(detectLang('en', 'ko', ['ko-KR'])).toBe('en');
    expect(detectLang(null, 'en', ['ko-KR'])).toBe('en');
    expect(detectLang('xx', 'xx', ['ko-KR'])).toBe('ko');
    expect(detectLang(null, null, ['en-US', 'ko'])).toBe('ko'); // Korean speakers with an English system keep Korean
    expect(detectLang(null, null, ['ja-JP', 'kok-IN'])).toBe('en');
  });
});

describe('English', () => {
  afterEach(() => vi.unstubAllGlobals());
  const load = async <T>(path: string): Promise<T> => {
    vi.resetModules();
    vi.stubGlobal('navigator', { languages: ['en-US'] });
    return import(path) as Promise<T>;
  };

  it('builds the whole prompt in English', async () => {
    const m = await load<typeof import('./instructions')>('./instructions');
    const text = m.toMarkdownPages(
      [
        [
          { id: '1', objectId: 'a', text: 'Make it wider', intent: 'change' },
          { id: '2', objectId: 'b', text: m.measureText({ dx: 30, dy: 40, distance: 50 }, 2) },
        ],
        [{ id: '3', text: '', intent: 'keep' }],
      ],
      { imageCount: 2, hasMeasurements: true, dpr: 2, marks: [{ a: [0.1, 0.2, 0.3, 0.4] }, undefined], guide: { redactions: 1 } },
    );
    expect(text).toBe(
      [
        'Please fix the numbered parts in the 2 attached screenshots as described below.',
        '',
        '[Image 1]',
        '1. [Change] Make it wider (position: 10~30% from left, 20~40% from top)',
        '2. Measured: distance 50px (horizontal 30px, vertical 40px) ≈ CSS 25px (horizontal 15, vertical 20) @2x',
        '',
        '[Image 2]',
        '3. [Keep] Leave this part as it is',
        '',
        'Note: measurements are in screenshot image pixels. "CSS" is that value divided by the 2x display scale.',
        'Note: I added the numbered circles and shapes. They are not part of the actual screen.',
        'Note: 1 solid-color block hides sensitive information. Do not treat it as part of the actual screen.',
        'Note: please do not change anything I did not mark.',
      ].join('\n'),
    );
    expect(m.guideLines(1, 2)[1]).toContain('2 solid-color blocks hide');
    expect(m.isMeasureText('측정: 거리 50px')).toBe(true); // written before switching the language
    expect(m.isMeasureText('Measured: distance 50px\nmake it 40')).toBe(false);
  });

  it('untouched built-in phrases follow the language, edited ones stay', async () => {
    const { DEFAULT_TEMPLATES: ko } = await import('./templates');
    const en = await load<typeof import('./templates')>('./templates');
    expect(en.normalizeTemplates([...ko])).toEqual(en.DEFAULT_TEMPLATES);
    expect(en.normalizeTemplates(ko.slice(1))).toEqual(ko.slice(1));
  });
});
