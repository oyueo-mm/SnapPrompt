import { count, tr } from '../core/lang';
import { useEffect, useRef, useState } from 'react';
import { findInLine, type Finding, KIND_LABEL, maskText, padBox } from '../core/sensitive';
import type { Editor, Toast } from '../engine/editor';
import { recognizeLines } from '../ocr/ocr';

/**
 * Reads the current screenshot on this device and offers 가리기 for emails, phone numbers, ID/card
 * numbers and keys. Nothing is covered until the user confirms; OCR can miss things, so it says so.
 */
export function SensitiveDialog({ ed, onClose, toast }: { ed: Editor; onClose: () => void; toast: (t: Toast) => void }) {
  const [stage, setStage] = useState(tr('준비 중', 'Preparing'));
  const [found, setFound] = useState<Finding[] | null>(null);
  const [on, setOn] = useState<boolean[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const img = ed.renderFull(); // already-covered areas are not read again
    if (!img) {
      setErr(tr('이미지가 없습니다', 'There is no image'));
      return;
    }
    recognizeLines(img, (s, r) => alive.current && setStage(r > 0 && r < 1 ? `${s} ${Math.round(r * 100)}%` : s)).then(
      (lines) => {
        if (!alive.current) return;
        const f = lines.flatMap(findInLine);
        setFound(f);
        setOn(f.map(() => true));
      },
      (e) => alive.current && setErr(`${tr('텍스트 인식 실패', 'Text recognition failed')}: ${(e as Error)?.message ?? e}`),
    );
    return () => {
      alive.current = false;
    };
  }, [ed]);
  const n = on.filter(Boolean).length;
  const apply = () => {
    const img = ed.currentImage;
    if (!img || !found) return;
    ed.addRedactions(found.filter((_, i) => on[i]).map((f) => padBox(f.box, img.width, img.height)));
    toast({ text: tr(`${n}곳을 가렸습니다`, `${count(n, 'area')} redacted`), kind: 'ok', actions: [{ label: tr('실행 취소', 'Undo'), run: () => void ed.undo() }] });
    onClose();
  };
  return (
    <div className="help" role="dialog" aria-label={tr('민감 정보 찾기', 'Find sensitive info')} onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="ocr" onClick={(e) => e.stopPropagation()} data-testid="sensitive-dialog">
        <b>{tr('민감 정보 찾기', 'Find sensitive info')}</b>
        {found === null && !err && <div className="muted">{stage}</div>}
        {err && <em className="err">{err}</em>}
        {found && found.length === 0 && <p className="muted">{tr('이메일·전화번호·주민/카드 번호·API 키를 찾지 못했습니다. 글자 인식이 놓칠 수 있으니 직접 확인하세요.', 'No emails, phone numbers, ID or card numbers, or API keys found. Text recognition can miss things, so please check yourself. It looks for Korean phone and ID number formats.')}</p>}
        {found && found.length > 0 && (
          <>
            <ul className="sens-list" data-testid="sensitive-list">
              {found.map((f, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" checked={on[i]} onChange={(e) => setOn(on.map((v, j) => (j === i ? e.target.checked : v)))} />
                    <span className="sens-kind">{KIND_LABEL[f.kind]}</span>
                    <code>{maskText(f.text)}</code>
                  </label>
                </li>
              ))}
            </ul>
            <p className="muted">{tr('이 기기에서만 읽습니다. 글자 인식이 놓친 곳이 있을 수 있습니다.', 'Read on this device only. Text recognition may have missed something.')}</p>
          </>
        )}
        <div className="row-end">
          <span className="grow" />
          <button className="txtbtn" onClick={onClose}>
            {found?.length ? tr('취소', 'Cancel') : tr('닫기', 'Close')}
          </button>
          {!!found?.length && (
            <button className="txtbtn primary" disabled={!n} onClick={apply} data-testid="sensitive-apply" autoFocus>
              {tr(`선택한 ${n}곳 가리기`, `Redact ${n} selected`)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
