import { tr } from '../core/lang';
import { keys } from '../core/keys';
import { useState } from 'react';
import { type AlignOp, canAlign, formatGap } from '../core/align';
import type { IRect } from '../core/crop';
import { DPR_PRESETS } from '../core/instructions';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { Icon } from './icons';
import { NumField } from './NumField';
import { OcrDialog } from './Ocr';

const ALIGN: { op: AlignOp; label: string }[] = [
  { op: 'left', label: tr('왼쪽 맞춤', 'Align left') },
  { op: 'hcenter', label: tr('가로 가운데', 'Align horizontal centers') },
  { op: 'right', label: tr('오른쪽 맞춤', 'Align right') },
  { op: 'top', label: tr('위쪽 맞춤', 'Align top') },
  { op: 'vcenter', label: tr('세로 가운데', 'Align vertical centers') },
  { op: 'bottom', label: tr('아래쪽 맞춤', 'Align bottom') },
  { op: 'distH', label: tr('가로 간격 균등 (3개+)', 'Equal horizontal gaps (3+)') },
  { op: 'distV', label: tr('세로 간격 균등 (3개+)', 'Equal vertical gaps (3+)') },
  { op: 'sameW', label: tr('너비 맞춤 (첫 선택 기준)', 'Same width (as first selected)') },
  { op: 'sameH', label: tr('높이 맞춤 (첫 선택 기준)', 'Same height (as first selected)') },
];

/**
 * Properties of the selection, or the crop actions. Lies over the top of the canvas so that selecting
 * something never moves the toolbar, the canvas or the instruction list under the pointer.
 */
export function PropsBar({ ed, state, toast }: { ed: Editor; state: EditorState; toast: (t: Toast) => void }) {
  const [ocr, setOcr] = useState<IRect | null>(null);
  const sel = state.selection;
  return (
    <>
      {state.tool === 'crop' && (
        <div className="propsbar" role="toolbar" aria-label={tr('자르기', 'Crop')}>
          <span className="muted crop-size">{state.crop ? `${state.crop.w}×${state.crop.h}` : tr('드래그해 영역 선택', 'Drag to select an area')}</span>
          <button className="txtbtn" disabled={!state.crop} onClick={() => void ed.applyCrop()} data-testid="crop-apply">
            {tr('적용 (Enter)', 'Apply (Enter)')}
          </button>
          <button className="txtbtn" disabled={!state.crop} onClick={() => setOcr(state.crop)} data-testid="crop-ocr" title={tr('선택 영역의 글자를 이 기기에서 인식', 'Read the text in the selected area, on this device')}>
            {tr('텍스트 인식', 'Recognize text')}
          </button>
          <button className="txtbtn" onClick={() => ed.setTool('select')}>
            {tr('취소 (Esc)', 'Cancel (Esc)')}
          </button>
        </div>
      )}
      {sel && (
        <div className="propsbar" role="toolbar" aria-label={tr('선택 개체 속성', 'Selection properties')}>
          {sel.role !== 'redact' && (
            <label className="opacity" title={tr('투명도', 'Opacity')}>
              <input type="range" min={0.1} max={1} step={0.05} value={sel.opacity} onChange={(e) => ed.setOpacity(+e.target.value)} />
            </label>
          )}
          {sel.fontSize !== null && (
            <NumField label="T" title={tr('글자 크기 (px)', 'Font size (px)')} value={sel.fontSize} min={4} onCommit={(n) => ed.setFontSize(n)} />
          )}
          {sel.angle !== null && (
            <NumField label="∠" title={tr('회전 각도 (°)', 'Rotation (°)')} value={sel.angle} onCommit={(a) => ed.setAngle(a)} />
          )}
          {sel.hasMeasure && (
            <select
              className="dpr"
              value={state.dpr}
              onChange={(e) => ed.setDpr(+e.target.value)}
              title={tr('스크린샷을 찍은 화면 배율 — 측정값을 CSS px로 환산 (1x = 환산 안 함)', 'Display scale of the screenshot, used to convert measurements to CSS px (1x = no conversion)')}
              aria-label={tr('화면 배율 (CSS px 환산)', 'Display scale (CSS px conversion)')}
              data-testid="dpr"
            >
              {DPR_PRESETS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? 'px' : `CSS ${d}x`}
                </option>
              ))}
            </select>
          )}
          {sel.box && (
            <>
              <NumField label="X" title={tr('X 위치 (이미지 px)', 'X position (image px)')} value={sel.box.x} onCommit={(x) => ed.setBox({ x })} />
              <NumField label="Y" title={tr('Y 위치 (이미지 px)', 'Y position (image px)')} value={sel.box.y} onCommit={(y) => ed.setBox({ y })} />
              {sel.fontSize === null && (
                <>
                  <NumField label="W" title={tr('너비 (이미지 px)', 'Width (image px)')} value={sel.box.w} min={1} onCommit={(w) => ed.setBox({ w })} />
                  <NumField label="H" title={tr('높이 (이미지 px)', 'Height (image px)')} value={sel.box.h} min={1} onCommit={(h) => ed.setBox({ h })} />
                </>
              )}
            </>
          )}
          {sel.gap && (
            <button
              className="txtbtn gap"
              title={tr('두 개체 사이 간격 (이미지 px). 눌러서 지시로 추가', 'Gap between the two objects (image px). Click to add as an instruction')}
              data-testid="gap"
              onClick={() => {
                const id = ed.addInstruction();
                ed.editInstruction(id, formatGap(sel.gap!, state.dpr));
                ed.commit();
                toast({ text: tr('간격을 지시로 추가했습니다', 'Gap added as an instruction'), kind: 'ok' });
              }}
            >
              ↔ {Math.round(sel.gap.h)} ↕ {Math.round(sel.gap.v)}
            </button>
          )}
          {sel.count > 1 && (
            <select
              className="dpr align"
              value=""
              onChange={(e) => e.target.value && ed.alignSelection(e.target.value as AlignOp)}
              title={tr('정렬·간격·크기 맞춤', 'Align, distribute, match size')}
              aria-label={tr('정렬', 'Align')}
              data-testid="align"
            >
              <option value="">{tr('정렬', 'Align')}</option>
              {ALIGN.map((a) => (
                <option key={a.op} value={a.op} disabled={!canAlign(sel.count, a.op)}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
          <button className="ib" title={tr('앞으로 (])', 'Bring forward (])')} onClick={() => ed.layer('up')}>
            <Icon name="up" />
          </button>
          <button className="ib" title={tr('뒤로 ([)', 'Send backward ([)')} onClick={() => ed.layer('down')}>
            <Icon name="down" />
          </button>
          <button className="ib" title={keys(tr('복제 (Ctrl+D)', 'Duplicate (Ctrl+D)'))} onClick={() => void ed.duplicate()}>
            <Icon name="dup" />
          </button>
          {sel.canGroup && (
            <button className="ib" title={keys(tr('그룹 (Ctrl+G)', 'Group (Ctrl+G)'))} onClick={() => ed.group()}>
              <Icon name="group" />
            </button>
          )}
          {sel.isGroup && (
            <button className="ib" title={keys(tr('그룹 해제 (Ctrl+Shift+G)', 'Ungroup (Ctrl+Shift+G)'))} onClick={() => ed.ungroup()}>
              <Icon name="ungroup" />
            </button>
          )}
          <button className="ib" title={tr('삭제 (Delete)', 'Delete (Delete)')} onClick={() => ed.deleteSelection()}>
            <Icon name="trash" />
          </button>
        </div>
      )}
      {ocr && <OcrDialog ed={ed} rect={ocr} onClose={() => setOcr(null)} toast={toast} />}
    </>
  );
}
