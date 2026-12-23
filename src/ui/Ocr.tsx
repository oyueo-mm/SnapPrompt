import { tr } from "../core/lang";
import { useEffect, useRef, useState } from "react";
import type { IRect } from "../core/crop";
import type { Editor, Toast } from "../engine/editor";
import { recognize } from "../ocr/ocr";

/** OCR of one region (or the whole image), on this device. Result is editable before use. */
export function OcrDialog({
  ed,
  rect,
  onClose,
  toast,
}: {
  ed: Editor;
  rect: IRect;
  onClose: () => void;
  toast: (t: Toast) => void;
}) {
  const [stage, setStage] = useState(tr('준비 중', 'Preparing'));
  const [ratio, setRatio] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const region = ed.renderRegion(rect);
    if (!region) {
      setErr(tr('인식할 이미지가 없습니다', 'There is no image to read'));
      return;
    }
    recognize(region, (s, r) => {
      if (!alive.current) return;
      setStage(s);
      setRatio(r);
    }).then(
      (t) => alive.current && setText(t),
      (e) =>
        alive.current &&
        setErr(`${tr('텍스트 인식 실패', 'Text recognition failed')}: ${(e as Error)?.message ?? e}`),
    );
    return () => {
      alive.current = false;
    };
  }, [ed, rect]);
  const whole =
    rect.x === 0 &&
    rect.y === 0 &&
    ed.currentImage &&
    rect.w === ed.currentImage.width &&
    rect.h === ed.currentImage.height;
  return (
    <div
      className="help"
      role="dialog"
      aria-label={tr('텍스트 인식', 'Text recognition')}
      onClick={onClose}
    >
      <div
        className="ocr"
        onClick={(e) => e.stopPropagation()}
        data-testid="ocr-dialog"
      >
        {text === null && !err && (
          <div className="muted" data-testid="ocr-progress">
            {stage}{" "}
            {ratio > 0 && ratio < 1 ? `${Math.round(ratio * 100)}%` : ""}
          </div>
        )}
        {err && <em className="err">{err}</em>}
        {text !== null && (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              data-testid="ocr-text"
              placeholder={tr('인식된 글자가 없습니다', 'No text found')}
              autoFocus
            />
            <div className="row-end">
              <span className="muted">
                {rect.w}×{rect.h} · {tr('가린 부분은 읽지 않음', 'redacted areas are not read')}
              </span>
              <span className="grow" />
              <button
                className="txtbtn"
                disabled={!text.trim()}
                onClick={() =>
                  void navigator.clipboard.writeText(text).then(
                    () =>
                      toast({ text: tr('인식한 글자를 복사했습니다', 'Recognized text copied'), kind: "ok" }),
                    () => toast({ text: tr('복사하지 못했습니다', 'Could not copy'), kind: "error" }),
                  )
                }
              >
                {tr('복사', 'Copy')}
              </button>
              <button
                className="txtbtn primary"
                disabled={!text.trim()}
                data-testid="ocr-add"
                title={
                  whole
                    ? tr('새 지시로 추가', 'Add as a new instruction')
                    : tr('이 영역에 번호 표시를 만들고 지시로 추가', 'Mark this area with a number and add the text as its instruction')
                }
                onClick={() => {
                  const quoted = `"${text.trim().replace(/\s*\n\s*/g, " / ")}" `;
                  if (whole) ed.editInstruction(ed.addInstruction(), quoted);
                  else ed.addNumberedRect(rect, quoted);
                  onClose();
                }}
              >
                {tr('지시로 추가', 'Add as instruction')}
              </button>
            </div>
          </>
        )}
        {(err || text === null) && (
          <div className="row-end">
            <span className="grow" />
            <button className="txtbtn" onClick={onClose}>
              {err ? tr('닫기', 'Close') : tr('취소', 'Cancel')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
