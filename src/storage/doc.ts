import { uid } from '../core/instructions';
import { MAX_RECENT, normalizeRecent, pushRecent, type RecentMeta, titleOf } from '../core/recent';
import type { LegacyDoc, SavedDoc } from '../engine/editor';
import { idbRun } from './db';

/**
 * The autosaved document. All windows of the app share one slot, so every save carries a stamp:
 * finding a stamp this window has neither read nor written means another window saved its own work
 * there, and that work moves to the recent list instead of being overwritten.
 */
const DOC = 'doc';
const META = 'doc.meta';
/** last-moment saves of closing windows, one per window */
const EXIT = 'doc.exit.';
export const LIST = 'recent';
export const recentKey = (id: string) => `recent.${id}`;

interface DocMeta {
  stamp: string;
  /** window that wrote it (one id per page load) */
  session: string;
}

const SESSION = uid();
let seen: string | undefined;

export const loadDoc = async () => {
  const moved: Moved[] = [];
  const r = await idbRun<{ doc?: SavedDoc | LegacyDoc; meta?: DocMeta }>('readwrite', (s, out) => {
    const exits = s.getAll(IDBKeyRange.bound(EXIT, `${EXIT}\uffff`));
    exits.onsuccess = () => {
      const pending = (exits.result as (Save & { at: number })[]).sort((a, b) => a.at - b.at);
      const next = () => {
        const save = pending.shift();
        if (save) return store(s, save, (m) => moved.push(m), next);
        const doc = s.get(DOC);
        const meta = s.get(META);
        meta.onsuccess = () => out({ doc: doc.result, meta: meta.result });
      };
      next();
    };
  });
  for (const m of moved) void addThumb(m.id, m.doc).catch(() => {});
  seen = r?.meta?.stamp;
  return r?.doc;
};

const summary = (doc: SavedDoc) => ({
  texts: doc.pages.flatMap((p) => p.instructions.map((i) => i.text)),
  images: doc.pages.filter((p) => p.imageId).length,
});

/** Changes the recent list inside a running transaction. One call per transaction: the list is read, then rewritten. */
export function updateRecent(s: IDBObjectStore, { drop, add }: { drop?: string; add?: { doc: SavedDoc; meta: RecentMeta } }) {
  if (drop) s.delete(recentKey(drop));
  if (add) s.put(add.doc, recentKey(add.meta.id));
  const r = s.get(LIST);
  r.onsuccess = () => {
    let list = normalizeRecent(r.result).filter((m) => m.id !== drop);
    if (add) {
      const next = pushRecent(list, add.meta, MAX_RECENT);
      list = next.list;
      for (const id of next.evicted) s.delete(recentKey(id));
    }
    s.put(list, LIST);
  };
}

interface Save {
  doc: SavedDoc;
  /** stamp of the version the window had last read or written */
  seen: string | undefined;
  session: string;
  stamp: string;
}
type Moved = { id: string; doc: SavedDoc };

/** Stores a window's save inside a running transaction; `onMoved` gets another window's work that made room. */
function store(s: IDBObjectStore, { doc, seen, session, stamp }: Save, onMoved: (m: Moved) => void, then = () => {}) {
  const m = s.get(META);
  m.onsuccess = () => {
    const meta = m.result as DocMeta | undefined;
    const write = () => {
      s.put(doc, DOC);
      s.put({ stamp, session } satisfies DocMeta, META);
      s.delete(EXIT + session).onsuccess = then;
    };
    if (!meta || meta.stamp === seen || meta.session === session) return write();
    const d = s.get(DOC);
    d.onsuccess = () => {
      const other = d.result as SavedDoc | undefined;
      const { texts, images } = other?.version === 2 ? summary(other) : { texts: [], images: 0 };
      const keep = images || texts.length;
      // one entry per window, so two windows taking turns do not fill the list
      const id = `win.${meta.session}`;
      const add = keep ? { doc: other!, meta: { id, at: Date.now(), title: titleOf(texts, images), images, items: texts.length, thumb: '' } } : undefined;
      // this window's own copy, put aside when the other one saved, goes: it is the current work again
      updateRecent(s, { drop: `win.${session}`, add });
      if (keep) onMoved({ id, doc: other! });
      write();
    };
  };
}

/** Writes the autosave. True when another window's work was found there and moved to the recent list. */
export async function saveDoc(doc: SavedDoc): Promise<boolean> {
  const stamp = uid();
  const moved = await idbRun<Moved>('readwrite', (s, out) => store(s, { doc, seen, session: SESSION, stamp }, out));
  seen = stamp;
  if (moved) void addThumb(moved.id, moved.doc).catch(() => {});
  return !!moved;
}

/**
 * For the moment the page goes away: `saveDoc` reads before it writes and may not get to finish, so
 * this leaves a single blind write. The next `saveDoc` replaces it, or the next `loadDoc` applies it.
 */
export const saveOnExit = (doc: SavedDoc) =>
  idbRun<void>('readwrite', (s) => {
    s.put({ doc, seen, session: SESSION, stamp: uid(), at: Date.now() } satisfies Save & { at: number }, EXIT + SESSION);
    s.transaction.commit();
  });

export function thumbnail(src: CanvasImageSource, width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = Math.max(1, Math.round((height / width) * c.width));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

/** The other window's marks are not drawn here; its plain screenshot is enough to recognise the work. */
async function addThumb(id: string, doc: SavedDoc) {
  const first = doc.pages.find((p) => p.imageId)?.imageId;
  const blob = doc.images.find((im) => im.id === first)?.blob;
  if (!blob) return;
  const bmp = await createImageBitmap(blob);
  const thumb = thumbnail(bmp, bmp.width, bmp.height);
  bmp.close();
  await idbRun<void>('readwrite', (s) => {
    const r = s.get(LIST);
    r.onsuccess = () => s.put(normalizeRecent(r.result).map((m) => (m.id === id ? { ...m, thumb } : m)), LIST);
  });
}
