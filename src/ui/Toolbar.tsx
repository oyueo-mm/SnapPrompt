import { useRef, useState } from 'react';
import type { Tool } from '../core/types';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { copyOriginal, exportProject, importProject, savePng } from './actions';
import { NumField } from './NumField';
import { OcrDialog } from './Ocr';
import type { IRect } from '../core/crop';
import { CaptureMenu } from './CaptureMenu';
import { isDesktop } from '../pwa/desktop';
import { Icon } from './icons';

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: '선택', key: 'V' },
  { id: 'crop', label: '자르기 (Enter 적용)', key: 'C' },
  { id: 'rect', label: '영역', key: 'R' },
  { id: 'ellipse', label: '원', key: 'O' },
  { id: 'arrow', label: '화살표', key: 'A' },
  { id: 'line', label: '직선', key: 'L' },
  { id: 'pen', label: '펜', key: 'P' },
  { id: 'text', label: '텍스트', key: 'T' },
  { id: 'highlight', label: '형광펜', key: 'H' },
  { id: 'redact', label: '가리기 (완전 제거)', key: 'X' },
  { id: 'mosaic', label: '모자이크 (보안용 아님)', key: 'M' },
  { id: 'blur', label: '흐림 (보안용 아님)', key: 'B' },
  { id: 'measure', label: '측정', key: 'D' },
  { id: 'eyedropper', label: '색상 추출', key: 'I' },
];
const GROUPS = [['select', 'crop'], ['rect', 'ellipse', 'arrow', 'line', 'pen', 'text', 'highlight'], ['redact', 'mosaic', 'blur'], ['measure', 'eyedropper']];
const COLORS = ['#e5484d', '#f76b15', '#ffc53d', '#30a46c', '#0090ff', '#8e4ec6', '#111418', '#ffffff'];
const WIDTHS = [2, 4, 6, 10];

interface Props {
  ed: Editor;
  state: EditorState;
  onOpen: (f: File) => void | Promise<unknown>;
  clipWatch: boolean;
  setClipWatch: (v: boolean) => void;
  theme: string;
  setTheme: (t: 'system' | 'light' | 'dark') => void;
  onHelp: () => void;
  panelOpen: boolean;
  togglePanel: () => void;
  toast: (t: Toast) => void;
}

export function Toolbar({ ed, state, onOpen, theme, setTheme, onHelp, panelOpen, togglePanel, toast, clipWatch, setClipWatch }: Props) {
  const [menu, setMenu] = useState(false);
  const [ocr, setOcr] = useState<IRect | null>(null);
  const wholeImage = () => (ed.currentImage ? { x: 0, y: 0, w: ed.currentImage.width, h: ed.currentImage.height } : null);
  const projInput = useRef<HTMLInputElement>(null);
  const sel = state.selection;
  const color = sel?.color ?? state.style.color;
  const width = sel?.strokeWidth ?? state.style.strokeWidth;
  const numberedOn = sel ? sel.numbered : state.style.numbered;
  const byId = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

  return (
    <header className="toolbar" role="toolbar" aria-label="편집 도구">
      <input
        id="file-input"
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = '';
          void (async () => {
            for (const f of fs) await onOpen(f);
          })();
        }}
      />
      <button className="ib" title="이미지 열기 (Ctrl+O)" onClick={() => document.getElementById('file-input')?.click()}>
        <Icon name="open" />
      </button>
      {isDesktop() && <CaptureMenu toast={toast} />}
      <span className="sep" />
      {GROUPS.map((g, gi) => (
        <span className="grp" key={gi}>
          {g.map((id) => {
            const t = byId[id];
            return (
              <button
                key={id}
                className={`ib ${state.tool === id ? 'on' : ''}`}
                title={`${t.label} (${t.key})`}
                aria-label={t.label}
                aria-pressed={state.tool === id}
                data-tool={id}
                onClick={() => ed.setTool(id as Tool)}
              >
                <Icon name={id} />
              </button>
            );
          })}
          <span className="sep" />
        </span>
      ))}
      <button className="ib" title="실행 취소 (Ctrl+Z)" disabled={!state.canUndo} onClick={() => void ed.undo()}>
        <Icon name="undo" />
      </button>
      <button className="ib" title="다시 실행 (Ctrl+Shift+Z)" disabled={!state.canRedo} onClick={() => void ed.redo()}>
        <Icon name="redo" />
      </button>
      <span className="sep" />
      <span className="swatches">
        {COLORS.map((c) => (
          <button
            key={c}
            className={`sw ${color.toLowerCase() === c ? 'on' : ''}`}
            style={{ background: c }}
            title={c}
            aria-label={`색상 ${c}`}
            onClick={() => ed.setStyle({ color: c })}
          />
        ))}
        <label className="sw custom" title="사용자 색상" style={{ background: color }}>
          <input type="color" value={color.length === 7 ? color : '#e5484d'} onChange={(e) => ed.setStyle({ color: e.target.value })} />
        </label>
      </span>
      <span className="sep" />
      <span className="widths">
        {WIDTHS.map((w) => (
          <button key={w} className={`ib wd ${width === w ? 'on' : ''}`} title={`선 두께 ${w}px`} onClick={() => ed.setStyle({ strokeWidth: w })}>
            <span style={{ height: Math.min(w, 8) }} />
          </button>
        ))}
      </span>
      <span className="sep" />
      <button
        className={`ib ${numberedOn ? 'on' : ''}`}
        title={sel ? '선택 개체 번호 지시 켜기/끄기 (N)' : '새 도형에 번호 지시 붙이기 (N)'}
        aria-pressed={numberedOn}
        onClick={() => ed.toggleNumbered()}
      >
        <Icon name="numbered" />
      </button>

      {state.tool === 'crop' && (
        <span className="props" aria-label="자르기">
          <span className="sep" />
          <span className="muted crop-size">{state.crop ? `${state.crop.w}×${state.crop.h}` : '드래그해 영역 선택'}</span>
          <button className="txtbtn" disabled={!state.crop} onClick={() => void ed.applyCrop()} data-testid="crop-apply">
            적용 (Enter)
          </button>
          <button className="txtbtn" disabled={!state.crop} onClick={() => setOcr(state.crop)} data-testid="crop-ocr" title="선택 영역의 글자를 이 기기에서 인식">
            텍스트 인식
          </button>
          <button className="txtbtn" onClick={() => ed.setTool('select')}>
            취소 (Esc)
          </button>
        </span>
      )}
      {sel && (
        <span className="props" aria-label="선택 개체 속성">
          <span className="sep" />
          {sel.role !== 'redact' && (
            <label className="opacity" title="투명도">
              <input type="range" min={0.1} max={1} step={0.05} value={sel.opacity} onChange={(e) => ed.setOpacity(+e.target.value)} />
            </label>
          )}
          {sel.fontSize !== null && (
            <NumField label="T" title="글자 크기 (px)" value={sel.fontSize} min={4} onCommit={(n) => ed.setFontSize(n)} />
          )}
          {sel.box && (
            <>
              <NumField label="X" title="X 위치 (이미지 px)" value={sel.box.x} onCommit={(x) => ed.setBox({ x })} />
              <NumField label="Y" title="Y 위치 (이미지 px)" value={sel.box.y} onCommit={(y) => ed.setBox({ y })} />
              {sel.fontSize === null && (
                <>
                  <NumField label="W" title="너비 (이미지 px)" value={sel.box.w} min={1} onCommit={(w) => ed.setBox({ w })} />
                  <NumField label="H" title="높이 (이미지 px)" value={sel.box.h} min={1} onCommit={(h) => ed.setBox({ h })} />
                </>
              )}
            </>
          )}
          <button className="ib" title="앞으로 (])" onClick={() => ed.layer('up')}>
            <Icon name="up" />
          </button>
          <button className="ib" title="뒤로 ([)" onClick={() => ed.layer('down')}>
            <Icon name="down" />
          </button>
          <button className="ib" title="복제 (Ctrl+D)" onClick={() => void ed.duplicate()}>
            <Icon name="dup" />
          </button>
          {sel.canGroup && (
            <button className="ib" title="그룹 (Ctrl+G)" onClick={() => ed.group()}>
              <Icon name="group" />
            </button>
          )}
          {sel.isGroup && (
            <button className="ib" title="그룹 해제 (Ctrl+Shift+G)" onClick={() => ed.ungroup()}>
              <Icon name="ungroup" />
            </button>
          )}
          <button className="ib" title="삭제 (Delete)" onClick={() => ed.deleteSelection()}>
            <Icon name="trash" />
          </button>
        </span>
      )}

      <span className="grow" />
      <button className={`ib ${panelOpen ? 'on' : ''}`} title="지시사항 패널 (\)" onClick={togglePanel}>
        <Icon name="panel" />
      </button>
      <div className="menu-wrap">
        <button className="ib" title="메뉴" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <Icon name="more" />
        </button>
        {menu && (
          <div className="menu" role="menu" onClick={() => setMenu(false)}>
            <button role="menuitem" disabled={!state.image} onClick={() => void copyOriginal(ed, toast)}>
              원본 이미지 복사
            </button>
            <button role="menuitem" disabled={!state.image} onClick={() => void savePng(ed, toast, true)}>
              지시문 포함 PNG 저장
            </button>
            <button role="menuitem" disabled={!state.image} onClick={() => setOcr(wholeImage())} data-testid="menu-ocr">
              텍스트 인식 (이미지 전체)
            </button>
            <button role="menuitem" onClick={() => void exportProject(ed)}>
              프로젝트 파일 저장
            </button>
            <button role="menuitem" onClick={() => projInput.current?.click()}>
              프로젝트 파일 열기
            </button>
            <button
              role="menuitem"
              onClick={() => {
                ed.clearAll();
                toast({ text: '비웠습니다', actions: [{ label: '실행 취소', run: () => void ed.undo() }] });
              }}
            >
              새 작업
            </button>
            <button
              role="menuitemcheckbox"
              aria-checked={clipWatch}
              title="창으로 돌아올 때 클립보드의 새 스크린샷을 자동으로 추가합니다 (브라우저 권한 필요)"
              onClick={() => setClipWatch(!clipWatch)}
            >
              {clipWatch ? '☑ ' : '☐ '}창 복귀 시 클립보드 이미지 가져오기
            </button>
            <hr />
            {(['system', 'light', 'dark'] as const).map((t) => (
              <button role="menuitemradio" aria-checked={theme === t} key={t} onClick={() => setTheme(t)}>
                {theme === t ? '● ' : '○ '}
                {{ system: '시스템 테마', light: '라이트', dark: '다크' }[t]}
              </button>
            ))}
            <hr />
            <button role="menuitem" onClick={onHelp}>
              단축키 및 도움말 (?)
            </button>
          </div>
        )}
      </div>
      <input
        ref={projInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) importProject(ed, f).catch((err) => toast({ text: String(err.message ?? err), kind: 'error' }));
        }}
      />
      {ocr && <OcrDialog ed={ed} rect={ocr} onClose={() => setOcr(null)} toast={toast} />}
    </header>
  );
}
