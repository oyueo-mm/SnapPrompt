import { lang } from './lang';

/** Reusable feedback phrases (local only). */
const DEFAULTS_KO = [
  '정렬을 맞춰 주세요',
  '여백을 줄여 주세요',
  '글자 크기를 키워 주세요',
  '색상을 주변 요소와 맞춰 주세요',
  '이 요소를 삭제해 주세요',
  '오타를 수정해 주세요',
  '클릭해도 동작하지 않습니다. 원인을 찾아 고쳐 주세요',
  '좁은 화면(모바일)에서도 깨지지 않게 해 주세요',
];
const DEFAULTS_EN = [
  'Please align these',
  'Please reduce the spacing',
  'Please make the text larger',
  'Please match the color to the surrounding elements',
  'Please remove this element',
  'Please fix the typo',
  'Nothing happens when I click this. Please find the cause and fix it',
  'Please make sure this does not break on narrow (mobile) screens',
];
export const DEFAULT_TEMPLATES = lang === 'ko' ? DEFAULTS_KO : DEFAULTS_EN;
const isDefault = (list: string[]) => [DEFAULTS_KO, DEFAULTS_EN].some((d) => d.length === list.length && d.every((t, i) => t === list[i]));

const MAX = 40;

export function normalizeTemplates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_TEMPLATES;
  const out = [...new Set(raw.filter((x): x is string => typeof x === 'string').map((s) => s.trim()).filter(Boolean))];
  // the untouched built-in list follows the language
  return isDefault(out) ? DEFAULT_TEMPLATES : out.slice(0, MAX);
}

export function addTemplate(list: string[], text: string): string[] {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t || list.includes(t)) return list;
  return [t, ...list].slice(0, MAX);
}

export const removeTemplate = (list: string[], t: string) => list.filter((x) => x !== t);

/** Insert a phrase into an instruction: replaces empty text, otherwise appends as a new sentence. */
export function applyTemplate(text: string, phrase: string): string {
  const cur = text.trimEnd();
  if (!cur) return phrase;
  return /[.!?。]$/.test(cur) ? `${cur} ${phrase}` : `${cur}. ${phrase}`;
}
