import { count, type Lang, lang, tr } from '../core/lang';
import { useRef, useState } from 'react';
import type { Tool } from '../core/types';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { copyOriginal, exportProject, importProject, savePng } from './actions';
import { NumField } from './NumField';
import { HeaderDialog } from './HeaderDialog';
import { SensitiveDialog } from './Sensitive';
import { DPR_PRESETS } from '../core/instructions';
import { type AlignOp, canAlign, formatGap } from '../core/align';
import { OcrDialog } from './Ocr';
import type { IRect } from '../core/crop';
import { CaptureMenu } from './CaptureMenu';
import { isDesktop } from '../pwa/desktop';
import { Icon } from './icons';
import { Menu } from './Menu';

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: tr('선택', 'Select'), key: 'V' },
  { id: 'crop', label: tr('자르기 (Enter 적용)', 'Crop (Enter to apply)'), key: 'C' },
  { id: 'rect', label: tr('영역', 'Box'), key: 'R' },
  { id: 'ellipse', label: tr('원', 'Circle'), key: 'O' },
  { id: 'arrow', label: tr('화살표', 'Arrow'), key: 'A' },
  { id: 'line', label: tr('직선', 'Line'), key: 'L' },
  { id: 'pen', label: tr('펜', 'Pen'), key: 'P' },
  { id: 'text', label: tr('텍스트', 'Text'), key: 'T' },
  { id: 'highlight', label: tr('형광펜', 'Highlighter'), key: 'H' },
  { id: 'redact', label: tr('가리기 (완전 제거)', 'Redact (removes the pixels)'), key: 'X' },
  { id: 'mosaic', label: tr('모자이크 (보안용 아님)', 'Mosaic (not for security)'), key: 'M' },
  { id: 'blur', label: tr('흐림 (보안용 아님)', 'Blur (not for security)'), key: 'B' },
  { id: 'measure', label: tr('측정', 'Measure'), key: 'D' },
  { id: 'eyedropper', label: tr('색상 추출', 'Color picker'), key: 'I' },
];
const GROUPS = [['select', 'crop'], ['rect', 'ellipse', 'arrow', 'line', 'pen', 'text', 'highlight'], ['redact', 'mosaic', 'blur'], ['measure', 'eyedropper']];
const COLORS = ['#e5484d', '#f76b15', '#ffc53d', '#30a46c', '#0090ff', '#8e4ec6', '#111418', '#ffffff'];
const WIDTHS = [2, 4, 6, 10];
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

interface Props {
  ed: Editor;
  state: EditorState;
  onOpen: (f: File) => void | Promise<unknown>;
  clipWatch: boolean;
  setClipWatch: (v: boolean) => void;
  /** Puts the current work into the recent list, then starts empty. */
  onNewWork: () => void;
  onRecent: () => void;
  theme: string;
  setTheme: (t: 'system' | 'light' | 'dark') => void;
  onLang: (l: Lang) => void;
  onHelp: () => void;
  panelOpen: boolean;
  togglePanel: () => void;
  toast: (t: Toast) => void;
}

const FEEDBACK_URL = 'https://github.com/oyueo-mm/SnapPrompt/issues/new/choose';

export function Toolbar({ ed, state, onOpen, theme, setTheme, onLang, onHelp, panelOpen, togglePanel, toast, clipWatch, setClipWatch, onNewWork, onRecent }: Props) {
  const [ocr, setOcr] = useState<IRect | null>(null);
  const [headerEdit, setHeaderEdit] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const replaceInput = useRef<HTMLInputElement>(null);
  const wholeImage = () => (ed.currentImage ? { x: 0, y: 0, w: ed.currentImage.width, h: ed.currentImage.height } : null);
  const projInput = useRef<HTMLInputElement>(null);
  const sel = state.selection;
  const color = sel?.color ?? state.style.color;
  const width = sel?.strokeWidth ?? state.style.strokeWidth;
  const numberedOn = sel ? sel.numbered : state.style.numbered;
  const byId = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

  return (
    <header className="toolbar" role="toolbar" aria-label={tr('편집 도구', 'Editing tools')}>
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
      <button className="ib" title={tr('이미지 열기 (Ctrl+O)', 'Open image (Ctrl+O)')} onClick={() => document.getElementById('file-input')?.click()}>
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
      <button className="ib" title={tr('실행 취소 (Ctrl+Z)', 'Undo (Ctrl+Z)')} disabled={!state.canUndo} onClick={() => void ed.undo()}>
        <Icon name="undo" />
      </button>
      <button className="ib" title={tr('다시 실행 (Ctrl+Shift+Z)', 'Redo (Ctrl+Shift+Z)')} disabled={!state.canRedo} onClick={() => void ed.redo()}>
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
            aria-label={`${tr('색상', 'Color')} ${c}`}
            onClick={() => ed.setStyle({ color: c })}
          />
        ))}
        <label className="sw custom" title={tr('사용자 색상', 'Custom color')} style={{ background: color }}>
          <input type="color" value={color.length === 7 ? color : '#e5484d'} onChange={(e) => ed.setStyle({ color: e.target.value })} />
        </label>
      </span>
      <span className="sep" />
      <span className="widths">
        {WIDTHS.map((w) => (
          <button key={w} className={`ib wd ${width === w ? 'on' : ''}`} title={`${tr('선 두께', 'Line width')} ${w}px`} onClick={() => ed.setStyle({ strokeWidth: w })}>
            <span style={{ height: Math.min(w, 8) }} />
          </button>
        ))}
        <NumField label="" title={tr('선 두께 직접 입력 (px, 1–100)', 'Line width (px, 1–100)')} value={width} min={1} onCommit={(w) => w <= 100 && ed.setStyle({ strokeWidth: w })} />
      </span>
      <span className="sep" />
      <button
        className={`ib ${numberedOn ? 'on' : ''}`}
        title={sel ? tr('선택 개체 번호 지시 켜기/끄기 (N)', 'Numbered instruction for the selection on/off (N)') : tr('새 도형에 번호 지시 붙이기 (N)', 'Give new shapes a numbered instruction (N)')}
        aria-pressed={numberedOn}
        onClick={() => ed.toggleNumbered()}
      >
        <Icon name="numbered" />
      </button>

      {state.tool === 'crop' && (
        <span className="props" aria-label={tr('자르기', 'Crop')}>
          <span className="sep" />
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
        </span>
      )}
      {sel && (
        <span className="props" aria-label={tr('선택 개체 속성', 'Selection properties')}>
          <span className="sep" />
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
          <button className="ib" title={tr('복제 (Ctrl+D)', 'Duplicate (Ctrl+D)')} onClick={() => void ed.duplicate()}>
            <Icon name="dup" />
          </button>
          {sel.canGroup && (
            <button className="ib" title={tr('그룹 (Ctrl+G)', 'Group (Ctrl+G)')} onClick={() => ed.group()}>
              <Icon name="group" />
            </button>
          )}
          {sel.isGroup && (
            <button className="ib" title={tr('그룹 해제 (Ctrl+Shift+G)', 'Ungroup (Ctrl+Shift+G)')} onClick={() => ed.ungroup()}>
              <Icon name="ungroup" />
            </button>
          )}
          <button className="ib" title={tr('삭제 (Delete)', 'Delete (Delete)')} onClick={() => ed.deleteSelection()}>
            <Icon name="trash" />
          </button>
        </span>
      )}

      <span className="grow" />
      <button className={`ib ${panelOpen ? 'on' : ''}`} title={tr('지시사항 패널 (\\)', 'Instructions panel (\\)')} onClick={togglePanel}>
        <Icon name="panel" />
      </button>
      <Menu icon="more" title={tr('메뉴', 'Menu')}>
        <div role="group" aria-label={tr('작업', 'Work')}>
          <button role="menuitem" onClick={onNewWork} data-testid="menu-new">
            {tr('새 작업', 'New work')}
          </button>
          <button role="menuitem" onClick={onRecent} data-testid="menu-recent">
            {tr('최근 작업…', 'Recent work…')}
          </button>
          <button role="menuitem" onClick={() => projInput.current?.click()}>
            {tr('프로젝트 파일 열기…', 'Open project file…')}
          </button>
          <button role="menuitem" onClick={() => void exportProject(ed)}>
            {tr('프로젝트 파일 저장', 'Save project file')}
          </button>
        </div>
        <hr />
        <div role="group" aria-label={tr('이미지', 'Image')}>
          <button role="menuitem" disabled={!state.image} onClick={() => replaceInput.current?.click()} title={tr('새 캡처로 바꾸고 표시·지시는 그대로 둡니다', 'Swaps in a new screenshot and keeps the marks and instructions')} data-testid="menu-replace">
            {tr('이미지 교체 (표시 유지)…', 'Replace image (keep marks)…')}
          </button>
          <button role="menuitem" disabled={!state.image} onClick={() => setSensitive(true)} data-testid="menu-sensitive" title={tr('이메일·전화번호·주민/카드 번호·API 키를 글자 인식으로 찾아 가리기를 제안합니다 (이 기기에서만)', 'Finds emails, phone numbers, ID and card numbers, and API keys by text recognition and offers to redact them (on this device only)')}>
            {tr('민감 정보 찾아 가리기…', 'Find and redact sensitive info…')}
          </button>
          <button role="menuitem" disabled={!state.image} onClick={() => setOcr(wholeImage())} data-testid="menu-ocr">
            {tr('텍스트 인식 (이미지 전체)…', 'Recognize text (whole image)…')}
          </button>
        </div>
        <hr />
        <div role="group" aria-label={tr('내보내기', 'Export')}>
          <button role="menuitem" disabled={!state.image} onClick={() => void copyOriginal(ed, toast)}>
            {tr('원본 이미지 복사', 'Copy original image')}
          </button>
          <button role="menuitem" disabled={!state.image} onClick={() => void savePng(ed, toast, true)}>
            {tr('지시문 포함 PNG 저장', 'Save PNG with instructions')}
          </button>
          <button role="menuitem" onClick={() => setHeaderEdit(true)} data-testid="menu-header">
            {tr('지시문 설정 (머리말·위치·안내)…', 'Prompt settings (opening line, positions, notes)…')}
          </button>
        </div>
        <hr />
        <button
          role="menuitemcheckbox"
          aria-checked={clipWatch}
          title={tr('창으로 돌아올 때 클립보드의 새 스크린샷을 자동으로 추가합니다 (브라우저 권한 필요)', 'Adds a new screenshot from the clipboard when you return to this window (needs browser permission)')}
          onClick={() => setClipWatch(!clipWatch)}
        >
          {clipWatch ? '☑ ' : '☐ '}
          {tr('창 복귀 시 클립보드 이미지 가져오기', 'Import clipboard image on return')}
        </button>
        <div className="seg" role="group" aria-label={tr('테마', 'Theme')}>
          <span className="muted">{tr('테마', 'Theme')}</span>
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button role="menuitemradio" aria-checked={theme === t} key={t} onClick={() => setTheme(t)}>
              {{ system: tr('시스템', 'System'), light: tr('라이트', 'Light'), dark: tr('다크', 'Dark') }[t]}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label={tr('언어', 'Language')}>
          <span className="muted">{tr('언어', 'Language')}</span>
          {([['ko', '한국어'], ['en', 'English']] as const).map(([l, name]) => (
            <button role="menuitemradio" aria-checked={lang === l} key={l} lang={l} onClick={() => onLang(l)}>
              {name}
            </button>
          ))}
        </div>
        <hr />
        <button role="menuitem" onClick={onHelp}>
          {tr('단축키 및 도움말', 'Shortcuts and help')} <span className="muted">?</span>
        </button>
        <button role="menuitem" onClick={() => window.open(FEEDBACK_URL, '_blank', 'noopener')}>
          {tr('의견 보내기 (GitHub)', 'Send feedback (GitHub)')}
        </button>
      </Menu>
      <input
        ref={projInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          importProject(ed, f).then(
            ({ kept, lost }) => {
              if (lost) toast({ text: tr(`이미지 ${lost}장을 읽지 못했습니다. 표시와 지시는 열었습니다`, `${count(lost, 'image')} could not be read. The marks and instructions were opened`), kind: 'warn' });
              else if (kept) toast({ text: tr('프로젝트를 열었습니다. 이전 작업은 최근 작업에 보관했습니다', 'Project opened. The previous work is in Recent work'), kind: 'ok' });
            },
            (err) => toast({ text: String(err.message ?? err), kind: 'error' }),
          );
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept="image/*"
        hidden
        data-testid="replace-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          ed.replaceImage(f).then(
            () => toast({ text: tr('이미지를 교체했습니다 (표시 유지)', 'Image replaced (marks kept)'), actions: [{ label: tr('실행 취소', 'Undo'), run: () => void ed.undo() }] }),
            (err) => toast({ text: String(err.message ?? err), kind: 'error' }),
          );
        }}
      />
      {headerEdit && <HeaderDialog onClose={() => setHeaderEdit(false)} toast={toast} />}
      {sensitive && <SensitiveDialog ed={ed} onClose={() => setSensitive(false)} toast={toast} />}
      {ocr && <OcrDialog ed={ed} rect={ocr} onClose={() => setOcr(null)} toast={toast} />}
    </header>
  );
}
