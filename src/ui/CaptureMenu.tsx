import { tr } from '../core/lang';
import { useEffect, useState } from 'react';
import { accelLabel, accelProblem, fromKeyEvent } from '../core/hotkey';
import type { Toast } from '../engine/editor';
import { captureNow, type CaptureSettings, DEFAULT_CAPTURE, duplicateKeys, getCaptureSettings, setCaptureSettings } from '../pwa/desktop';
import { Icon } from './icons';

/** Desktop app only: capture commands and the capture settings (shortcuts, monitors). */
export function CaptureMenu({ toast }: { toast: (t: Toast) => void }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [cur, setCur] = useState<CaptureSettings | null>(null);
  useEffect(() => {
    void getCaptureSettings().then(setCur);
  }, []);
  return (
    <div className="menu-wrap">
      <button className="ib" title={tr('화면 캡처', 'Screen capture')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="capture-menu">
        <Icon name="capture" />
      </button>
      {open && (
        <div className="menu left" role="menu" onClick={() => setOpen(false)}>
          <button role="menuitem" onClick={() => captureNow(true)}>
            {tr('영역 캡처', 'Capture area')} {cur?.area ? <span className="muted">{accelLabel(cur.area)}</span> : null}
          </button>
          <button role="menuitem" onClick={() => captureNow(false)}>
            {tr('전체 화면 캡처', 'Capture full screen')} {cur?.full ? <span className="muted">{accelLabel(cur.full)}</span> : null}
          </button>
          <hr />
          <button role="menuitem" onClick={() => setDialog(true)}>
            {tr('캡처 설정…', 'Capture settings…')}
          </button>
        </div>
      )}
      {dialog && cur && (
        <CaptureSettingsDialog
          initial={cur}
          onClose={() => setDialog(false)}
          onSaved={(s) => {
            setCur(s);
            setDialog(false);
            toast({ text: tr(`저장했습니다 · 열기 ${accelLabel(s.open)} · 영역 ${accelLabel(s.area)} · 전체 ${accelLabel(s.full)}`, `Saved · open ${accelLabel(s.open)} · area ${accelLabel(s.area)} · full screen ${accelLabel(s.full)}`), kind: 'ok' });
          }}
        />
      )}
    </div>
  );
}

function KeyField({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid: string }) {
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <label className="keyfield">
      <span>{label}</span>
      <input
        readOnly
        data-testid={testid}
        value={recording ? tr('키 조합을 누르세요…', 'Press the keys…') : accelLabel(value)}
        onFocus={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (e.key === 'Tab') return;
          e.preventDefault();
          if (e.key === 'Escape') return (e.target as HTMLInputElement).blur();
          if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
            onChange('');
            setProblem(null);
            return (e.target as HTMLInputElement).blur();
          }
          const a = fromKeyEvent(e);
          if (!a) return; // modifiers only so far
          const p = accelProblem(a);
          setProblem(p ? `${accelLabel(a)}: ${p}` : null);
          if (!p) {
            onChange(a);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {problem && <em className="err">{problem}</em>}
    </label>
  );
}

function CaptureSettingsDialog({ initial, onClose, onSaved }: { initial: CaptureSettings; onClose: () => void; onSaved: (s: CaptureSettings) => void }) {
  const [s, setS] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const same = duplicateKeys(s);
  return (
    <div className="help" role="dialog" aria-label={tr('캡처 설정', 'Capture settings')} onClick={onClose}>
      <form
        className="capture-settings"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          setCaptureSettings(s).then(onSaved, (x) => setErr(String((x as Error)?.message ?? x))).finally(() => setBusy(false));
        }}
      >
        <KeyField label={tr('SnapPrompt 열기', 'Open SnapPrompt')} value={s.open} onChange={(open) => setS({ ...s, open })} testid="key-open" />
        <KeyField label={tr('영역 캡처', 'Capture area')} value={s.area} onChange={(area) => setS({ ...s, area })} testid="key-area" />
        <KeyField label={tr('전체 화면 캡처', 'Capture full screen')} value={s.full} onChange={(full) => setS({ ...s, full })} testid="key-full" />
        <fieldset>
          <legend>{tr('전체 화면 캡처 대상', 'Full-screen capture')}</legend>
          <label>
            <input type="radio" name="mon" checked={s.monitor === 'cursor'} onChange={() => setS({ ...s, monitor: 'cursor' })} /> {tr('마우스가 있는 모니터', 'Monitor with the mouse')}
          </label>
          <label>
            <input type="radio" name="mon" checked={s.monitor === 'all'} onChange={() => setS({ ...s, monitor: 'all' })} data-testid="mon-all" /> {tr('모든 모니터 (한 이미지)', 'All monitors (one image)')}
          </label>
        </fieldset>
        <p className="muted">{tr('열기는 캡처 없이 편집기 창만 띄웁니다(다른 앱 사용 중에도). 영역 캡처는 마우스가 있는 모니터에서 선택합니다. 입력란에서 Backspace는 단축키 없음.', 'Open only shows the editor window, without capturing, even while you use another app. Area capture works on the monitor with the mouse. Press Backspace in a field for no shortcut.')}</p>
        {same && <em className="err">{tr('같은 단축키가 두 번 쓰였습니다', 'The same shortcut is used twice')}</em>}
        {err && <em className="err" data-testid="capture-settings-error">{err}</em>}
        <div className="row-end">
          <button type="button" className="txtbtn" onClick={() => setS(DEFAULT_CAPTURE)}>
            {tr('기본값', 'Defaults')}
          </button>
          <span className="grow" />
          <button type="button" className="txtbtn" onClick={onClose}>
            {tr('취소', 'Cancel')}
          </button>
          <button type="submit" className="txtbtn primary" disabled={busy || same} data-testid="capture-settings-save">
            {tr('저장', 'Save')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Empty-screen line in the desktop app: the current area shortcut + a capture link. */
export function EmptyCapture() {
  const [area, setArea] = useState<string | null>(null);
  useEffect(() => {
    void getCaptureSettings().then((s) => setArea(s?.area ?? ''));
  }, []);
  return (
    <div>
      {area ? <kbd data-testid="empty-capture-key">{accelLabel(area)}</kbd> : null}{' '}
      <button className="link" onClick={() => captureNow(true)} data-testid="empty-capture">
        {tr('영역 캡처', 'Capture area')}
      </button>
    </div>
  );
}
