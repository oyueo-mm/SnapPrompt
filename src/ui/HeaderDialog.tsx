import { useState } from 'react';
import { defaultHeader, MAX_HEADER } from '../core/instructions';
import type { Toast } from '../engine/editor';
import { prefs } from '../storage/db';

export const getHeader = (): string => {
  const v = prefs.get<unknown>('promptHeader', '');
  return typeof v === 'string' ? v.slice(0, MAX_HEADER) : '';
};

/** First line(s) of every copied prompt. Empty = built-in sentence. Stored on this device only. */
export function HeaderDialog({ onClose, toast }: { onClose: () => void; toast: (t: Toast) => void }) {
  const [v, setV] = useState(getHeader);
  const save = (next: string) => {
    prefs.set('promptHeader', next.trim());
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
