import { toMarkdown } from '../core/instructions';
import type { CopyMode } from '../core/types';
import type { Editor, Toast } from '../engine/editor';
import { download, writeClipboard } from '../export/clipboard';
import { composite, toBlob } from '../export/composite';

export const COPY_MODES: { id: CopyMode; label: string; hint: string }[] = [
  { id: 'both', label: '이미지+텍스트', hint: '한 번의 붙여넣기로 이미지와 지시문 (ChatGPT는 텍스트만 받음)' },
  { id: 'composite', label: '합성 이미지', hint: '지시문을 이미지 아래에 그려 넣은 한 장의 이미지' },
  { id: 'sequence', label: '연속 복사', hint: '1회: 이미지, 붙여넣은 뒤 2회: 텍스트' },
  { id: 'image', label: '이미지만', hint: '주석이 그려진 이미지' },
  { id: 'text', label: '텍스트만', hint: '번호별 Markdown 지시문' },
];

export function promptText(ed: Editor) {
  const s = ed.getState();
  return toMarkdown(s.instructions, { imageCount: s.image ? 1 : 0, hasMeasurements: s.hasMeasurements });
}

let seqNext: 'image' | 'text' = 'image';
let seqTimer: ReturnType<typeof setTimeout> | undefined;

const fallbacks = (ed: Editor, toast: (t: Toast) => void): Toast['actions'] => [
  { label: '이미지만', run: () => void copy(ed, 'image', toast) },
  { label: '텍스트만', run: () => void copy(ed, 'text', toast) },
  { label: 'PNG 저장', run: () => void savePng(ed, toast) },
];

/** Must be invoked directly from a click/keydown handler (clipboard needs the user gesture). */
export async function copy(ed: Editor, mode: CopyMode, toast: (t: Toast) => void): Promise<boolean> {
  const text = promptText(ed);
  const full = ed.getState().image ? ed.renderFull() : null;
  if (!full && !text) {
    toast({ text: '복사할 이미지나 지시사항이 없습니다', kind: 'warn' });
    return false;
  }

  let parts: { png?: Promise<Blob>; text?: string };
  let label: string;
  if (mode === 'sequence') {
    if (seqNext === 'text' && text) {
      parts = { text };
      label = '② 텍스트 복사됨 — 이어서 붙여넣으세요';
      seqNext = 'image';
    } else {
      parts = full ? { png: toBlob(full) } : { text };
      label = full && text ? '① 이미지 복사됨 — 붙여넣은 뒤 다시 누르면 텍스트' : '복사됨';
      seqNext = full && text ? 'text' : 'image';
      clearTimeout(seqTimer);
      seqTimer = setTimeout(() => (seqNext = 'image'), 120_000);
    }
  } else if (mode === 'composite') {
    if (full) parts = { png: toBlob(text ? composite(full, ed.getState().instructions) : full) };
    else parts = { text };
    label = '합성 이미지 복사됨';
  } else if (mode === 'image') {
    if (!full) {
      toast({ text: '이미지가 없습니다', kind: 'warn' });
      return false;
    }
    parts = { png: toBlob(full) };
    label = '이미지 복사됨';
  } else if (mode === 'text') {
    if (!text) {
      toast({ text: '지시사항이 없습니다', kind: 'warn' });
      return false;
    }
    parts = { text };
    label = '지시문 복사됨';
  } else {
    parts = { png: full ? toBlob(full) : undefined, text: text || undefined };
    label = full && text ? '이미지+지시문을 클립보드에 기록함' : full ? '이미지 복사됨' : '지시문 복사됨';
  }

  const pending = writeClipboard(parts);
  toast({ text: '복사 중…' });
  const r = await pending;
  if (r.ok) toast({ text: label, kind: 'ok' });
  else toast({ text: `복사 실패 — 클립보드에는 이전 내용이 남아 있습니다. ${r.reason}`, kind: 'error', actions: fallbacks(ed, toast) });
  return r.ok;
}

export async function copyOriginal(ed: Editor, toast: (t: Toast) => void) {
  const img = ed.currentImage;
  if (!img) return;
  const png = img.blob.type === 'image/png' ? Promise.resolve(img.blob) : toPng(img.el);
  const r = await writeClipboard({ png });
  toast(r.ok ? { text: '원본 이미지 복사됨', kind: 'ok' } : { text: `복사 실패: ${r.reason}`, kind: 'error' });
}

function toPng(el: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = el.naturalWidth;
  c.height = el.naturalHeight;
  c.getContext('2d')!.drawImage(el, 0, 0);
  return toBlob(c);
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');

export async function savePng(ed: Editor, toast: (t: Toast) => void, withText = false) {
  const full = ed.renderFull();
  if (!full) return toast({ text: '이미지가 없습니다', kind: 'warn' });
  const out = withText && ed.getState().instructions.length ? composite(full, ed.getState().instructions) : full;
  download(await toBlob(out), `snapprompt-${stamp()}.png`);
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
    version: 1,
    image: d.image ? { id: d.image.id, dataUrl: await blobToDataUrl(d.image.blob) } : null,
    objects: JSON.parse(d.objects),
    instructions: d.instructions,
  };
  download(new Blob([JSON.stringify(file)], { type: 'application/json' }), `snapprompt-${stamp()}.snapprompt.json`);
}

export async function importProject(ed: Editor, f: File) {
  const data = JSON.parse(await f.text());
  if (data?.app !== 'snapprompt') throw new Error('SnapPrompt 프로젝트 파일이 아닙니다');
  const image = data.image ? { id: data.image.id, blob: await (await fetch(data.image.dataUrl)).blob() } : null;
  await ed.hydrate({ image, objects: JSON.stringify(data.objects ?? []), instructions: data.instructions ?? [] });
}
