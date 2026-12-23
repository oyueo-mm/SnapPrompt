import { tr } from '../core/lang';
import { keys } from '../core/keys';
import { type CopyPrefs, defaultMode, resolveMode, setMode, type Target, TARGETS } from '../core/targets';
import type { CopyMode } from '../core/types';
import type { Editor, EditorState, Toast } from '../engine/editor';
import { COPY_MODES, copy, copyAsFile, exportProject, savePng, type Sequence } from './actions';
import { isDesktop } from '../pwa/desktop';
import { Icon } from './icons';

interface Props {
  ed: Editor;
  state: EditorState;
  prefs: CopyPrefs;
  setPrefs: (p: CopyPrefs) => void;
  onCopy: () => void;
  /** fresh = clipboard holds the current content; stale = edited since the last copy */
  copied: 'fresh' | 'stale' | null;
  /** step-by-step copy under way for the current content */
  sequence?: Sequence | null;
  toast: (t: Toast) => void;
  /** autosave failure reason, shown until a save succeeds */
  saveError?: string | null;
  /** shown only when opened by AgentDock for a project */
  agentDock?: { project: string; state: 'idle' | 'busy' | 'sent' | 'stale'; onSend: () => void } | null;
}

export function BottomBar({ ed, state, prefs, setPrefs, onCopy, copied, sequence, toast, saveError, agentDock }: Props) {
  const empty = !state.image && state.instructions.length === 0 && !state.pages.some((p) => p.imageId || p.count > 0);
  const next = empty ? null : sequence;
  if (empty || next) copied = null;
  const mode = resolveMode(prefs);
  const auto = defaultMode(prefs.target);
  return (
    <footer className="bottombar">
      <span className="zoom">
        <button className="ib" title={tr('축소 (-)', 'Zoom out (-)')} onClick={() => ed.zoomTo(state.zoom / 1.25)} disabled={!state.image}>
          <Icon name="minus" size={16} />
        </button>
        <button className="zl" title="100% (Shift+0)" onClick={() => ed.zoomTo(1)} disabled={!state.image}>
          {Math.round(state.zoom * 100)}%
        </button>
        <button className="ib" title={tr('확대 (+)', 'Zoom in (+)')} onClick={() => ed.zoomTo(state.zoom * 1.25)} disabled={!state.image}>
          <Icon name="plus" size={16} />
        </button>
        <button className="ib" title={tr('화면 맞춤 (Shift+1)', 'Fit to view (Shift+1)')} onClick={() => ed.fit()} disabled={!state.image}>
          <Icon name="fit" size={16} />
        </button>
      </span>
      <span className="grow" />
      {saveError && (
        <button className="save-err" title={tr(`자동 저장 실패: ${saveError}. 눌러서 프로젝트 파일로 저장`, `Autosave failed: ${saveError}. Click to save as a project file`)} onClick={() => void exportProject(ed)} data-testid="save-error">
          {tr('저장 안 됨', 'Not saved')}
        </button>
      )}
      <button className="ib" title={tr('이미지만 복사', 'Copy image only')} disabled={!state.image} onClick={() => void copy(ed, 'image', toast)}>
        <Icon name="image" size={16} />
      </button>
      <button className="ib" title={tr('지시문만 복사', 'Copy instructions only')} disabled={!state.pages.some((p) => p.count > 0)} onClick={() => void copy(ed, 'text', toast)}>
        <Icon name="textOnly" size={16} />
      </button>
      <button className="ib" title={tr('PNG 저장 (원본 해상도)', 'Save PNG (original resolution)')} disabled={!state.image} onClick={() => void savePng(ed, toast)}>
        <Icon name="download" size={16} />
      </button>
      {isDesktop() && (
        <button className="ib" title={tr('파일로 복사: 탐색기·채팅 앱엔 이미지 파일로, 터미널(Claude Code 등)엔 파일 경로로 붙여넣기', 'Copy as a file: pastes as an image file in Explorer and chat apps, as a file path in a terminal (e.g. Claude Code)')} disabled={!state.image} onClick={() => void copyAsFile(ed, toast)} data-testid="copy-file">
          <Icon name="file" size={16} />
        </button>
      )}
      <select
        value={prefs.target}
        onChange={(e) => setPrefs({ ...prefs, target: e.target.value as Target })}
        title={tr('붙여넣을 서비스', 'Where you will paste')}
        aria-label={tr('붙여넣을 서비스', 'Where you will paste')}
        data-testid="target"
      >
        {TARGETS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      <select
        value={mode}
        onChange={(e) => setPrefs(setMode(prefs, e.target.value as CopyMode))}
        title={COPY_MODES.find((m) => m.id === mode)?.hint}
        aria-label={tr('복사 방식', 'Copy mode')}
        data-testid="mode"
      >
        {COPY_MODES.map((m) => (
          <option key={m.id} value={m.id} title={m.hint}>
            {m.label}
            {m.id === auto ? tr(' (자동)', ' (auto)') : ''}
          </option>
        ))}
      </select>
      {agentDock && (
        <button
          className={`send-ad ${agentDock.state}`}
          disabled={empty || agentDock.state === 'busy'}
          title={tr(`이 창을 연 AgentDock 프로젝트(${agentDock.project}) 대기열에 지시문과 원본 해상도 이미지를 보냅니다. AI에 자동 전송하지 않습니다`, `Sends the instructions and original-resolution images to the queue of the AgentDock project that opened this window (${agentDock.project}). Nothing is sent to an AI automatically`)}
          onClick={agentDock.onSend}
          data-testid="send-agentdock"
        >
          {agentDock.state === 'busy' ? tr('보내는 중…', 'Sending…') : agentDock.state === 'sent' ? tr('AgentDock에 보냄', 'Sent to AgentDock') : tr('AgentDock으로 보내기', 'Send to AgentDock')}
        </button>
      )}
      <button
        className={`primary ${copied ?? ''}`}
        disabled={empty}
        title={keys(
          next
            ? tr(`연속 복사: ${next.steps}개 중 ${next.step}개를 복사했습니다. 붙여넣은 뒤 누르면 다음 것을 복사합니다 (Ctrl+Enter)`, `Step by step: ${next.step} of ${next.steps} copied. Paste it, then press for the next one (Ctrl+Enter)`)
            : copied === 'stale'
            ? tr('이 앱에서 마지막으로 복사한 뒤 편집 내용이 바뀌었습니다. 시스템 클립보드의 실제 내용은 확인하지 않습니다 (Ctrl+Enter)', 'You have edited since the last copy from this app. The actual system clipboard is not checked (Ctrl+Enter)')
            : copied === 'fresh'
              ? tr('현재 편집 내용을 이 앱에서 복사했습니다. 이후 다른 앱에서 복사했다면 클립보드는 바뀌었을 수 있습니다', 'The current content was copied from this app. The clipboard may have changed if you copied something elsewhere since')
              : tr('전체 복사 (Ctrl+Enter)', 'Copy all (Ctrl+Enter)')
        )}
        onClick={onCopy}
        data-testid="copy-all"
      >
        <Icon name="copy" size={16} /> {next ? tr(`다음 복사 ${next.step + 1}/${next.steps}`, `Copy next ${next.step + 1}/${next.steps}`) : copied === 'fresh' ? tr('복사됨', 'Copied') : copied === 'stale' ? tr('다시 복사', 'Copy again') : tr('전체 복사', 'Copy all')}
      </button>
    </footer>
  );
}
