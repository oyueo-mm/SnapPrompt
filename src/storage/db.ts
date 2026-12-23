import { tr } from '../core/lang';

/** Minimal IndexedDB key-value store for local autosave. Nothing leaves the device. */
const DB = 'snapprompt';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  // one connection is kept: the save fired while the page is closing has no time to open a new one
  conn ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => {
        db.close();
        conn = null;
      };
      db.onclose = () => (conn = null);
      res(db);
    };
    r.onerror = () => rej(r.error);
  }).catch((err) => {
    conn = null;
    throw err;
  });
  return conn;
}
let conn: Promise<IDBDatabase> | null = null;

/**
 * Runs `body` in one transaction, so its reads and writes are all kept or all dropped, and other
 * windows cannot write in between. Resolves with the last value given to `out` once it is on disk.
 */
export async function idbRun<T>(mode: IDBTransactionMode, body: (s: IDBObjectStore, out: (v: T) => void) => void): Promise<T | undefined> {
  const begin = async () => (await open()).transaction(STORE, mode);
  const t = await begin().catch((err) => {
    if ((err as DOMException)?.name !== 'InvalidStateError') throw err;
    conn = null; // the browser closed the kept connection: open a new one
    return begin();
  });
  return new Promise((res, rej) => {
    let value: T | undefined;
    t.oncomplete = () => res(value);
    // running out of space is reported while committing: only `abort` fires then, not `error`
    t.onabort = () => rej(t.error ?? new DOMException('Transaction aborted', 'AbortError'));
    try {
      body(t.objectStore(STORE), (v) => (value = v));
    } catch (err) {
      rej(err);
      t.abort();
    }
  });
}

export const idbGet = <T>(key: string) =>
  idbRun<T>('readonly', (s, out) => {
    const r = s.get(key);
    r.onsuccess = () => out(r.result as T);
  });
export const idbSet = (key: string, value: unknown) => idbRun<void>('readwrite', (s) => void s.put(value, key));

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
