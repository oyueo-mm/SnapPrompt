import { tr } from '../core/lang';
import { normalizeRecent, type RecentMeta, titleOf } from '../core/recent';
import { uid } from '../core/instructions';
import type { Editor, SavedDoc } from '../engine/editor';
import { idbGet, idbRun } from './db';
import { LIST, recentKey, saveDoc, thumbnail, updateRecent } from './doc';

export const listRecent = async (): Promise<RecentMeta[]> => normalizeRecent(await idbGet(LIST));

async function thumbOf(ed: Editor): Promise<string> {
  const i = ed.allPages().findIndex((p) => p.image);
  const full = i < 0 ? null : await ed.renderPage(i);
  return full ? thumbnail(full, full.width, full.height) : '';
}

/** Puts the current document aside (nothing happens for an empty one). Returns its id, or null when empty. */
export async function archiveCurrent(ed: Editor): Promise<string | null> {
  const pages = ed.allPages();
  const texts = pages.flatMap((p) => p.page.instructions.map((i) => i.text));
  const images = pages.filter((p) => p.image).length;
  if (!images && !texts.length) return null;
  const doc = ed.serialize();
  const meta: RecentMeta = { id: uid(), at: Date.now(), title: titleOf(texts, images), images, items: texts.length, thumb: await thumbOf(ed) };
  await idbRun<void>('readwrite', (s) => updateRecent(s, { add: { doc, meta } }));
  return meta.id;
}

/** Opens a kept document; the current one is put aside first so switching never loses work. */
export async function openRecent(ed: Editor, id: string) {
  const doc = await idbGet<SavedDoc>(recentKey(id));
  if (!doc) {
    await removeRecent(id);
    throw new Error(tr('이 작업을 찾을 수 없습니다', 'This work could not be found'));
  }
  await archiveCurrent(ed);
  const lost = await ed.hydrate(doc);
  ed.commit();
  if (lost) return; // some screenshots could not be read: keep the entry as it is
  try {
    await saveDoc(ed.serialize()); // the list entry goes only once the work is saved as the current one
  } catch {
    return; // autosave reports the problem; the entry stays
  }
  await removeRecent(id);
}

export const removeRecent = (id: string) => idbRun<void>('readwrite', (s) => updateRecent(s, { drop: id }));
