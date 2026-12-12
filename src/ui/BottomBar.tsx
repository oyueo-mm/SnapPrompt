import type { CopyMode } from '../core/types';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { COPY_MODES, copy, savePng } from './actions';
import { Icon } from './icons';

interface Props {
  ed: Editor;
  state: EditorState;
  mode: CopyMode;
  setMode: (m: CopyMode) => void;
  toast: (t: Toast) => void;
}

export function BottomBar({ ed, state, mode, setMode, toast }: Props) {
  const empty = !state.image && state.instructions.length === 0;
  return (
    <footer className="bottombar">
      <span className="zoom">
        <button className="ib" title="축소 (-)" onClick={() => ed.zoomTo(state.zoom / 1.25)} disabled={!state.image}>
          <Icon name="minus" size={16} />
        </button>
        <button className="zl" title="100% (Shift+0)" onClick={() => ed.zoomTo(1)} disabled={!state.image}>
          {Math.round(state.zoom * 100)}%
        </button>
        <button className="ib" title="확대 (+)" onClick={() => ed.zoomTo(state.zoom * 1.25)} disabled={!state.image}>
          <Icon name="plus" size={16} />
        </button>
        <button className="ib" title="화면 맞춤 (Shift+1)" onClick={() => ed.fit()} disabled={!state.image}>
          <Icon name="fit" size={16} />
        </button>
      </span>
      <span className="grow" />
      <button className="ib" title="이미지만 복사" disabled={!state.image} onClick={() => void copy(ed, 'image', toast)}>
        <Icon name="image" size={16} />
      </button>
      <button className="ib" title="지시문만 복사" disabled={!state.instructions.length} onClick={() => void copy(ed, 'text', toast)}>
        <Icon name="textOnly" size={16} />
      </button>
      <button className="ib" title="PNG 저장 (원본 해상도)" disabled={!state.image} onClick={() => void savePng(ed, toast)}>
        <Icon name="download" size={16} />
      </button>
      <select value={mode} onChange={(e) => setMode(e.target.value as CopyMode)} title="전체 복사 방식" aria-label="전체 복사 방식">
        {COPY_MODES.map((m) => (
          <option key={m.id} value={m.id} title={m.hint}>
            {m.label}
          </option>
        ))}
      </select>
      <button className="primary" disabled={empty} title="전체 복사 (Ctrl+Enter)" onClick={() => void copy(ed, mode, toast)} data-testid="copy-all">
        <Icon name="copy" size={16} /> 전체 복사
      </button>
    </footer>
  );
}
