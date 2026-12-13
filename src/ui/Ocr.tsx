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
  const [stage, setStage] = useState("준비 중");
  const [ratio, setRatio] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const region = ed.renderRegion(rect);
    if (!region) {
      setErr("인식할 이미지가 없습니다");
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
        setErr(`텍스트 인식 실패: ${(e as Error)?.message ?? e}`),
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
      aria-label="텍스트 인식"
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
              placeholder="인식된 글자가 없습니다"
              autoFocus
            />
            <div className="row-end">
              <span className="muted">
                {rect.w}×{rect.h} · 가린 부분은 읽지 않음
              </span>
              <span className="grow" />
              <button
                className="txtbtn"
                disabled={!text.trim()}
                onClick={() =>
                  void navigator.clipboard.writeText(text).then(
                    () =>
                      toast({ text: "인식한 글자를 복사했습니다", kind: "ok" }),
                    () => toast({ text: "복사하지 못했습니다", kind: "error" }),
                  )
                }
              >
                복사
              </button>
              <button
                className="txtbtn primary"
                disabled={!text.trim()}
                data-testid="ocr-add"
                title={
                  whole
                    ? "새 지시로 추가"
                    : "이 영역에 번호 표시를 만들고 지시로 추가"
                }
                onClick={() => {
                  const quoted = `"${text.trim().replace(/\s*\n\s*/g, " / ")}" `;
                  if (whole) ed.editInstruction(ed.addInstruction(), quoted);
                  else ed.addNumberedRect(rect, quoted);
                  onClose();
                }}
              >
                지시로 추가
              </button>
            </div>
          </>
        )}
        {(err || text === null) && (
          <div className="row-end">
            <span className="grow" />
            <button className="txtbtn" onClick={onClose}>
              {err ? "닫기" : "취소"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
