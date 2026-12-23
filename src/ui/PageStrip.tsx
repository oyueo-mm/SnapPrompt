import { tr } from '../core/lang';
import { keys } from '../core/keys';
import { useState } from 'react';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { Icon } from './icons';

interface Props {
  ed: Editor;
  state: EditorState;
  onCompare: () => void;
  toast: (t: Toast) => void;
}

/** Screenshot list: switch, reorder (drag), remove, add, compare. Numbers continue across images. */
export function PageStrip({ ed, state, onCompare, toast }: Props) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  let offset = 0;
  return (
    <nav className="pagestrip" aria-label={tr('스크린샷 목록', 'Screenshots')} data-testid="pagestrip">
      <ol>
        {state.pages.map((p, i) => {
          const first = offset + 1;
          offset += p.count;
          const img = ed.pageImage(i);
          const label = `${tr('이미지', 'Image')} ${i + 1}`;
          return (
            <li
              key={p.id}
              className={i === state.pageIndex ? 'on' : ''}
              draggable
              onDragStart={(e) => {
                setDragFrom(i);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/x-snapprompt-page', String(i));
              }}
              onDragOver={(e) => {
                if (dragFrom !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                if (dragFrom === null) return;
                e.preventDefault();
                e.stopPropagation();
                void ed.movePage(dragFrom, i);
                setDragFrom(null);
              }}
              onDragEnd={() => setDragFrom(null)}
            >
              <button
                className="thumb"
                title={keys(`${label}${p.count ? ` · ${tr('지시', 'instructions')} ${first}–${first + p.count - 1}` : ''} (Alt+←/→, ${tr('순서 변경', 'reorder')} Alt+Shift+←/→)`)}
                aria-label={label}
                aria-current={i === state.pageIndex}
                onClick={() => void ed.switchPage(i)}
              >
                {img ? <img src={img.url} alt="" draggable={false} /> : <span className="muted">{tr('비어 있음', 'Empty')}</span>}
              </button>
              {/* beside the button, not in it: voice control matches a button by its visible text */}
              <span className="idx" aria-hidden>{i + 1}</span>
              {p.count > 0 && <span className="cnt" aria-hidden>{p.count}</span>}
              <button className="ib rm" title={tr(`${label} 제거`, `Remove ${label.toLowerCase()}`)} aria-label={tr(`${label} 제거`, `Remove ${label.toLowerCase()}`)} onClick={() => void ed.removePage(i).then(() => toast({ text: tr(`${label} 제거됨`, `${label} removed`), actions: [{ label: tr('실행 취소', 'Undo'), run: () => void ed.undo() }] }))}>
                <Icon name="close" size={12} />
              </button>
            </li>
          );
        })}
      </ol>
      <button className="ib" title={keys(tr('이미지 추가 (Ctrl+V · 끌어다 놓기)', 'Add image (Ctrl+V · drag and drop)'))} aria-label={tr('이미지 추가', 'Add image')} onClick={() => document.getElementById('file-input')?.click()}>
        <Icon name="plus" />
      </button>
      <button className="ib txt" title={tr('이전 이미지와 현재 이미지 비교', 'Compare the previous image with this one')} disabled={state.pages.length < 2} onClick={onCompare} data-testid="compare">
        {tr('비교', 'Compare')}
      </button>
    </nav>
  );
}
