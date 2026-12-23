/**
 * Finds text that usually shouldn't be sent to an AI (emails, phone numbers, ID/card numbers, keys and
 * tokens) in OCR output, and where it is, so it can be offered for 가리기. Pure: OCR words in, boxes out.
 */
import { tr } from './lang';
import type { IRect } from './crop';

export interface OcrWord {
  text: string;
  /** image px */
  box: IRect;
}

export type SensitiveKind = 'email' | 'phone' | 'rrn' | 'card' | 'key';

export interface Finding {
  kind: SensitiveKind;
  text: string;
  box: IRect;
}

export const KIND_LABEL: Record<SensitiveKind, string> = {
  email: tr('이메일', 'Email'),
  phone: tr('전화번호', 'Phone number'),
  rrn: tr('주민등록번호', 'Korean ID number'),
  card: tr('카드 번호', 'Card number'),
  key: tr('API 키·토큰', 'API key / token'),
};

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = +digits[digits.length - 1 - i];
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** A long run of letters+digits that looks random (not a word, a path or a plain number). */
function looksLikeSecret(s: string): boolean {
  if (s.length < 24 || !/^[A-Za-z0-9_\-+/=.]+$/.test(s)) return false;
  if (!/[0-9]/.test(s) || !/[A-Za-z]/.test(s)) return false;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((r) => r.test(s)).length;
  return classes >= 2 && new Set(s).size >= 12;
}

const RULES: { kind: SensitiveKind; re: RegExp; ok?: (m: string) => boolean }[] = [
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // well-known key prefixes (OpenAI/Anthropic, GitHub, AWS, Google, Slack, Stripe)
  {
    kind: 'key',
    re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|[rs]k_(?:live|test)_[A-Za-z0-9]{16,})/g,
  },
  { kind: 'rrn', re: /\b\d{6}\s?-\s?[1-8]\d{6}\b/g },
  { kind: 'card', re: /\b(?:\d[ -]?){13,19}\b/g, ok: (m) => luhn(m.replace(/\D/g, '')) && !/^(\d)\1+$/.test(m.replace(/\D/g, '')) },
  // Korean mobile/landline/representative numbers and +82 forms
  {
    kind: 'phone',
    re: /(?:\+82[ -]?(?:\(0\))?|\b0)(?:1[016789]|2|[3-6][1-5]|70)[ .)-]?\d{3,4}[ .-]?\d{4}\b|\b1[5-9]\d{2}-\d{4}\b/g,
  },
];

/**
 * Words of one OCR line → findings. Words are joined with single spaces and each match is mapped back to
 * the words it touches, whose boxes are merged.
 */
export function findInLine(words: OcrWord[]): Finding[] {
  if (!words.length) return [];
  const starts: number[] = [];
  let text = '';
  for (const w of words) {
    if (text) text += ' ';
    starts.push(text.length);
    text += w.text;
  }
  const out: Finding[] = [];
  const taken: [number, number][] = [];
  const add = (kind: SensitiveKind, from: number, to: number) => {
    if (taken.some(([a, b]) => from < b && to > a)) return;
    taken.push([from, to]);
    const hit = words.filter((_, i) => starts[i] < to && starts[i] + words[i].text.length > from);
    out.push({ kind, text: text.slice(from, to), box: union(hit.map((w) => w.box)) });
  };
  for (const r of RULES) {
    for (const m of text.matchAll(r.re)) {
      if (r.ok && !r.ok(m[0])) continue;
      add(r.kind, m.index!, m.index! + m[0].length);
    }
  }
  // unprefixed secrets: a single long random-looking token (after stripping "key=" style labels)
  words.forEach((w, i) => {
    const token = w.text.replace(/^[^=:]*[=:]/, '').replace(/^["'`]|["'`,;]$/g, '');
    if (looksLikeSecret(token)) add('key', starts[i], starts[i] + w.text.length);
  });
  return out;
}

export function union(boxes: IRect[]): IRect {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Box grown by a margin (so letter edges are covered), kept inside the image. */
export function padBox(b: IRect, imgW: number, imgH: number): IRect {
  const p = Math.max(2, Math.round(b.h * 0.2));
  const x = Math.max(0, b.x - p);
  const y = Math.max(0, b.y - p);
  return { x, y, w: Math.min(imgW, b.x + b.w + p) - x, h: Math.min(imgH, b.y + b.h + p) - y };
}

/** Shown in the list without repeating the whole secret: keeps the first and last few characters. */
export function maskText(s: string): string {
  const t = s.trim();
  if (t.length <= 6) return t[0] + '•'.repeat(Math.max(1, t.length - 1));
  const keep = Math.min(4, Math.floor(t.length / 4));
  return `${t.slice(0, keep)}${'•'.repeat(Math.min(8, t.length - keep * 2))}${t.slice(-keep)}`;
}
