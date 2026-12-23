/**
 * Screen and prompt language. Chosen once per page load, so plain constants can hold translated text;
 * switching in the menu saves the choice and reloads (App.tsx).
 */
export type Lang = 'ko' | 'en';

const isLang = (v: unknown): v is Lang => v === 'ko' || v === 'en';

/** ?lang= link, then the saved choice, then Korean if the browser lists it anywhere, else English. */
export function detectLang(link: string | null, saved: unknown, languages: readonly string[]): Lang {
  if (isLang(link)) return link;
  if (isLang(saved)) return saved;
  return languages.some((l) => /^ko\b/i.test(l)) ? 'ko' : 'en';
}

function savedLang(): unknown {
  try {
    return JSON.parse(localStorage.getItem('sp.lang') ?? 'null');
  } catch {
    return null;
  }
}

export const lang: Lang = detectLang(
  typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang'),
  savedLang(),
  navigator.languages ?? [navigator.language],
);

/** Both languages side by side at the place of use. */
export const tr = (ko: string, en: string): string => (lang === 'ko' ? ko : en);

/** English count with its noun: "1 image", "3 images". */
export const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
