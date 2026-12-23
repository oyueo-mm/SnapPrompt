import { count, tr } from './lang';

/** "최근 작업": earlier documents kept on this device so "새 작업" never loses work. Pure list logic. */
export interface RecentMeta {
  id: string;
  /** ms since epoch when it was put aside */
  at: number;
  title: string;
  images: number;
  items: number;
  /** small JPEG data URL of the first image, '' if none */
  thumb: string;
}

export const MAX_RECENT = 12;

/** Newest first; returns the ids that fell off the end so their documents can be deleted. */
export function pushRecent(list: RecentMeta[], meta: RecentMeta, max = MAX_RECENT): { list: RecentMeta[]; evicted: string[] } {
  const next = [meta, ...list.filter((m) => m.id !== meta.id)];
  return { list: next.slice(0, max), evicted: next.slice(max).map((m) => m.id) };
}

/** First non-empty instruction as the title. */
export function titleOf(texts: string[], images: number): string {
  const t = texts.map((s) => s.trim().replace(/\s+/g, ' ')).find(Boolean);
  if (t) return t.length > 60 ? `${t.slice(0, 59)}…` : t;
  return images ? tr(`이미지 ${images}장`, count(images, 'image')) : tr('빈 작업', 'Empty work');
}

export function normalizeRecent(raw: unknown): RecentMeta[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (m): m is RecentMeta =>
      !!m && typeof m.id === 'string' && typeof m.at === 'number' && typeof m.title === 'string' && typeof m.thumb === 'string',
  );
}

/** "방금", "5분 전", "3시간 전", "12월 20일" */
export function ago(at: number, now = Date.now()): string {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return tr('방금', 'just now');
  if (m < 60) return tr(`${m}분 전`, `${m} min ago`);
  const h = Math.floor(m / 60);
  if (h < 24) return tr(`${h}시간 전`, `${h} hr ago`);
  const d = new Date(at);
  return tr(`${d.getMonth() + 1}월 ${d.getDate()}일`, d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
}
