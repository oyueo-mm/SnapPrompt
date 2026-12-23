import { tr } from '../core/lang';
import { toHtml } from '../core/instructions';

export type ClipResult = { ok: true; wrote: string[] } | { ok: false; reason: string };

export function explain(err: unknown): string {
  const e = err as DOMException;
  if (!window.isSecureContext) return tr('HTTPS가 아닌 환경에서는 클립보드 쓰기가 차단됩니다.', 'The browser blocks clipboard writing without HTTPS.');
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return tr('이 브라우저는 이미지 클립보드 쓰기를 지원하지 않습니다.', 'This browser does not support copying images.');
  if (e?.name === 'NotAllowedError') return tr('브라우저가 클립보드 접근을 거부했습니다. 페이지를 클릭해 포커스를 준 뒤 다시 시도하세요.', 'The browser refused clipboard access. Click the page to focus it, then try again.');
  if (e?.name === 'DataError') return tr('브라우저가 이 형식 조합을 거부했습니다. 이미지·텍스트를 따로 복사하세요.', 'The browser refused this combination of formats. Copy the image and the text separately.');
  return `${e?.name ?? 'Error'}: ${e?.message ?? String(err)}`;
}

/**
 * Must be called synchronously inside the user gesture. PNG is passed as a promise so the
 * gesture is not lost while encoding (Safari requirement).
 * Success here only means the browser accepted the write — not that a target app will paste both.
 */
export async function writeClipboard(parts: { png?: Promise<Blob>; text?: string }): Promise<ClipResult> {
  try {
    if (!navigator.clipboard) throw new Error('clipboard unavailable');
    const items: Record<string, Promise<Blob> | Blob> = {};
    if (parts.png) items['image/png'] = parts.png;
    if (parts.text) {
      items['text/plain'] = new Blob([parts.text], { type: 'text/plain' });
      items['text/html'] = new Blob([toHtml(parts.text)], { type: 'text/html' });
    }
    if (!parts.png && parts.text) {
      await navigator.clipboard.writeText(parts.text);
      return { ok: true, wrote: ['text/plain'] };
    }
    await navigator.clipboard.write([new ClipboardItem(items)]);
    return { ok: true, wrote: Object.keys(items) };
  } catch (err) {
    return { ok: false, reason: explain(err) };
  }
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
