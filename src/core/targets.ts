import { keys } from './keys';
import { tr } from './lang';
import type { CopyMode } from './types';

export type Target = 'claude' | 'claudecode' | 'chatgpt' | 'codex' | 'other';

/**
 * Default copy mode per paste target. Only "verified" defaults come from a real paste test
 * (docs/VERIFICATION.md); the rest are the safest choice until verified.
 */
export const TARGETS: { id: Target; label: string; mode: CopyMode; verified: boolean }[] = [
  { id: 'claude', label: 'Claude', mode: 'both', verified: true },
  // terminal: an image and text can't be pasted together, so one at a time (image paste: Ctrl+V, Alt+V on Windows)
  { id: 'claudecode', label: 'Claude Code', mode: 'sequence', verified: false },
  { id: 'chatgpt', label: 'ChatGPT', mode: 'composite', verified: true },
  { id: 'codex', label: 'Codex', mode: 'composite', verified: false },
  { id: 'other', label: tr('기타', 'Other'), mode: 'sequence', verified: false },
];

export interface CopyPrefs {
  target: Target;
  /** user overrides; absent = automatic default for the target */
  overrides: Partial<Record<Target, CopyMode>>;
}

export const defaultMode = (t: Target): CopyMode => TARGETS.find((x) => x.id === t)?.mode ?? 'sequence';

export const resolveMode = (p: CopyPrefs): CopyMode => p.overrides[p.target] ?? defaultMode(p.target);

/** Choosing the target's own default clears the override so future default changes apply. */
export function setMode(p: CopyPrefs, mode: CopyMode): CopyPrefs {
  const overrides = { ...p.overrides };
  if (mode === defaultMode(p.target)) delete overrides[p.target];
  else overrides[p.target] = mode;
  return { ...p, overrides };
}

export function normalize(raw: unknown): CopyPrefs {
  const r = raw as Partial<CopyPrefs> | null;
  const target = TARGETS.some((t) => t.id === r?.target) ? (r!.target as Target) : 'claude';
  return { target, overrides: typeof r?.overrides === 'object' && r?.overrides ? r.overrides : {} };
}

const MODES: CopyMode[] = ['both', 'composite', 'sequence', 'image', 'text'];

/** Applies AgentDock / deep-link params (?target=&mode=) on top of saved prefs. Unknown values are ignored. */
export function fromLink(saved: CopyPrefs, params: URLSearchParams): CopyPrefs {
  let p = saved;
  const t = params.get('target');
  if (t && TARGETS.some((x) => x.id === t)) p = { ...p, target: t as Target };
  const m = params.get('mode');
  if (m && (MODES as string[]).includes(m)) p = setMode(p, m as CopyMode);
  return p;
}

/** Extra line for the copy toast: where to go next, and the key where pasting works in a non-obvious way. */
export function pasteHint(t: Target, isWindows: boolean, touch = false): string | undefined {
  if (t === 'claudecode') return tr(`Claude Code에서 이미지는 ${isWindows ? 'Alt+V' : 'Ctrl+V'}로 붙여넣습니다`, `Paste images into Claude Code with ${isWindows ? 'Alt+V' : 'Ctrl+V'}`);
  if (t === 'other') return undefined;
  const name = TARGETS.find((x) => x.id === t)!.label;
  if (touch) return tr(`${name}에 붙여넣으세요`, `Paste into ${name}`);
  return tr(`${name}에 ${keys('Ctrl+V')}로 붙여넣으세요`, `Paste into ${name} with ${keys('Ctrl+V')}`);
}

/** Storage key for copy prefs; a valid ?project= keeps choices per project. */
export function prefsKey(params: URLSearchParams): string {
  const p = params.get('project');
  return p && /^[\w.-]{1,64}$/.test(p) ? `copy:${p}` : 'copy';
}
