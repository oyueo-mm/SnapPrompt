import { describe, expect, it } from 'vitest';
import { tidy } from './ocr';

describe('ocr tidy', () => {
  it('trims lines and blank runs without touching words', () => {
    expect(tidy('  Save  \n\n\n\n더 큰 글씨 ')).toBe('Save\n\n더 큰 글씨');
  });
});
