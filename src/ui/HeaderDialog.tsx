import { useState } from 'react';
import { defaultHeader, MAX_HEADER } from '../core/instructions';
import type { Toast } from '../engine/editor';
import { prefs } from '../storage/db';

export const getHeader = (): string => {
  const v = prefs.get<unknown>('promptHeader', '');
  return typeof v === 'string' ? v.slice(0, MAX_HEADER) : '';
};

export interface PromptExtras {
  /** add each mark's position (% of its screenshot) */
  positions: boolean;
  /** closing notes: marks are ours, redactions, leave unmarked parts alone */
  guide: boolean;
}

export const getPromptExtras = (): PromptExtras => {
  const v = prefs.get<Partial<PromptExtras> | null>('promptExtras', null);
  return { positions: v?.positions !== false, guide: v?.guide !== false };
};

/** First line(s) of every copied prompt. Empty = built-in sentence. Stored on this device only. */
export function HeaderDialog({ onClose, toast }: { onClose: () => void; toast: (t: Toast) => void }) {
  const [v, setV] = useState(getHeader);
  const [extras, setExtras] = useState(getPromptExtras);
  const save = (next: string) => {
    prefs.set('promptHeader', next.trim());
    prefs.set('promptExtras', extras);
    toast({ text: next.trim() ? '머리말을 저장했습니다' : '기본 머리말을 사용합니다', kind: 'ok' });
    onClose();
  };
  return (
    <div className="help" role="dialog" aria-label="지시문 머리말" onClick={onClose}>
      <div className="hdr-dlg" onClick={(e) => e.stopPropagation()}>
        <label htmlFor="hdr-text">지시문 머리말</label>
        <textarea
          id="hdr-text"
          rows={3}
          maxLength={MAX_HEADER}
          value={v}
          placeholder={defaultHeader(1)}
          autoFocus
          data-testid="header-text"
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(v);
          }}
        />
        <p className="muted">비우면 기본 문장. {'{n}'}은 이미지 수로 바뀝니다. 이 기기에만 저장됩니다.</p>
        <label className="chk-row">
          <input type="checkbox" checked={extras.positions} data-testid="extra-positions" onChange={(e) => setExtras({ ...extras, positions: e.target.checked })} />
          지시마다 표시 위치 넣기 (예: 위치: 가로 12~30%, 세로 40~55%)
        </label>
        <label className="chk-row">
          <input type="checkbox" checked={extras.guide} data-testid="extra-guide" onChange={(e) => setExtras({ ...extras, guide: e.target.checked })} />
          끝에 안내 붙이기 (표시는 덧붙인 것, 가린 영역 수, 표시 안 한 곳은 그대로)
        </label>
        <div className="hdr-btns">
          <button className="txtbtn" onClick={() => save('')} disabled={!v && !getHeader()}>
            기본값
          </button>
          <button className="txtbtn" onClick={onClose}>
            취소
          </button>
          <button className="txtbtn primary-t" onClick={() => save(v)} data-testid="header-save">
            저장 (Ctrl+Enter)
          </button>
        </div>
      </div>
    </div>
  );
}
