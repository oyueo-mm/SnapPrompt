import { useEffect, useRef, useState } from 'react';
import type { Editor, EditorState } from '../engine/editor';
import { Icon } from './icons';
import { Templates } from './Templates';

interface Props {
  ed: Editor;
  state: EditorState;
  width: number;
  setWidth: (w: number) => void;
  focusReq: { sid: string; n: number } | null;
}

export function Panel({ ed, state, width, setWidth, focusReq }: Props) {
  const list = state.instructions;
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [lastFocus, setLastFocus] = useState<string | null>(null);

  // newly created numbered shape → jump straight into typing its instruction
  useEffect(() => {
    if (!focusReq) return;
    const ins = list.find((i) => i.objectId === focusReq.sid);
    const el = ins && refs.current.get(ins.id);
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [focusReq]); // eslint-disable-line react-hooks/exhaustive-deps

  // canvas selection → reveal linked item
  useEffect(() => {
    const ins = list.find((i) => i.objectId && i.objectId === state.focusSid);
    if (ins) refs.current.get(ins.id)?.scrollIntoView({ block: 'nearest' });
  }, [state.focusSid]); // eslint-disable-line react-hooks/exhaustive-deps

  const startResize = (e: React.PointerEvent) => {
    const x0 = e.clientX;
    const w0 = width;
    const move = (ev: PointerEvent) => setWidth(Math.min(720, Math.max(220, w0 + (x0 - ev.clientX))));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <aside className="panel" style={{ width }} aria-label="수정 지시사항">
      <div className="resizer" onPointerDown={startResize} role="separator" aria-orientation="vertical" title="너비 조절" />
      <ol className="ins-list">
        {list.map((ins, i) => {
          const active = !!ins.objectId && ins.objectId === state.focusSid;
          return (
            <li
              key={ins.id}
              className={`ins ${active ? 'active' : ''} ${dragOver === i ? 'over' : ''} ${ins.objectId ? '' : 'free'}`}
              data-testid="instruction"
              onDragOver={(e) => {
                if (dragFrom === null) return;
                e.preventDefault();
                setDragOver(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null) ed.moveInstruction(dragFrom, i);
                setDragFrom(null);
                setDragOver(null);
              }}
            >
              <span
                className="num"
                draggable
                title="드래그하여 순서 변경 (Alt+↑/↓)"
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/x-snapprompt', String(i));
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDragOver(null);
                }}
                onClick={() => ed.focus(ins.objectId ?? null)}
              >
                {i + 1 + state.numberOffset}
              </span>
              <textarea
                ref={(el) => {
                  if (el) refs.current.set(ins.id, el);
                  else refs.current.delete(ins.id);
                }}
                rows={1}
                value={ins.text}
                placeholder={ins.objectId ? '수정할 내용' : '추가 지시 (이미지 표시 없음)'}
                aria-label={`지시사항 ${i + 1 + state.numberOffset}`}
                onFocus={() => {
                  setLastFocus(ins.id);
                  ed.focus(ins.objectId ?? null);
                }}
                onChange={(e) => ed.editInstruction(ins.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                    e.preventDefault();
                    const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
                    if (to >= 0 && to < list.length) {
                      ed.moveInstruction(i, to);
                      requestAnimationFrame(() => refs.current.get(ins.id)?.focus());
                    }
                  } else if (e.key === 'Escape') {
                    (e.target as HTMLTextAreaElement).blur();
                  }
                }}
                onBlur={() => ed.commit()}
              />
              <button className="ib del" title="삭제 (연결된 표시도 삭제)" aria-label={`지시사항 ${i + 1 + state.numberOffset} 삭제`} onClick={() => ed.removeInstruction(ins.id)}>
                <Icon name="close" size={14} />
              </button>
            </li>
          );
        })}
      </ol>
      {list.length === 0 && <p className="hint">번호 도형(영역·원·화살표·펜)을 그리면 여기에 지시 항목이 생깁니다.</p>}
      <div className="panel-foot">
        <button
          className="add"
          onClick={() => {
            const id = ed.addInstruction();
            requestAnimationFrame(() => refs.current.get(id)?.focus());
          }}
        >
          <Icon name="plus" size={14} /> 지시 추가
        </button>
        <Templates ed={ed} state={state} targetId={lastFocus} focus={(id) => refs.current.get(id)?.focus()} />
      </div>
    </aside>
  );
}
