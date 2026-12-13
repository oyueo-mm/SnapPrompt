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

export const captureNow = (area = true) => void tauri()?.core.invoke('capture_now', { area });
export const getCaptureSettings = () => tauri()?.core.invoke<CaptureSettings>('get_settings') ?? Promise.resolve(null);
/** Saves and re-registers the shortcuts; rejects with a Korean message (e.g. key owned by another app). */
export const setCaptureSettings = (next: CaptureSettings) =>
  tauri()?.core.invoke<CaptureSettings>('set_settings', { next }) ?? Promise.reject(new Error('데스크톱 앱이 아닙니다'));
