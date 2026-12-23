import { tr } from '../core/lang';
import { useEffect, useRef, useState } from 'react';
import { addTemplate, applyTemplate, normalizeTemplates, removeTemplate } from '../core/templates';
import { displayNumbers } from '../core/instructions';
import type { Editor, EditorState } from '../engine/editor';
import { prefs } from '../storage/db';
import { Icon } from './icons';

interface Props {
  ed: Editor;
  state: EditorState;
  /** id of the instruction the user last typed in */
  targetId: string | null;
  focus: (id: string) => void;
}

/** Saved feedback phrases: click to insert into the current instruction (or a new one). */
export function Templates({ ed, state, targetId, focus }: Props) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(() => normalizeTemplates(prefs.get('templates', null)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => prefs.set('templates', list), [list]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const target = state.instructions.find((i) => i.id === targetId && !i.done) ?? null;
  const targetNo = target && displayNumbers(state.instructions, state.numberOffset)[state.instructions.indexOf(target)];
  const insert = (phrase: string) => {
    const id = target?.id ?? ed.addInstruction();
    const cur = target?.text ?? '';
    ed.editInstruction(id, applyTemplate(cur, phrase));
    ed.commit();
    setOpen(false);
    requestAnimationFrame(() => focus(id));
  };

  return (
    <div className="tpl" ref={box}>
      <button className="add" onClick={() => setOpen((o) => !o)} aria-expanded={open} title={tr('자주 쓰는 지시 문구', 'Saved phrases')} data-testid="templates">
        <Icon name="text" size={14} /> {tr('문구', 'Phrases')}
      </button>
      {open && (
        <div className="tpl-pop" role="menu">
          <div className="muted tpl-hint">{target ? tr(`지시 ${targetNo}에 추가`, `Add to instruction ${targetNo}`) : tr('새 지시로 추가', 'Add as a new instruction')}</div>
          {list.map((t) => (
            <div className="tpl-row" key={t}>
              <button role="menuitem" onClick={() => insert(t)}>
                {t}
              </button>
              <button className="ib" title={tr('문구 삭제', 'Delete phrase')} aria-label={`${tr('문구 삭제', 'Delete phrase')}: ${t}`} onClick={() => setList((l) => removeTemplate(l, t))}>
                <Icon name="close" size={12} />
              </button>
            </div>
          ))}
          <button className="tpl-save" disabled={!target?.text.trim()} onClick={() => target && setList((l) => addTemplate(l, target.text))}>
            {tr('+ 현재 지시를 문구로 저장', '+ Save current instruction as a phrase')}
          </button>
        </div>
      )}
    </div>
  );
}
