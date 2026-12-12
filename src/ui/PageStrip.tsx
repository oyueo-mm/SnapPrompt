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
    <nav className="pagestrip" aria-label="스크린샷 목록" data-testid="pagestrip">
      <ol>
        {state.pages.map((p, i) => {
          const first = offset + 1;
          offset += p.count;
          const img = ed.pageImage(i);
          const label = `이미지 ${i + 1}`;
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
                title={`${label}${p.count ? ` · 지시 ${first}–${first + p.count - 1}` : ''} (Alt+←/→)`}
                aria-label={label}
                aria-current={i === state.pageIndex}
                onClick={() => void ed.switchPage(i)}
              >
                {img ? <img src={img.url} alt="" draggable={false} /> : <span className="muted">비어 있음</span>}
                <span className="idx">{i + 1}</span>
                {p.count > 0 && <span className="cnt">{p.count}</span>}
              </button>
              <button className="ib rm" title={`${label} 제거`} aria-label={`${label} 제거`} onClick={() => void ed.removePage(i).then(() => toast({ text: `${label} 제거됨`, actions: [{ label: '실행 취소', run: () => void ed.undo() }] }))}>
                <Icon name="close" size={12} />
              </button>
            </li>
          );
        })}
      </ol>
      <button className="ib" title="이미지 추가 (Ctrl+V · 끌어다 놓기)" aria-label="이미지 추가" onClick={() => document.getElementById('file-input')?.click()}>
        <Icon name="plus" />
      </button>
      <button className="ib txt" title="이전 이미지와 현재 이미지 비교" disabled={state.pages.length < 2} onClick={onCompare} data-testid="compare">
        비교
      </button>
    </nav>
  );
}
