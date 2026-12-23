import { tr } from './lang';

/**
 * Global shortcut strings for the desktop app, in the format the Tauri shortcut plugin parses
 * ("Ctrl+Shift+Digit2"). Same rules as desktop/src-tauri/src/settings.rs `valid_accel`.
 */
const MODS = ['Ctrl', 'Alt', 'Shift', 'Super'] as const;
const NAMED = new Set([
  'Backquote', 'Backslash', 'BracketLeft', 'BracketRight', 'Comma', 'Equal', 'Minus', 'Period', 'Quote', 'Semicolon', 'Slash',
  'Space', 'Tab', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PrintScreen', 'Pause', 'ScrollLock',
]);

export interface KeyLike { code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }

const keyOk = (k: string) =>
  /^Key[A-Z]$/.test(k) || /^Digit[0-9]$/.test(k) || /^Numpad[0-9]$/.test(k) || /^F([1-9]|1[0-9]|2[0-4])$/.test(k) || NAMED.has(k);

/** Accelerator for a keydown, or null while only modifiers are held / for keys the plugin cannot bind. */
export function fromKeyEvent(e: KeyLike): string | null {
  if (!keyOk(e.code)) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
  return [...mods, e.code].join('+');
}

export function validAccel(a: string): boolean {
  if (!a || a.length > 40) return false;
  const parts = a.split('+');
  const key = parts.pop()!;
  if (!keyOk(key)) return false;
  let last = -1;
  for (const m of parts) {
    const i = MODS.indexOf(m as (typeof MODS)[number]);
    if (i <= last) return false;
    last = i;
  }
  const strong = parts.some((m) => m !== 'Shift');
  const loneOk = key === 'PrintScreen' || /^F(1[3-9]|2[0-4])$/.test(key);
  return (strong || loneOk) && !(parts.includes('Ctrl') && parts.includes('Alt') && key === 'Delete');
}

/** Why an accelerator cannot be used, or null. */
export function accelProblem(a: string): string | null {
  if (validAccel(a)) return null;
  const key = a.split('+').pop() ?? '';
  if (!keyOk(key)) return tr('이 키는 전역 단축키로 쓸 수 없습니다', 'This key cannot be used as a global shortcut');
  return tr('Ctrl, Alt 또는 Win과 함께 눌러 주세요 (PrintScreen, F13~F24는 단독 가능)', 'Combine it with Ctrl, Alt or Win (PrintScreen and F13–F24 also work alone)');
}

/** "Ctrl+Shift+Digit2" → "Ctrl+Shift+2", "Super" → "Win". */
export const accelLabel = (a: string) =>
  a ? a.split('+').map((p) => (p === 'Super' ? 'Win' : p.replace(/^(Digit|Key)/, ''))).join('+') : tr('없음', 'none');
