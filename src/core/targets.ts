import type { CopyMode } from './types';

export type Target = 'claude' | 'chatgpt' | 'codex' | 'other';

/**
 * Default copy mode per paste target. Only "verified" defaults come from a real paste test
 * (docs/VERIFICATION.md); the rest are the safest choice until verified.
 */
export const TARGETS: { id: Target; label: string; mode: CopyMode; verified: boolean }[] = [
  { id: 'claude', label: 'Claude', mode: 'both', verified: true },
  { id: 'chatgpt', label: 'ChatGPT', mode: 'composite', verified: true },
  { id: 'codex', label: 'Codex', mode: 'composite', verified: false },
  { id: 'other', label: '기타', mode: 'sequence', verified: false },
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
