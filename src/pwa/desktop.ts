import { type Lang, tr } from '../core/lang';

/** Desktop shell (Tauri, desktop/): tray + global shortcut captures arrive here. No-op in the browser. */
interface TauriGlobal {
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
  event: { listen<T>(name: string, cb: (e: { payload: T }) => void): Promise<() => void> };
}

const tauri = () => (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;

export const isDesktop = () => !!tauri();

export interface CaptureSettings {
  /** accelerator for area capture ("" = none), e.g. "Ctrl+Shift+Digit2" */
  area: string;
  /** accelerator for full-screen capture ("" = none) */
  full: string;
  /** accelerator that just brings up the editor window ("" = none) */
  open: string;
  /** full-screen capture: monitor under the cursor, or all monitors in one image */
  monitor: 'cursor' | 'all';
}

/**
 * `crop` is true for a full-screen capture (the editor opens its crop tool), false when the
 * user already selected an area in the overlay.
 */
export function onDesktopCapture(onImage: (png: Blob, crop: boolean) => void, onError: (msg: string) => void): () => void {
  const t = tauri();
  if (!t) return () => {};
  const offs: Promise<() => void>[] = [
    t.event.listen<{ crop?: boolean } | null>('capture-ready', async (e) => {
      try {
        const buf = await t.core.invoke<ArrayBuffer>('take_capture');
        onImage(new Blob([buf], { type: 'image/png' }), e.payload?.crop !== false);
      } catch (err) {
        onError(String(err));
      }
    }),
    t.event.listen<string>('capture-error', (e) => onError(e.payload)),
  ];
  return () => offs.forEach((p) => void p.then((off) => off()));
}

/** Windows app: saves the PNG to a temp file and puts it on the clipboard as a file and as its path. Returns the path. */
export async function copyPngFile(png: Blob): Promise<string> {
  const t = tauri();
  if (!t) throw new Error(tr('데스크톱 앱이 아닙니다', 'This is not the desktop app'));
  // raw body (no JSON/base64 round trip); the shell checks the PNG signature
  const body = new Uint8Array(await png.arrayBuffer()) as unknown as Record<string, unknown>;
  return t.core.invoke<string>('copy_png_file', body);
}

/** The tray menu and the shell's own messages use the same language as the editor. */
export const setShellLang = (lang: Lang) => void tauri()?.core.invoke('set_language', { lang });
export const captureNow = (area = true) => void tauri()?.core.invoke('capture_now', { area });
export const DEFAULT_CAPTURE: CaptureSettings = { open: 'Ctrl+Shift+Digit1', area: 'Ctrl+Shift+Digit2', full: 'Ctrl+Shift+Digit3', monitor: 'cursor' };
export const getCaptureSettings = () =>
  tauri()
    ?.core.invoke<CaptureSettings>('get_settings')
    .then((s) => ({ ...s, open: s.open ?? '' })) ?? Promise.resolve(null);
/** Accelerators that are set twice (same key for two actions). */
export const duplicateKeys = (s: CaptureSettings) => {
  const keys = [s.open, s.area, s.full].filter(Boolean);
  return keys.length !== new Set(keys).size;
};
/** Saves and re-registers the shortcuts; rejects with a readable message (e.g. key owned by another app). */
export const setCaptureSettings = (next: CaptureSettings) =>
  tauri()?.core.invoke<CaptureSettings>('set_settings', { next }) ?? Promise.reject(new Error(tr('데스크톱 앱이 아닙니다', 'This is not the desktop app')));
