import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { type CopyPrefs, normalize, resolveMode } from './core/targets';
import type { Style, Tool } from './core/types';
import { Editor, type Toast } from './engine/editor';
import { idbGet, idbSet, prefs } from './storage/db';
import { copy } from './ui/actions';
import { BottomBar } from './ui/BottomBar';
import { Help } from './ui/Help';
import { Panel } from './ui/Panel';
import { Toolbar } from './ui/Toolbar';

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select', r: 'rect', o: 'ellipse', a: 'arrow', l: 'line', p: 'pen', t: 'text',
  h: 'highlight', x: 'redact', m: 'mosaic', b: 'blur', d: 'measure', i: 'eyedropper',
};
export { TOOL_KEYS };

type Theme = 'system' | 'light' | 'dark';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function App() {
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const stageEl = useRef<HTMLDivElement>(null);
  const [ed, setEd] = useState<Editor | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [copyPrefs, setCopyPrefs] = useState<CopyPrefs>(() => {
    const saved = normalize(prefs.get('copy', null));
    // AgentDock / deep link: ?target=chatgpt (see docs/AGENTDOCK.md)
    const t = new URLSearchParams(location.search).get('target');
    return t ? normalize({ ...saved, target: t }) : saved;
  });
  const copyMode = resolveMode(copyPrefs);
  const [copiedRev, setCopiedRev] = useState<number | null>(null);
  const [theme, setTheme] = useState<Theme>(() => prefs.get('theme', 'system'));
  const [help, setHelp] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => prefs.get('panelOpen', true));
  const [panelW, setPanelW] = useState(() => prefs.get('panelW', 320));
  const [focusIns, setFocusIns] = useState<{ sid: string; n: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showToast = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), t.actions ? 8000 : t.kind === 'error' ? 6000 : 2200);
  }, []);

  // editor lifecycle
  useEffect(() => {
    const style: Style = prefs.get('style', { color: '#e5484d', strokeWidth: 4, numbered: true });
    const e = new Editor(canvasEl.current!, style);
    e.onToast = showToast;
    e.onCreated = (sid) => setFocusIns({ sid, n: Date.now() });
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    e.onCommit = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => void idbSet('doc', e.serialize()).catch(() => {}), 400);
    };
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      e.resize(Math.floor(width), Math.floor(height));
    });
    ro.observe(stageEl.current!);
    void idbGet<any>('doc')
      .then(async (doc) => {
        if (doc?.objects) await e.hydrate(doc);
        e.fit();
      })
      .catch(() => {});
    setEd(e);
    (window as unknown as { snapprompt: Editor }).snapprompt = e; // debugging & e2e
    return () => {
      ro.disconnect();
      clearTimeout(saveTimer);
      e.dispose();
    };
  }, [showToast]);

  const noop = useCallback(() => () => {}, []);
  const state = useSyncExternalStore(ed?.subscribe ?? noop, () => ed?.getState() ?? null);

  // persist prefs
  useEffect(() => {
    if (state) prefs.set('style', state.style);
  }, [state?.style]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => prefs.set('copy', copyPrefs), [copyPrefs]);
  useEffect(() => prefs.set('panelOpen', panelOpen), [panelOpen]);
  useEffect(() => prefs.set('panelW', panelW), [panelW]);
  useEffect(() => {
    prefs.set('theme', theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const loadFile = useCallback(
    async (f: Blob, keepObjects = false) => {
      if (!ed || !f.type.startsWith('image/')) return;
      try {
        await ed.loadImage(f, { keepObjects });
      } catch (err) {
        showToast({ text: String((err as Error).message), kind: 'error' });
      }
    },
    [ed, showToast],
  );

  const copyAll = useCallback(async () => {
    if (!ed) return;
    const rev = ed.getState().revision;
    setCopiedRev(null);
    if (await copy(ed, copyMode, showToast)) setCopiedRev(rev);
  }, [ed, copyMode, showToast]);

  // paste / drop
  useEffect(() => {
    if (!ed) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      const hasWork = ed.getState().instructions.length > 0 || ed.canvas.getObjects().length > 0;
      void loadFile(file).then(() => {
        if (hasWork) showToast({ text: '새 이미지로 시작했습니다', actions: [{ label: '실행 취소', run: () => void ed.undo() }] });
      });
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (!f) return;
      e.preventDefault();
      void loadFile(f);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [ed, loadFile, showToast]);

  // keyboard
  useEffect(() => {
    if (!ed) return;
    const down = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        void copyAll();
        return;
      }
      if (isTyping(e.target)) return;
      const active = ed.canvas.getActiveObject() as { isEditing?: boolean } | undefined;
      if (active?.isEditing) return;
      if (mod && k === 'z') {
        e.preventDefault();
        void (e.shiftKey ? ed.redo() : ed.undo());
      } else if (mod && k === 'y') {
        e.preventDefault();
        void ed.redo();
      } else if (mod && k === 'd') {
        e.preventDefault();
        void ed.duplicate();
      } else if (mod && k === 'g') {
        e.preventDefault();
        if (e.shiftKey) ed.ungroup();
        else ed.group();
      } else if (mod && k === 'a') {
        e.preventDefault();
        ed.selectAll();
      } else if (mod && k === 'o') {
        e.preventDefault();
        document.getElementById('file-input')?.click();
      } else if (mod) {
        return;
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        ed.deleteSelection();
      } else if (e.key === 'Escape') {
        ed.canvas.discardActiveObject();
        ed.setTool('select');
        setHelp(false);
      } else if (e.key === ' ') {
        if (!e.repeat) ed.setSpace(true);
        e.preventDefault();
      } else if (e.key.startsWith('Arrow')) {
        const s = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]!;
        if (ed.canvas.getActiveObject()) {
          e.preventDefault();
          ed.nudge(d[0], d[1]);
        }
      } else if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) {
        ed.fit();
      } else if (e.key === ')' || (e.shiftKey && e.code === 'Digit0')) {
        ed.zoomTo(1);
      } else if (e.key === '=' || e.key === '+') {
        ed.zoomTo(ed.getState().zoom * 1.25);
      } else if (e.key === '-') {
        ed.zoomTo(ed.getState().zoom / 1.25);
      } else if (e.key === ']') {
        ed.layer(e.shiftKey ? 'top' : 'up');
      } else if (e.key === '[') {
        ed.layer(e.shiftKey ? 'bottom' : 'down');
      } else if (k === 'n') {
        ed.toggleNumbered();
      } else if (e.key === '?') {
        setHelp((h) => !h);
      } else if (e.key === '\\') {
        setPanelOpen((o) => !o);
      } else if (TOOL_KEYS[k] && !e.shiftKey && !e.altKey) {
        ed.setTool(TOOL_KEYS[k]);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') ed.setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [ed, copyAll]);

  return (
    <div className="app">
      {ed && state && (
        <Toolbar
          ed={ed}
          state={state}
          onOpen={(f) => void loadFile(f)}
          theme={theme}
          setTheme={setTheme}
          onHelp={() => setHelp(true)}
          panelOpen={panelOpen}
          togglePanel={() => setPanelOpen((o) => !o)}
          toast={showToast}
        />
      )}
      <div className="main">
        <div className="stage" ref={stageEl} data-testid="stage">
          <canvas ref={canvasEl} />
          {state && !state.image && (
            <div className="empty">
              <div>
                <kbd>Ctrl</kbd>+<kbd>V</kbd> 스크린샷 붙여넣기
              </div>
              <div className="muted">
                또는 이미지를 끌어다 놓거나{' '}
                <button className="link" onClick={() => document.getElementById('file-input')?.click()}>
                  파일 열기
                </button>
              </div>
            </div>
          )}
        </div>
        {ed && state && panelOpen && <Panel ed={ed} state={state} width={panelW} setWidth={setPanelW} focusReq={focusIns} />}
      </div>
      {ed && state && (
        <BottomBar
          ed={ed}
          state={state}
          prefs={copyPrefs}
          setPrefs={setCopyPrefs}
          onCopy={() => void copyAll()}
          copied={copiedRev === null ? null : copiedRev === state.revision ? 'fresh' : 'stale'}
          toast={showToast}
        />
      )}
      {toast && (
        <div className={`toast ${toast.kind ?? ''}`} role="status">
          <span>{toast.text}</span>
          {toast.actions?.map((a) => (
            <button
              key={a.label}
              onClick={() => {
                a.run();
                setToast(null);
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      {help && <Help onClose={() => setHelp(false)} />}
    </div>
  );
}
