/** Desktop shell (Tauri, desktop/): tray + global shortcut captures arrive here. No-op in the browser. */
interface TauriGlobal {
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
  event: { listen<T>(name: string, cb: (e: { payload: T }) => void): Promise<() => void> };
}

const tauri = () => (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;

export const isDesktop = () => !!tauri();

export function onDesktopCapture(onImage: (png: Blob) => void, onError: (msg: string) => void): () => void {
  const t = tauri();
  if (!t) return () => {};
  const offs: Promise<() => void>[] = [
    t.event.listen('capture-ready', async () => {
      try {
        const buf = await t.core.invoke<ArrayBuffer>('take_capture');
        onImage(new Blob([buf], { type: 'image/png' }));
      } catch (e) {
        onError(String(e));
      }
    }),
    t.event.listen<string>('capture-error', (e) => onError(e.payload)),
  ];
  return () => offs.forEach((p) => void p.then((off) => off()));
}

export const captureNow = () => void tauri()?.core.invoke('capture_now');
export const shortcutLabel = () => tauri()?.core.invoke<string>('shortcut_label') ?? Promise.resolve(null);
