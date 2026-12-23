import { tr } from '../core/lang';

/** Minimal IndexedDB key-value store for local autosave. Nothing leaves the device. */
const DB = 'snapprompt';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      res(req.result);
    };
    t.onerror = () => rej(t.error);
  });
}

export const idbGet = <T>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
export const idbSet = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key));
export const idbDel = (key: string) => tx('readwrite', (s) => s.delete(key));

/** Human-readable reason for a failed autosave, with storage usage when available. */
export async function describeSaveError(err: unknown): Promise<string> {
  const name = (err as { name?: string })?.name;
  let usage = '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) usage = tr(` (사용 ${mb(est.usage ?? 0)} / 한도 ${mb(est.quota)})`, ` (${mb(est.usage ?? 0)} used of ${mb(est.quota)})`);
  } catch {
    /* ignore */
  }
  if (name === 'QuotaExceededError') return `${tr('저장 공간 부족', 'not enough storage')}${usage}`;
  return `${name ?? tr('알 수 없는 오류', 'unknown error')}${usage}`;
}
const mb = (n: number) => `${Math.round(n / 1048576)}MB`;

let persistAsked = false;
/** Ask the browser to keep autosave data under storage pressure (Chromium decides silently). */
export async function requestPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    if (!navigator.storage?.persist || (await navigator.storage.persisted())) return;
    if (!('userAgentData' in navigator)) return; // avoid a permission prompt in Firefox
    await navigator.storage.persist();
  } catch {
    /* ignore */
  }
}

export const prefs = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(`sp.${key}`);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, v: unknown) {
    try {
      localStorage.setItem(`sp.${key}`, JSON.stringify(v));
    } catch {
      /* quota / private mode */
    }
  },
};
