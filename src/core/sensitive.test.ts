import { describe, expect, it } from 'vitest';
import { findInLine, maskText, padBox, type OcrWord } from './sensitive';

const line = (s: string): OcrWord[] => {
  let x = 0;
  return s.split(' ').map((text) => {
    const w = { text, box: { x, y: 10, w: text.length * 10, h: 20 } };
    x += text.length * 10 + 10;
    return w;
  });
};
const kinds = (s: string) => findInLine(line(s)).map((f) => [f.kind, f.text]);

describe('sensitive text in OCR lines', () => {
  it('finds emails, phones, ID and card numbers', () => {
    expect(kinds('문의 hong.gil@example.co.kr 로 연락')).toEqual([['email', 'hong.gil@example.co.kr']]);
    expect(kinds('휴대폰 010-1234-5678')).toEqual([['phone', '010-1234-5678']]);
    expect(kinds('Tel +82 10 1234 5678')).toEqual([['phone', '+82 10 1234 5678']]);
    expect(kinds('대표 1588-1234')).toEqual([['phone', '1588-1234']]);
    expect(kinds('주민 900101-1234567')).toEqual([['rrn', '900101-1234567']]);
    expect(kinds('카드 4242 4242 4242 4242')).toEqual([['card', '4242 4242 4242 4242']]);
    expect(kinds('주문 1234 5678 9012 3456')).toEqual([]); // fails the card checksum
  });
  it('finds keys by prefix and random-looking tokens, not ordinary words or numbers', () => {
    expect(kinds('OPENAI_API_KEY=sk-proj-abcDEF1234567890xyz')).toEqual([['key', 'sk-proj-abcDEF1234567890xyz']]);
    expect(kinds('token ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4')).toEqual([['key', 'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4']]);
    expect(kinds('secret: 9fQ2xL7pR4tZ8mW1vK6nB3hJ5cY0')).toEqual([['key', '9fQ2xL7pR4tZ8mW1vK6nB3hJ5cY0']]);
    expect(kinds('Version 2026-12-23 build 1234567890 internationalization')).toEqual([]);
  });
  it('maps a match spanning words to their merged box', () => {
    const [f] = findInLine(line('Tel +82 10 1234 5678'));
    expect(f.box).toEqual({ x: 40, y: 10, w: 160, h: 20 });
    expect(padBox({ x: 0, y: 5, w: 50, h: 20 }, 40, 100)).toEqual({ x: 0, y: 1, w: 40, h: 28 });
  });
  it('masks the middle in the list', () => {
    expect(maskText('010-1234-5678')).toBe('010•••••••678');
    expect(maskText('abc')).toBe('a••');
  });
});
