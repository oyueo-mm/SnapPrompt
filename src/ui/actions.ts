import { tr } from '../core/lang';
import { COMPOSITE_POSITION_NOTE, guideLines, itemText, pending, toMarkdownPages } from '../core/instructions';
import type { CopyMode } from '../core/types';
import type { Editor, LegacyDoc, SavedDoc, Toast } from '../engine/editor';
import { archiveCurrent } from '../storage/recent';
import { download, writeClipboard } from '../export/clipboard';
import { composite, stack, toBlob } from '../export/composite';
import { CanvasTooLarge, canvasFits, stackSize } from '../core/layout';
import { getHeader, getPromptExtras } from './HeaderDialog';
import { copyPngFile } from '../pwa/desktop';

export const COPY_MODES: { id: CopyMode; label: string; hint: string }[] = [
  { id: 'both', label: tr('이미지+텍스트', 'Image + text'), hint: tr('한 번의 붙여넣기로 이미지와 지시문 (ChatGPT는 텍스트만 받음)', 'Image and instructions in one paste (ChatGPT only takes the text)') },
  { id: 'composite', label: tr('합성 이미지', 'Combined image'), hint: tr('지시문을 이미지 아래에 그려 넣은 한 장의 이미지', 'One image with the instructions drawn below the screenshot') },
  { id: 'sequence', label: tr('연속 복사', 'Step by step'), hint: tr('누를 때마다 이미지(여러 장이면 한 장씩) → 지시문 순서로 복사', 'Each press copies the next part: every image one by one, then the instructions') },
  { id: 'image', label: tr('이미지만', 'Image only'), hint: tr('주석이 그려진 이미지', 'The image with your marks') },
  { id: 'text', label: tr('텍스트만', 'Text only'), hint: tr('번호별 Markdown 지시문', 'Numbered instructions as Markdown') },
];

const redactionsIn = (objects: string) => objects.split('"role":"redact"').length - 1;

export function promptText(ed: Editor) {
  const pages = ed.allPages();
  const imageCount = pages.filter((p) => p.image).length;
  const extras = getPromptExtras();
  return toMarkdownPages(
    pages.map((p) => p.page.instructions),
    {
      imageCount,
      hasMeasurements: ed.getState().hasMeasurements,
      header: getHeader(),
      dpr: ed.getState().dpr,
      marks: extras.positions ? pages.map((p) => (p.image ? p.page.marks : undefined)) : undefined,
      guide: extras.guide ? { redactions: pages.reduce((n, p) => n + (p.image ? redactionsIn(p.page.objects) : 0), 0) } : undefined,
    },
  );
}

/** What the composite image prints below the screenshots: the same items and notes as the copied text. */
export function compositeText(ed: Editor): { items: string[]; notes: string[] } {
  const pages = ed.allPages();
  const extras = getPromptExtras();
  const imageCount = pages.filter((p) => p.image).length;
  // stacked screenshots share one list, so each position names its screenshot
  let imageNo = 0;
  let positioned = false;
  const items = pages.flatMap((p) => {
    if (p.image) imageNo++;
    return pending(p.page.instructions).map((ins) => {
      const box = extras.positions && p.image && ins.objectId ? p.page.marks?.[ins.objectId] : undefined;
      if (box) positioned = true;
      return itemText(ins, box, box && imageCount > 1 ? imageNo : undefined);
    });
  });
  const notes = [
    ...(positioned ? [COMPOSITE_POSITION_NOTE] : []),
    ...(extras.guide && items.length ? guideLines(imageCount, pages.reduce((n, p) => n + (p.image ? redactionsIn(p.page.objects) : 0), 0)) : []),
  ];
  return { items, notes };
}

/** Annotated screenshots at original resolution, stacked when there are several. */
async function imageBlob(ed: Editor, withText: boolean): Promise<Blob> {
  const pages = await ed.renderAllPages();
  if (!pages.length) throw new Error(tr('이미지가 없습니다', 'There is no image'));
  const img = stack(pages);
  const t = compositeText(ed);
  return toBlob(withText && t.items.length ? composite(img, t.items, t.notes) : img);
}

/** Step-by-step copy under way: `step` parts of `steps` are copied. Starts over when the content (`rev`) changes, or after 2 minutes. */
export interface Sequence {
  step: number;
  steps: number;
  rev: number;
}
let seq: Sequence | null = null;
let seqTimer: ReturnType<typeof setTimeout> | undefined;
const seqListeners = new Set<() => void>();
const setSequence = (next: Sequence | null) => {
  clearTimeout(seqTimer);
  if (next) seqTimer = setTimeout(() => setSequence(null), 120_000);
  seq = next;
  seqListeners.forEach((f) => f());
};
export const getSequence = () => seq;
export const resetSequence = () => setSequence(null);
export const onSequence = (f: () => void) => {
  seqListeners.add(f);
  return () => void seqListeners.delete(f);
};

const fallbacks = (ed: Editor, toast: (t: Toast) => void): Toast['actions'] => [
  { label: tr('이미지만', 'Image only'), run: () => void copy(ed, 'image', toast) },
  { label: tr('텍스트만', 'Text only'), run: () => void copy(ed, 'text', toast) },
  { label: tr('PNG 저장', 'Save PNG'), run: () => void savePng(ed, toast) },
];

/** Stacked screenshots longer than 3:1 (e.g. a 1200×6000 scroll capture). */
const tooLong = (sizes: { width: number; height: number }[]) => {
  const s = stackSize(sizes);
  return Math.max(s.width, s.height) > 3 * Math.min(s.width, s.height);
};

/** Must be invoked directly from a click/keydown handler (clipboard needs the user gesture). */
export async function copy(ed: Editor, mode: CopyMode, toast: (t: Toast) => void, hint?: string): Promise<boolean> {
  const text = promptText(ed);
  const pages = ed
    .allPages()
    .map((p, index) => ({ ...p, index }))
    .filter((p) => p.image);
  const hasImage = pages.length > 0;
  const warn = (t: string) => {
    toast({ text: t, kind: 'warn' });
    return false;
  };
  if (!hasImage && !text) return warn(tr('복사할 이미지나 지시사항이 없습니다', 'There is no image or instruction to copy'));
  const many = pages.length > 1;
  if (many && mode !== 'sequence' && mode !== 'text' && hasImage) {
    const sz = stackSize(pages.map((p) => p.image!));
    if (!canvasFits(sz.width, sz.height)) {
      toast({
        text: tr(`이미지 ${pages.length}장을 한 장으로 결합하면 ${sz.width}×${sz.height}로 브라우저 한도를 넘습니다. 연속 복사로 원본 해상도를 유지하세요`, `Combining ${pages.length} images would make ${sz.width}×${sz.height}, over the browser limit. Use step-by-step copy to keep the original resolution`),
        kind: 'error',
        actions: [{ label: tr('연속 복사', 'Step by step'), run: () => void copy(ed, 'sequence', toast) }],
      });
      return false;
    }
  }

  let parts: { png?: Promise<Blob>; text?: string };
  let label: string;
  let after: Sequence | null = null;
  if (mode === 'sequence') {
    const steps = pages.length + (text ? 1 : 0);
    const rev = ed.getState().revision;
    const step = seq && seq.rev === rev && seq.steps === steps ? seq.step : 0;
    if (step < pages.length) {
      parts = { png: ed.renderPage(pages[step].index).then((c) => (c ? toBlob(c) : Promise.reject(new Error(tr('렌더링 실패', 'Rendering failed'))))) };
      label = tr(
        `${step + 1}/${steps} 이미지${many ? ` ${step + 1}` : ''} 복사됨 — 붙여넣은 뒤 다시 누르세요`,
        `${step + 1}/${steps} Image${many ? ` ${step + 1}` : ''} copied. Paste it, then press again`,
      );
    } else {
      parts = { text };
      label = tr(`${steps}/${steps} 지시문 복사됨 — 이어서 붙여넣으세요`, `${steps}/${steps} Instructions copied. Paste them next`);
    }
    if (step + 1 < steps) after = { step: step + 1, steps, rev };
    if (steps === 1) label = tr('복사됨', 'Copied');
  } else if (mode === 'composite') {
    parts = hasImage ? { png: imageBlob(ed, true) } : { text };
    label = hasImage ? tr(`합성 이미지 복사됨${many ? ` (${pages.length}장 결합)` : ''}`, `Combined image copied${many ? ` (${pages.length} images)` : ''}`) : tr('지시문 복사됨', 'Instructions copied');
  } else if (mode === 'image') {
    if (!hasImage) return warn(tr('이미지가 없습니다', 'There is no image'));
    parts = { png: imageBlob(ed, false) };
    label = many ? tr(`이미지 ${pages.length}장을 한 장으로 결합해 복사함`, `${pages.length} images copied as one`) : tr('이미지 복사됨', 'Image copied');
  } else if (mode === 'text') {
    if (!text) return warn(tr('지시사항이 없습니다', 'There are no instructions'));
    parts = { text };
    label = tr('지시문 복사됨', 'Instructions copied');
  } else {
    parts = { png: hasImage ? imageBlob(ed, false) : undefined, text: text || undefined };
    label = hasImage && text ? tr(`이미지${many ? ` ${pages.length}장(결합)` : ''}+지시문 복사됨`, `${many ? `${pages.length} images (as one)` : 'Image'} and instructions copied`) : hasImage ? tr('이미지 복사됨', 'Image copied') : tr('지시문 복사됨', 'Instructions copied');
  }

  const pending = writeClipboard(parts);
  toast({ text: tr('복사 중…', 'Copying…') });
  const r = await pending;
  if (r.ok && mode === 'sequence') setSequence(after); // a failed copy is tried again, not skipped
  if (r.ok && mode === 'composite' && hasImage && tooLong(pages.map((p) => p.image!))) {
    // AI chats shrink the whole picture by its long side, so a very long one loses detail; separate images keep it
    toast({
      text: tr(`${label} · 아주 긴 이미지라 AI가 줄여서 읽으면 글씨가 흐려질 수 있습니다. 연속 복사로 나눠 붙이면 더 정확합니다`, `${label} · This image is very long, so text may blur when the AI shrinks it. Pasting step by step is more accurate`),
      kind: 'warn',
      actions: [{ label: tr('연속 복사', 'Step by step'), run: () => void copy(ed, 'sequence', toast) }],
    });
  } else if (r.ok) toast({ text: hint && parts.png ? `${label} · ${hint}` : label, kind: 'ok' });
  else toast({ text: tr(`복사 실패 — 클립보드에는 이전 내용이 남아 있습니다. ${r.reason}`, `Copy failed. The clipboard still has its previous content. ${r.reason}`), kind: 'error', actions: fallbacks(ed, toast) });
  return r.ok;
}

export async function copyOriginal(ed: Editor, toast: (t: Toast) => void) {
  const img = ed.currentImage;
  if (!img) return;
  const png = img.blob.type === 'image/png' ? Promise.resolve(img.blob) : toPng(img.el);
  const r = await writeClipboard({ png });
  toast(r.ok ? { text: tr('원본 이미지 복사됨', 'Original image copied'), kind: 'ok' } : { text: tr(`복사 실패: ${r.reason}`, `Copy failed: ${r.reason}`), kind: 'error' });
}

function toPng(el: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = el.naturalWidth;
  c.height = el.naturalHeight;
  c.getContext('2d')!.drawImage(el, 0, 0);
  return toBlob(c);
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');

/** Windows app: annotated image as a file on the clipboard (path text for terminals); the prompt follows on request. */
export async function copyAsFile(ed: Editor, toast: (t: Toast) => void) {
  toast({ text: tr('파일로 복사 중…', 'Copying as a file…') });
  try {
    const path = await copyPngFile(await imageBlob(ed, false));
    const text = promptText(ed);
    toast({
      text: tr(`파일로 복사함 (탐색기·채팅엔 파일, 터미널엔 경로로 붙여넣기) · ${path.split(/[\\/]/).pop()}`, `Copied as a file (pastes as a file in Explorer and chats, as a path in a terminal) · ${path.split(/[\\/]/).pop()}`),
      kind: 'ok',
      actions: text ? [{ label: tr('이어서 지시문 복사', 'Now copy the instructions'), run: () => void copy(ed, 'text', toast) }] : undefined,
    });
  } catch (e) {
    toast({ text: `${tr('파일로 복사 실패', 'Copying as a file failed')}: ${e instanceof Error ? e.message : String(e)}`, kind: 'error', actions: fallbacks(ed, toast) });
  }
}

export async function savePng(ed: Editor, toast: (t: Toast) => void, withText = false) {
  try {
    download(await imageBlob(ed, withText), `snapprompt-${stamp()}.png`);
  } catch (e) {
    if (e instanceof CanvasTooLarge) {
      // too large to combine: save each screenshot separately at original resolution
      const pages = await ed.renderAllPages();
      for (const [i, c] of pages.entries()) download(await toBlob(c), `snapprompt-${stamp()}-${i + 1}.png`);
      toast({ text: tr(`결합 한도 초과 — 이미지 ${pages.length}장을 각각 저장했습니다`, `Too large to combine. Saved ${pages.length} images separately`), kind: 'warn' });
      return;
    }
    toast({ text: String((e as Error).message), kind: 'warn' });
  }
}

// ---------- project file (editable) ----------
const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export async function exportProject(ed: Editor) {
  const d = ed.serialize();
  const file = {
    app: 'snapprompt',
    version: 2,
    images: await Promise.all(d.images.map(async (im) => ({ id: im.id, dataUrl: await blobToDataUrl(im.blob) }))),
    pages: d.pages.map((p) => ({ ...p, objects: JSON.parse(p.objects) })),
    pageIndex: d.pageIndex,
  };
  download(new Blob([JSON.stringify(file)], { type: 'application/json' }), `snapprompt-${stamp()}.snapprompt.json`);
}

const fromDataUrl = async (u: string) => (await fetch(u)).blob();

export async function importProject(ed: Editor, f: File) {
  let data;
  try {
    data = JSON.parse(await f.text());
  } catch {
    /* not JSON: same message as below */
  }
  if (data?.app !== 'snapprompt') throw new Error(tr('SnapPrompt 프로젝트 파일이 아닙니다', 'This is not a SnapPrompt project file'));
  if (data.version === 2) {
    const images = await Promise.all((data.images ?? []).map(async (im: any) => ({ id: im.id, blob: await fromDataUrl(im.dataUrl) })));
    const pages = (data.pages ?? []).map((p: any) => ({ ...p, objects: JSON.stringify(p.objects ?? []) }));
    return replaceWork(ed, { version: 2, images, pages, pageIndex: data.pageIndex ?? 0 });
  } else {
    const image = data.image ? { id: data.image.id, blob: await fromDataUrl(data.image.dataUrl) } : null;
    return replaceWork(ed, { image, objects: JSON.stringify(data.objects ?? []), instructions: data.instructions ?? [] });
  }
}

/** Opening a file starts a new undo history, so the current work must be in the recent list first. */
async function replaceWork(ed: Editor, doc: SavedDoc | LegacyDoc): Promise<{ kept: boolean; lost: number }> {
  let kept: string | null;
  try {
    kept = await archiveCurrent(ed);
  } catch {
    throw new Error(tr('지금 작업을 최근 작업에 보관하지 못해 파일을 열지 않았습니다. 먼저 프로젝트 파일로 저장한 뒤 새 작업에서 여세요', 'The file was not opened because the current work could not be kept in Recent work. Save it as a project file, choose New work, then open the file'));
  }
  const lost = await ed.hydrate(doc);
  return { kept: !!kept, lost };
}
