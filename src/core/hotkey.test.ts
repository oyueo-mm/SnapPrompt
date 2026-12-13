import { describe, expect, it } from 'vitest';
import { accelLabel, accelProblem, fromKeyEvent, validAccel } from './hotkey';

const ev = (code: string, m: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({
  code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m,
});

describe('hotkey', () => {
  it('builds accelerators in the plugin order from key events', () => {
    expect(fromKeyEvent(ev('Digit2', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+Digit2');
    expect(fromKeyEvent(ev('KeyS', { metaKey: true, shiftKey: true }))).toBe('Shift+Super+KeyS');
    expect(fromKeyEvent(ev('ShiftLeft', { shiftKey: true }))).toBeNull();
    expect(fromKeyEvent(ev('ContextMenu', { ctrlKey: true }))).toBeNull();
  });
  it('matches the desktop validation rules', () => {
    for (const ok of ['Ctrl+Shift+Digit2', 'Alt+KeyS', 'Shift+Super+KeyS', 'PrintScreen', 'F13', 'Ctrl+F1', 'Shift+PrintScreen']) expect(validAccel(ok), ok).toBe(true);
    for (const bad of ['', 'Ctrl', 'Shift+KeyA', 'KeyA', 'F5', 'Shift+Ctrl+KeyA', 'Ctrl+Ctrl+KeyA', 'Ctrl+Alt+Delete', 'Hyper+KeyA']) expect(validAccel(bad), bad).toBe(false);
    expect(accelProblem('Shift+KeyA')).toContain('Ctrl, Alt 또는 Win');
    expect(accelProblem('Ctrl+Shift+Digit2')).toBeNull();
  });
  it('labels for people', () => {
    expect(accelLabel('Ctrl+Super+Digit2')).toBe('Ctrl+Win+2');
    expect(accelLabel('Alt+KeyS')).toBe('Alt+S');
    expect(accelLabel('')).toBe('없음');
  });
});
