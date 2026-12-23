import { count, tr } from '../core/lang';
import { useEffect, useState } from 'react';
import { ago, type RecentMeta } from '../core/recent';
import type { Editor, Toast } from '../engine/editor';
import { listRecent, openRecent, removeRecent } from '../storage/recent';
import { Icon } from './icons';

/** Earlier work kept on this device (put aside by "새 작업" or by opening another one). */
export function RecentDialog({ ed, onClose, toast }: { ed: Editor; onClose: () => void; toast: (t: Toast) => void }) {
  const [list, setList] = useState<RecentMeta[] | null>(null);
  useEffect(() => {
    void listRecent().then(setList, () => setList([]));
  }, []);
  useEffect(() => {
    // on window, so Esc still closes after the focused row was deleted
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="help" role="dialog" aria-label={tr('최근 작업', 'Recent work')} onClick={onClose}>
      <div className="recent" onClick={(e) => e.stopPropagation()}>
        <div className="recent-head">
          <b>{tr('최근 작업', 'Recent work')}</b>
          <span className="muted">{tr('이 기기에만 보관 · 최대 12개', 'Kept on this device only · up to 12')}</span>
          <span className="grow" />
          <button className="ib" title={tr('닫기 (Esc)', 'Close (Esc)')} aria-label={tr('닫기', 'Close')} onClick={onClose} autoFocus>
            <Icon name="close" size={14} />
          </button>
        </div>
        {list && list.length === 0 && <p className="muted">{tr('"새 작업"을 누르거나 다른 작업을 열면 지금 작업이 여기에 보관됩니다.', 'When you choose "New work" or open other work, the current work is kept here.')}</p>}
        <ul data-testid="recent-list">
          {list?.map((m) => (
            <li key={m.id}>
              <button
                className="recent-open"
                onClick={() =>
                  openRecent(ed, m.id).then(
                    () => {
                      onClose();
                      toast({ text: tr(`"${m.title}" 작업을 열었습니다 (이전 작업은 최근 작업에 보관)`, `Opened "${m.title}" (the previous work is in Recent work)`), kind: 'ok' });
                    },
                    (err) => toast({ text: String((err as Error).message), kind: 'error' }),
                  )
                }
              >
                {m.thumb ? <img src={m.thumb} alt="" /> : <span className="noimg" />}
                <span className="recent-text">
                  <span className="recent-title">{m.title}</span>
                  <span className="muted">
                    {ago(m.at)} · {tr(`이미지 ${m.images} · 지시 ${m.items}`, `${count(m.images, 'image')} · ${count(m.items, 'instruction')}`)}
                  </span>
                </span>
              </button>
              <button
                className="ib"
                title={tr('삭제', 'Delete')}
                aria-label={`${tr('삭제', 'Delete')}: ${m.title}`}
                onClick={() => void removeRecent(m.id).then(() => setList((l) => l?.filter((x) => x.id !== m.id) ?? null))}
              >
                <Icon name="trash" size={14} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
