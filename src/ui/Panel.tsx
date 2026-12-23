import { tr } from '../core/lang';
import { keys } from '../core/keys';
import { useEffect, useRef, useState } from 'react';
import { displayNumbers, INTENTS } from '../core/instructions';
import type { Instruction, Intent } from '../core/types';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { Icon } from './icons';
import { Templates } from './Templates';

interface Props {
  ed: Editor;
  state: EditorState;
  width: number;
  setWidth: (w: number) => void;
  focusReq: { sid: string; n: number } | null;
  toast: (t: Toast) => void;
}

export function Panel({ ed, state, width, setWidth, focusReq, toast }: Props) {
  const list = state.instructions;
  const nums = displayNumbers(list, state.numberOffset);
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

  const remove = (ins: Instruction, n: number | null) => {
    ed.removeInstruction(ins.id);
    if (!ins.text.trim()) return; // nothing written is lost
    toast({
      text: n === null ? tr('완료한 지시를 삭제했습니다', 'Completed instruction deleted') : tr(`지시 ${n}번을 삭제했습니다`, `Instruction ${n} deleted`),
      actions: [{ label: tr('실행 취소', 'Undo'), run: () => void ed.undo() }],
    });
  };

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
    <aside className="panel" style={{ width }} aria-label={tr('수정 지시사항', 'Instructions')}>
      <div
        className="resizer"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={width}
        aria-valuemin={220}
        aria-valuemax={720}
        tabIndex={0}
        title={tr('너비 조절', 'Resize')}
        aria-label={tr('패널 너비 조절', 'Resize panel')}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          e.nativeEvent.stopPropagation(); // not a nudge of the selected mark
          setWidth(Math.min(720, Math.max(220, width + (e.key === 'ArrowLeft' ? 20 : -20))));
        }}
      />
      <ol className="ins-list">
        {list.map((ins, i) => {
          const active = !!ins.objectId && ins.objectId === state.focusSid;
          const n = nums[i];
          const label = n === null ? `${tr('완료한 지시', 'Done')} (${ins.text.trim().slice(0, 20) || tr('빈 항목', 'empty')})` : `${tr('지시사항', 'Instruction')} ${n}`;
          return (
            <li
              key={ins.id}
              className={`ins ${active ? 'active' : ''} ${dragOver === i ? 'over' : ''} ${ins.objectId ? '' : 'free'} ${ins.done ? 'done' : ''}`}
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
                title={keys(tr('드래그하여 순서 변경 (Alt+↑/↓)', 'Drag to reorder (Alt+↑/↓)'))}
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/x-snapprompt', String(i));
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDragOver(null);
                }}
                onClick={() => !ins.done && ed.focus(ins.objectId ?? null)}
              >
                {n ?? <Icon name="check" size={12} />}
              </span>
              <select
                className={`intent ${ins.intent ?? 'none'}`}
                value={ins.intent ?? ''}
                title={ins.intent ? INTENTS.find((x) => x.id === ins.intent)?.hint : tr('종류 (지시문 앞에 [변경]·[버그]·[유지]·[질문]으로 붙음)', 'Type (added before the instruction as [Change], [Bug], [Keep] or [Question])')}
                aria-label={`${label} ${tr('종류', 'type')}`}
                onChange={(e) => ed.setIntent(ins.id, (e.target.value || undefined) as Intent | undefined)}
              >
                <option value="">{tr('종류', 'Type')}</option>
                {INTENTS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <textarea
                ref={(el) => {
                  if (el) refs.current.set(ins.id, el);
                  else refs.current.delete(ins.id);
                }}
                rows={1}
                value={ins.text}
                placeholder={ins.objectId ? tr('수정할 내용', 'What to change') : tr('추가 지시 (이미지 표시 없음)', 'Extra instruction (no mark on the image)')}
                aria-label={label}
                onFocus={() => {
                  setLastFocus(ins.id);
                  if (!ins.done) ed.focus(ins.objectId ?? null);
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
              <button
                className="ib del chk"
                title={ins.done ? tr('완료 취소 (다시 복사에 포함)', 'Mark as not done (include in copies again)') : tr('완료 표시 (번호·복사·이미지에서 빠짐)', 'Mark as done (left out of numbers, copies and images)')}
                aria-label={ins.done ? tr(`${label} 완료 취소`, `${label}: mark as not done`) : tr(`${label} 완료`, `${label}: mark as done`)}
                aria-pressed={!!ins.done}
                onClick={() => ed.setDone(ins.id, !ins.done)}
              >
                <Icon name="check" size={14} />
              </button>
              <button className="ib del" title={tr('삭제 (연결된 표시도 삭제)', 'Delete (also deletes its mark)')} aria-label={tr(`${label} 삭제`, `Delete ${label.toLowerCase()}`)} onClick={() => remove(ins, n)}>
                <Icon name="close" size={14} />
              </button>
            </li>
          );
        })}
      </ol>
      {list.length === 0 && <p className="hint">{tr('번호 도형(영역·원·화살표·펜)을 그리면 여기에 지시 항목이 생깁니다.', 'Draw a numbered shape (box, circle, arrow, pen) and its instruction appears here.')}</p>}
      <div className="panel-foot">
        <button
          className="add"
          onClick={() => {
            const id = ed.addInstruction();
            requestAnimationFrame(() => refs.current.get(id)?.focus());
          }}
        >
          <Icon name="plus" size={14} /> {tr('지시 추가', 'Add instruction')}
        </button>
        <Templates ed={ed} state={state} targetId={lastFocus} focus={(id) => refs.current.get(id)?.focus()} />
      </div>
    </aside>
  );
}
