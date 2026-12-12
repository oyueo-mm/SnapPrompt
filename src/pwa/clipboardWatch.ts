const KEY = 'sp.lastClipHash';

export async function hashBlob(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Import only when the clipboard image differs from the last seen one and this is not the baseline check. */
export function shouldImport(hash: string, lastHash: string | null, isBaseline: boolean): boolean {
  return !isBaseline && hash !== lastHash;
}

function getLast(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function setLast(h: string): void {
  try {
    sessionStorage.setItem(KEY, h);
  } catch {
    /* ignore */
  }
}

/**
 * Opt-in: when the window regains focus, import a new clipboard image.
 * The first check after enabling only records a baseline, so pre-existing clipboard content is never imported.
 * Returns an unsubscribe function.
 */
export function watchClipboardOnFocus(onImage: (blob: Blob) => void, onError?: (err: unknown) => void): () => void {
  let baseline = true;
  let busy = false;
  let active = true;

  const check = async () => {
    if (!active || busy || document.visibilityState === 'hidden') return;
    busy = true;
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const hash = await hashBlob(blob);
        const ok = shouldImport(hash, getLast(), baseline);
        setLast(hash);
        if (ok && active) onImage(blob);
        break;
      }
      baseline = false;
    } catch (err) {
      onError?.(err);
    } finally {
      busy = false;
    }
  };

  const onVis = () => {
    if (document.visibilityState === 'visible') void check();
  };
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', onVis);
  void check();
  return () => {
    active = false;
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', onVis);
  };
}
