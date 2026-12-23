import { tr } from '../core/lang';
import { MAX_RECENT, normalizeRecent, pushRecent, type RecentMeta, titleOf } from '../core/recent';
import { uid } from '../core/instructions';
import type { Editor, SavedDoc } from '../engine/editor';
import { idbDel, idbGet, idbSet } from './db';

const LIST = 'recent';
const key = (id: string) => `recent.${id}`;

export const listRecent = async (): Promise<RecentMeta[]> => normalizeRecent(await idbGet(LIST));

async function thumbOf(ed: Editor): Promise<string> {
  const pages = ed.allPages();
  const i = pages.findIndex((p) => p.image);
  if (i < 0) return '';
  const full = await ed.renderPage(i);
  if (!full) return '';
  const w = 160;
  const h = Math.max(1, Math.round((full.height / full.width) * w));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(full, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.7);
}

/** Puts the current document aside (nothing happens for an empty one). Returns its id, or null when empty. */
export async function archiveCurrent(ed: Editor): Promise<string | null> {
  const pages = ed.allPages();
  const texts = pages.flatMap((p) => p.page.instructions.map((i) => i.text));
  const images = pages.filter((p) => p.image).length;
  if (!images && !texts.length) return null;
  const doc = ed.serialize();
  const meta: RecentMeta = { id: uid(), at: Date.now(), title: titleOf(texts, images), images, items: texts.length, thumb: await thumbOf(ed) };
  await idbSet(key(meta.id), doc);
  const { list, evicted } = pushRecent(await listRecent(), meta, MAX_RECENT);
  await idbSet(LIST, list);
  await Promise.all(evicted.map((id) => idbDel(key(id)).catch(() => {})));
  return meta.id;
}

/** Opens a kept document; the current one is put aside first so switching never loses work. */
export async function openRecent(ed: Editor, id: string) {
  const doc = await idbGet<SavedDoc>(key(id));
  if (!doc) {
    await removeRecent(id);
    throw new Error(tr('이 작업을 찾을 수 없습니다', 'This work could not be found'));
  }
  await archiveCurrent(ed);
  await ed.hydrate(doc);
  ed.commit();
  await removeRecent(id);
}

export async function removeRecent(id: string) {
  await idbSet(LIST, (await listRecent()).filter((m) => m.id !== id));
  await idbDel(key(id)).catch(() => {});
}
