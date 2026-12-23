import { expect, it } from 'vitest';
import { isMacPlatform, keys } from './keys';

it('shows Mac key names only on a Mac', () => {
  expect(keys('Ctrl+Z / Ctrl+Shift+Z', false)).toBe('Ctrl+Z / Ctrl+Shift+Z');
  expect(keys('Ctrl+Z / Ctrl+Shift+Z', true)).toBe('⌘+Z / ⌘+Shift+Z');
  expect(keys('실행 취소 (Ctrl+Z) · Alt+↑', true)).toBe('실행 취소 (⌘+Z) · ⌥+↑');
  expect(isMacPlatform({ platform: 'MacIntel' })).toBe(true);
  expect(isMacPlatform({ platform: 'Win32' })).toBe(false);
});
