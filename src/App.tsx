import { count, type Lang, lang, tr } from './core/lang';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { type CopyPrefs, fromLink, normalize, pasteHint, prefsKey, resolveMode } from './core/targets';
import type { Style, Tool } from './core/types';
import { Editor, type Toast } from './engine/editor';
import { describeSaveError, idbSet, prefs, requestPersist } from './storage/db';
import { loadDoc, saveDoc, saveOnExit } from './storage/doc';
import { copy, exportProject, getSequence, onSequence, resetSequence } from './ui/actions';
import { isMac, keys } from './core/keys';
import { parseLink } from './core/agentdock';
import { blankMarks, normalizeDpr } from './core/instructions';
import { opener, sendToAgentDock } from './ui/agentdock';
import { BottomBar } from './ui/BottomBar';
import { dialogOpen } from './ui/Dialog';
import { describeSelection } from './ui/describe';
import { Help } from './ui/Help';
import { Panel } from './ui/Panel';
import { PageStrip } from './ui/PageStrip';
import { Compare } from './ui/Compare';
import { onLaunchFiles } from './pwa/launch';
import { watchClipboardOnFocus } from './pwa/clipboardWatch';
import { isDesktop, onDesktopCapture } from './pwa/desktop';
import { EmptyCapture } from './ui/CaptureMenu';
import { loadSample } from './ui/sample';
import { PropsBar } from './ui/PropsBar';
import { Toolbar } from './ui/Toolbar';
import { RecentDialog } from './ui/Recent';
import { archiveCurrent, openRecent } from './storage/recent';

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select', c: 'crop', r: 'rect', o: 'ellipse', a: 'arrow', l: 'line', p: 'pen', t: 'text',
  h: 'highlight', x: 'redact', m: 'mosaic', b: 'blur', d: 'measure', i: 'eyedropper',
};
export { TOOL_KEYS };

type Theme = 'system' | 'light' | 'dark';

const deferred = () => {
  let done = () => {};
  const promise = new Promise<void>((r) => (done = r));
  return { promise, done };
};

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function App() {
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const stageEl = useRef<HTMLDivElement>(null);
  const [ed, setEd] = useState<Editor | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  // AgentDock / deep link: ?target=chatgpt&mode=composite&project=<id> (see docs/AGENTDOCK.md).
  // With a project, copy target/mode choices are remembered per project.
  const [copyKey] = useState(() => prefsKey(new URLSearchParams(location.search)));
  const [copyPrefs, setCopyPrefs] = useState<CopyPrefs>(() =>
    fromLink(normalize(prefs.get(copyKey, null) ?? prefs.get('copy', null)), new URLSearchParams(location.search)),
  );
  const copyMode = resolveMode(copyPrefs);
  const sequence = useSyncExternalStore(onSequence, getSequence);
  // AgentDock hand-off: only when the exact AgentDock origin opened this window for a project token
  const [adLink] = useState(() => (opener() ? parseLink(new URLSearchParams(location.search)) : null));
  const [adBusy, setAdBusy] = useState(false);
  const [adSentRev, setAdSentRev] = useState<number | null>(null);
  const adInFlight = useRef(false); // synchronous guard: two clicks in one tick must not post twice
  const adUnconfirmedRev = useRef<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedRev, setCopiedRev] = useState<number | null>(null);
  const [theme, setTheme] = useState<Theme>(() => prefs.get('theme', 'system'));
  const [help, setHelp] = useState(false);
  const [recent, setRecent] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => prefs.get('panelOpen', true));
  const [panelW, setPanelW] = useState(() => prefs.get('panelW', 320));
  const [focusIns, setFocusIns] = useState<{ sid: string; n: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hideToastIn = (ms: number) => {
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };
  const showToast = useCallback((t: Toast) => {
    setToast(t);
    hideToastIn(t.actions ? 8000 : t.kind === 'error' ? 6000 : Math.min(6000, Math.max(2200, 1000 + t.text.length * 60)));
  }, []);

  /** Settles once the autosaved work has been read back (or there is none). */
  const restored = useRef(deferred());
  /** Writes pending edits now; false when they could not be saved. */
  const flushSave = useRef<() => Promise<boolean>>(async () => false);
  /** The language is fixed per page load (core/lang.ts): save the work, then reload. */
  const switchLang = async (next: Lang) => {
    if (next === lang || !(await flushSave.current())) return; // a failed save already shows its own toast
    prefs.set('lang', next);
    const url = new URL(location.href);
    if (!url.searchParams.has('lang')) return location.reload();
    url.searchParams.delete('lang');
    location.replace(url);
  };

  // editor lifecycle
  useEffect(() => {
    const style: Style = prefs.get('style', { color: '#e5484d', strokeWidth: 4, numbered: true });
    const e = new Editor(canvasEl.current!, style);
    e.onToast = showToast;
    e.onCreated = (sid) => setFocusIns({ sid, n: Date.now() });
    e.setDpr(normalizeDpr(prefs.get('dpr', 1)), false);
    // autosave: debounced, flushed when the page is hidden/closed; failures are surfaced once
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    let dirty = false;
    let failed = false;
    let toldMoved = false;
    let ready = false; // never overwrite the saved doc before it has been restored
    let saving: Promise<void> = Promise.resolve();
    const save = () => (saving = saving.then(write));
    const write = async () => {
      clearTimeout(saveTimer);
      if (!dirty || !ready) return;
      dirty = false;
      try {
        const moved = await saveDoc(e.serialize());
        if (moved && !toldMoved) {
          toldMoved = true;
          showToast({ text: tr('다른 창에서 저장한 작업을 최근 작업에 보관했습니다', 'Work saved from another window was moved to Recent work') });
        }
        if (failed) showToast({ text: tr('자동 저장이 다시 동작합니다', 'Autosave is working again'), kind: 'ok' });
        failed = false;
        setSaveError(null);
        void requestPersist();
      } catch (err) {
        dirty = true;
        const msg = await describeSaveError(err);
        setSaveError(msg);
        if (!failed)
          showToast({
            text: tr(`자동 저장 실패 — ${msg}. 프로젝트 파일로 저장해 두세요`, `Autosave failed: ${msg}. Please save your work as a project file`),
            kind: 'error',
            actions: [{ label: tr('프로젝트 파일 저장', 'Save project file'), run: () => void exportProject(e) }],
          });
        failed = true;
      }
    };
    flushSave.current = async () => {
      e.commit();
      await save();
      return !dirty;
    };
    e.onCommit = () => {
      dirty = true;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => void save(), 400);
    };
    const flush = () => {
      e.flush(); // text typed in the last moments is not committed yet
      if (dirty && ready) void saveOnExit(e.serialize()).catch(() => {});
      void save();
    };
    // only while autosave is failing: closing now would lose the work, so let the browser ask first
    const confirmLeave = (ev: BeforeUnloadEvent) => {
      if (failed && dirty) ev.preventDefault();
    };
    window.addEventListener('beforeunload', confirmLeave);
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    let stageTop: number | null = null;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const top = entry.target.getBoundingClientRect().top;
      e.resize(Math.floor(width), Math.floor(height), stageTop === null ? 0 : top - stageTop);
      stageTop = top;
    });
    ro.observe(stageEl.current!);
    void loadDoc()
      .then(async (doc) => {
        if (doc && ('pages' in doc || 'objects' in doc)) {
          try {
            const lost = await e.hydrate(doc);
            dirty = false; // just read from disk: opening a second window must not count as an edit
            if (lost) {
              await idbSet(`doc.broken.${Date.now()}`, doc).catch(() => {});
              showToast({ text: tr(`자동 저장본에서 이미지 ${lost}장을 읽지 못했습니다. 표시와 지시는 복원했습니다`, `${count(lost, 'image')} in the autosaved work could not be read. The marks and instructions were restored`), kind: 'warn' });
            }
          } catch {
            // keep the unreadable copy aside instead of overwriting it with an empty document
            await idbSet(`doc.broken.${Date.now()}`, doc).catch(() => {});
            showToast({ text: tr('자동 저장본 일부를 읽지 못해 따로 보관했습니다. 새로 시작합니다', 'Part of the autosaved work could not be read, so it was set aside. Starting empty'), kind: 'warn' });
            e.clearAll();
          }
        }
      })
      .catch(() => showToast({ text: tr('자동 저장소를 열 수 없습니다 (사생활 보호 모드 등). 프로젝트 파일 저장을 사용하세요', 'Autosave storage is not available (private browsing?). Please use Save project file'), kind: 'warn' }))
      .finally(() => {
        ready = true;
        restored.current.done();
        if (dirty) void save();
      });
    setEd(e);
    (window as unknown as { snapprompt: Editor }).snapprompt = e; // debugging & e2e
    return () => {
      ro.disconnect();
      clearTimeout(saveTimer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', confirmLeave);
      e.dispose();
    };
  }, [showToast]);

  const noop = useCallback(() => () => {}, []);
  const state = useSyncExternalStore(ed?.subscribe ?? noop, () => ed?.getState() ?? null);

  // persist prefs
  useEffect(() => {
    if (state) prefs.set('style', state.style);
  }, [state?.style]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state) prefs.set('dpr', state.dpr);
  }, [state?.dpr]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => prefs.set(copyKey, copyPrefs), [copyKey, copyPrefs]);
  useEffect(() => prefs.set('panelOpen', panelOpen), [panelOpen]);
  useEffect(() => prefs.set('panelW', panelW), [panelW]);
  useEffect(() => {
    prefs.set('theme', theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const [compare, setCompare] = useState(false);
  const [clipWatch, setClipWatch] = useState(() => prefs.get('clipWatch', false));
  useEffect(() => prefs.set('clipWatch', clipWatch), [clipWatch]);

  /** Adds a screenshot as a page; the first one fills the empty page. Returns true when a new page was added next to existing work. */
  const sampleId = useRef<string | null>(null);
  const startSample = () => {
    if (!ed) return;
    restored.current.promise
      .then(() => loadSample(ed))
      .then((id) => (sampleId.current = id))
      .catch((err) => showToast({ text: String((err as Error).message), kind: 'error' }));
  };

  /** "새 작업": the current work goes to the recent list (the example is just dropped), then the editor starts empty. */
  const newWork = async () => {
    if (!ed) return;
    const isSample = !!sampleId.current && ed.allPages().some((p) => p.image?.id === sampleId.current);
    let kept: string | null = null;
    if (!isSample) {
      try {
        kept = await archiveCurrent(ed);
      } catch {
        // storage unavailable: fall back to plain clearing, which undo can still bring back
      }
    }
    ed.clearAll();
    setCopiedRev(null);
    showToast(
      kept
        ? { text: tr('새로 시작합니다. 이전 작업은 최근 작업에 보관했습니다', 'Started new work. The previous one is in Recent work'), actions: [{ label: tr('다시 열기', 'Reopen'), run: () => void openRecent(ed, kept!) }] }
        : { text: tr('비웠습니다', 'Cleared'), actions: [{ label: tr('실행 취소', 'Undo'), run: () => void ed.undo() }] },
    );
  };

  const loadFile = useCallback(
    async (f: Blob) => {
      if (!ed || !f.type.startsWith('image/')) return false;
      await restored.current.promise; // pasted right after opening: restoring the saved work would replace it
      // the first real screenshot takes the place of the example instead of becoming image 2
      const { pages } = ed.getState();
      if (sampleId.current && pages.length === 1 && ed.currentImage?.id === sampleId.current) {
        ed.clearAll();
        setCopiedRev(null);
      }
      const before = ed.getState().pages.length;
      const hadImage = !!ed.getState().image;
      try {
        await ed.addImage(f);
      } catch (err) {
        showToast({ text: String((err as Error).message), kind: 'error' });
        return false;
      }
      const n = ed.getState().pages.length;
      if (n > 1 && (hadImage || n > before)) {
        showToast({
          text: tr(`이미지 ${ed.getState().pageIndex + 1} 추가됨 (번호 이어짐)`, `Image ${ed.getState().pageIndex + 1} added (numbers continue)`),
          actions: [
            // typical loop: AI applied the fixes → new capture → check against the marked-up one
            { label: tr('이전과 비교', 'Compare with previous'), run: () => setCompare(true) },
            { label: tr('실행 취소', 'Undo'), run: () => void ed.undo() },
          ],
        });
      }
      return true;
    },
    [ed, showToast],
  );

  // PWA: files opened with the installed app, and opt-in clipboard import on focus
  useEffect(() => {
    if (!ed) return;
    onLaunchFiles((files) => {
      void (async () => {
        for (const f of files) await loadFile(f);
      })();
    });
  }, [ed, loadFile]);
  // desktop app (tray + global shortcut): captures go straight in, no clipboard involved
  useEffect(() => {
    if (!ed) return;
    return onDesktopCapture(
      (png, crop) =>
        void loadFile(png).then((ok) => {
          if (!ok || !crop) return;
          // full-screen capture → pick the region right away (Esc keeps the whole screen)
          ed.setTool('crop');
          showToast({ text: tr('필요한 영역을 드래그한 뒤 Enter (전체를 쓰려면 Esc)', 'Drag the area you need, then press Enter (Esc keeps the whole screen)') });
        }),
      (msg) => showToast({ text: tr(`캡처 실패: ${msg}`, `Capture failed: ${msg}`), kind: 'error' }),
    );
  }, [ed, loadFile, showToast]);
  useEffect(() => {
    if (!ed || !clipWatch) return;
    return watchClipboardOnFocus(
      (blob) => void loadFile(blob),
      () => {
        setClipWatch(false);
        showToast({ text: tr('클립보드 읽기 권한이 없어 자동 가져오기를 껐습니다', 'No permission to read the clipboard, so automatic import was turned off'), kind: 'warn' });
      },
    );
  }, [ed, clipWatch, loadFile, showToast]);

  const sendAgentDock = useCallback(
    async (force = false) => {
      if (!ed || !adLink || adInFlight.current) return;
      const rev = ed.getState().revision;
      if (!force && (adSentRev === rev || adUnconfirmedRev.current === rev)) {
        const unsure = adSentRev !== rev;
        showToast({
          text: unsure
            ? tr('이 내용은 이미 보냈지만 확인 응답이 없었습니다. 다시 보내면 AgentDock 대기열에 중복될 수 있습니다', 'This was already sent, but AgentDock did not confirm. Sending again may duplicate it in the queue')
            : tr('이 내용은 이미 AgentDock에 보냈습니다', 'This was already sent to AgentDock'),
          kind: unsure ? 'warn' : undefined,
          actions: [{ label: tr('다시 보내기', 'Send again'), run: () => void sendAgentDock(true) }],
        });
        return;
      }
      adInFlight.current = true;
      setAdBusy(true);
      showToast({ text: tr('AgentDock으로 보내는 중…', 'Sending to AgentDock…') });
      try {
        const r = await sendToAgentDock(ed, adLink, copyPrefs.target === 'claudecode' ? 'other' : copyPrefs.target, copyMode, () => {
          setAdSentRev(rev);
          adUnconfirmedRev.current = null;
          showToast({ text: tr('AgentDock이 늦게 확인했습니다 — 대기열에 추가됨', 'AgentDock confirmed late. Added to the queue'), kind: 'ok' });
        });
        adUnconfirmedRev.current = null;
        if (r.kind === 'acked') {
          setAdSentRev(rev);
          showToast({ text: tr('AgentDock 대기열에 추가됨 — AI에 자동 전송하지 않습니다', 'Added to the AgentDock queue. Nothing is sent to an AI automatically'), kind: 'ok' });
        } else if (r.kind === 'no-ack') {
          adUnconfirmedRev.current = rev;
          showToast({
            text: tr('AgentDock 확인 응답이 없습니다. 패널에 "대기열에 추가" 안내가 보이는지 확인하세요 (확인 응답을 보내지 않는 버전일 수 있음)', 'AgentDock did not confirm. Check whether its panel says the prompt was added to the queue (some versions do not confirm)'),
            kind: 'warn',
            actions: [{ label: tr('대신 복사', 'Copy instead'), run: () => void copyAllRef.current() }],
          });
        } else if (r.kind === 'refused') {
          showToast({ text: tr(`AgentDock이 받지 않았습니다: ${r.text}`, `AgentDock did not accept it: ${r.text}`), kind: 'error' });
        } else {
          showToast({ text: r.text, kind: 'error' });
        }
      } catch (err) {
        showToast({ text: tr(`보내기 실패: ${(err as Error).message}`, `Sending failed: ${(err as Error).message}`), kind: 'error' });
      } finally {
        adInFlight.current = false;
        setAdBusy(false);
      }
    },
    [ed, adLink, adSentRev, copyPrefs.target, copyMode, showToast],
  );
  const copyAllRef = useRef<() => Promise<void>>(async () => {});

  const copyAll = useCallback(async () => {
    if (!ed) return;
    ed.flush(); // typing still pending would count as an edit after this copy
    const rev = ed.getState().revision;
    // also continues a step-by-step copy started from a notice while another mode is chosen
    const mode = getSequence()?.rev === rev ? 'sequence' : copyMode;
    setCopiedRev(null);
    const blank = blankMarks(ed.allPages().map((p) => p.page.instructions));
    const report = (t: Toast) => {
      if (t.kind !== 'ok' || mode === 'image' || !blank.length) return showToast(t);
      const { page, sid } = blank[0];
      const nums = blank.map((b) => b.n).join(', ');
      showToast({
        ...t,
        text: `${t.text} · ${tr(`${nums}번은 지시가 비어 있음`, `No instruction written for ${nums}`)}`,
        actions: [
          {
            label: tr('지시 입력', 'Write it'),
            run: () => {
              setPanelOpen(true);
              void ed.switchPage(page).then(() => setFocusIns({ sid, n: Date.now() }));
            },
          },
        ],
      });
    };
    // step-by-step notices already say to paste
    const hint = mode === 'sequence' && copyPrefs.target !== 'claudecode' ? undefined : pasteHint(copyPrefs.target, /Windows/.test(navigator.userAgent), matchMedia('(hover: none) and (pointer: coarse)').matches);
    if (await copy(ed, mode, report, hint)) setCopiedRev(rev);
  }, [ed, copyMode, showToast, copyPrefs.target]);
  copyAllRef.current = copyAll;

  // paste / drop
  useEffect(() => {
    if (!ed) return;
    const onPaste = (e: ClipboardEvent) => {
      if (dialogOpen()) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      // drawing a mark leaves the cursor in its instruction, so the next screenshot is often pasted there; copied text (which may carry a picture) stays text
      if (isTyping(e.target) && (!file || e.clipboardData?.types.includes('text/plain'))) return;
      if (!file) {
        showToast({
          text: isDesktop()
            ? tr('클립보드에 이미지가 없습니다. 먼저 화면을 캡처하세요', 'There is no image in the clipboard. Take a screenshot first')
            : isMac
              ? tr('클립보드에 이미지가 없습니다. ⌘+Ctrl+Shift+4로 캡처한 뒤 붙여넣으세요', 'There is no image in the clipboard. Capture with ⌘+Ctrl+Shift+4, then paste')
              : tr('클립보드에 이미지가 없습니다. 화면을 캡처한 뒤 붙여넣으세요 (Windows는 Win+Shift+S)', 'There is no image in the clipboard. Take a screenshot, then paste (Win+Shift+S on Windows)'),
          kind: 'warn',
        });
        return;
      }
      e.preventDefault();
      void loadFile(file);
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault(); // any file: the browser would open it in place of the editor
      const fs = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/'));
      if (!fs.length) return showToast({ text: tr('이미지 파일만 끌어다 놓을 수 있습니다. 프로젝트 파일은 메뉴에서 여세요', 'Only image files can be dropped here. Open project files from the menu'), kind: 'warn' });
      void (async () => {
        for (const f of fs) await loadFile(f);
      })();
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
    // a control reached with Tab reacts to Space/Enter itself; after a mouse click those keys still belong to the canvas
    let byPointer = false;
    const pointer = () => (byPointer = true);
    const onControl = (e: KeyboardEvent) => !byPointer && e.target instanceof HTMLElement && !!e.target.closest('button, a, summary');
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Tab') byPointer = false;
      if (dialogOpen()) return; // the canvas behind a dialog must not change
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'Enter' && !mod && ed.getState().tool === 'crop' && ed.getState().crop && !isTyping(e.target) && !onControl(e)) {
        e.preventDefault();
        void ed.applyCrop();
        return;
      }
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
      } else if (e.key === 'Enter' && e.target === stageEl.current) {
        e.preventDefault();
        if (ed.getState().tool === 'select') ed.selectNext(e.shiftKey ? -1 : 1);
        else ed.addAtCenter();
      } else if (e.key === ' ' && !onControl(e)) {
        if (!e.repeat) ed.setSpace(true);
        e.preventDefault();
      } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const at = ed.getState().pageIndex;
        const to = at + (e.key === 'ArrowLeft' ? -1 : 1);
        void (e.shiftKey ? ed.movePage(at, to) : ed.switchPage(to));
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
        setHelp(true);
      } else if (e.key === '\\') {
        setPanelOpen((o) => !o);
      } else if (TOOL_KEYS[k] && !e.shiftKey && !e.altKey) {
        ed.setTool(TOOL_KEYS[k]);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') ed.setSpace(false);
    };
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('pointerdown', pointer, true);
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
          onOpen={loadFile}
          theme={theme}
          setTheme={setTheme}
          onLang={(l) => void switchLang(l)}
          onHelp={() => setHelp(true)}
          panelOpen={panelOpen}
          togglePanel={() => setPanelOpen((o) => !o)}
          toast={showToast}
          clipWatch={clipWatch}
          setClipWatch={setClipWatch}
          onNewWork={() => void newWork()}
          onRecent={() => setRecent(true)}
        />
      )}
      <div className="main">
        {ed && state && state.image && <PageStrip ed={ed} state={state} onCompare={() => setCompare(true)} toast={showToast} />}
        <div
          className="stage"
          ref={stageEl}
          data-testid="stage"
          tabIndex={0}
          role="application"
          aria-label={state?.image ? tr(`편집 화면, 이미지 ${state.image.width}×${state.image.height}`, `Canvas, image ${state.image.width}×${state.image.height}`) : tr('편집 화면, 이미지 없음', 'Canvas, no image')}
          aria-describedby="stage-keys"
        >
          <span id="stage-keys" hidden>
            {tr('도구를 고르고 Enter를 누르면 화면 가운데에 표시를 추가합니다. 선택 도구에서는 Enter로 다음 표시를 고르고 방향키로 옮깁니다.', 'Pick a tool and press Enter to add a mark at the center. With the Select tool, Enter picks the next mark and the arrow keys move it.')}
          </span>
          <canvas ref={canvasEl} />
          {ed && state && <PropsBar ed={ed} state={state} toast={showToast} />}
          {state && !state.image && (
            <div className="empty">
              <div className="muted intro">{tr('스크린샷에 표시하고 고칠 점을 적어 AI 채팅에 한 번에 붙여넣기', 'Mark up a screenshot, write what to change, and paste it all into your AI chat')}</div>
              <div className="by-touch">
                <button className="link" onClick={() => document.getElementById('file-input')?.click()}>
                  {tr('스크린샷 고르기', 'Choose a screenshot')}
                </button>
              </div>
              <div className="by-mouse">
                <kbd>{keys('Ctrl')}</kbd>+<kbd>V</kbd> {tr('스크린샷 붙여넣기', 'to paste a screenshot')}
              </div>
              {isDesktop() && (
                <EmptyCapture />
              )}
              <div className="muted by-mouse">
                {tr('또는 이미지를 끌어다 놓거나', 'or drop an image here, or')}{' '}
                <button className="link" onClick={() => document.getElementById('file-input')?.click()}>
                  {tr('파일 열기', 'open a file')}
                </button>
              </div>
              <div className="muted">
                <button className="link" onClick={startSample}>
                  {tr('예시로 해보기', 'Try an example')}
                </button>
                {' · '}
                <button className="link" onClick={() => setRecent(true)} data-testid="empty-recent">
                  {tr('최근 작업', 'Recent work')}
                </button>
              </div>
            </div>
          )}
        </div>
        {ed && state && panelOpen && <Panel ed={ed} state={state} width={panelW} setWidth={setPanelW} focusReq={focusIns} toast={showToast} />}
      </div>
      {ed && state && (
        <BottomBar
          ed={ed}
          state={state}
          prefs={copyPrefs}
          setPrefs={(p) => {
            setCopyPrefs(p);
            resetSequence();
          }}
          onCopy={() => void copyAll()}
          copied={copiedRev === null ? null : copiedRev === state.revision ? 'fresh' : 'stale'}
          sequence={sequence?.rev === state.revision ? sequence : null}
          toast={showToast}
          saveError={saveError}
          agentDock={
            adLink
              ? {
                  project: adLink.project,
                  state: adBusy ? 'busy' : adSentRev === null ? 'idle' : adSentRev === state.revision ? 'sent' : 'stale',
                  onSend: () => void sendAgentDock(),
                }
              : null
          }
        />
      )}
      {/* always present: screen readers only announce changes inside an existing live region */}
      <div role="status">
        {toast && (
          <div
            className={`toast ${toast.kind ?? ''}`}
            // stays while it is being read or its button is being reached, by pointer or by keyboard
            onPointerEnter={() => clearTimeout(toastTimer.current)}
            onPointerLeave={() => hideToastIn(2200)}
            onFocus={() => clearTimeout(toastTimer.current)}
            onBlur={() => hideToastIn(2200)}
          >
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
      </div>
      <div aria-live="polite" className="sr-only">
        {state && describeSelection(state)}
      </div>
      {help && <Help onClose={() => setHelp(false)} />}
      {ed && recent && <RecentDialog ed={ed} onClose={() => setRecent(false)} toast={showToast} />}
      {compare && ed && state && state.pages.length > 1 && (() => {
        const cur = state.pageIndex;
        const prev = cur > 0 ? cur - 1 : 1;
        const a = ed.pageImage(Math.min(cur, prev));
        const b = ed.pageImage(Math.max(cur, prev));
        if (!a || !b) return null;
        return (
          <Compare
            before={a.el}
            after={b.el}
            beforeLabel={`${tr('이미지', 'Image')} ${Math.min(cur, prev) + 1}`}
            afterLabel={`${tr('이미지', 'Image')} ${Math.max(cur, prev) + 1}`}
            onClose={() => setCompare(false)}
          />
        );
      })()}
    </div>
  );
}
