import type { Instruction, Measurement } from './types';

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 12);

/** objectId -> display number (1-based). Derived from instruction order so reordering never breaks links. */
export function numberMap(list: Instruction[], offset = 0): Map<string, number> {
  const m = new Map<string, number>();
  list.forEach((ins, i) => {
    if (ins.objectId) m.set(ins.objectId, offset + i + 1);
  });
  return m;
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

/** Drop instructions whose object no longer exists (text-only ones are kept). */
export function prune(list: Instruction[], liveObjectIds: Set<string>): Instruction[] {
  const next = list.filter((i) => !i.objectId || liveObjectIds.has(i.objectId));
  return next.length === list.length ? list : next;
}

export function formatMeasurement(m: Measurement): string {
  const r = (n: number) => Math.round(n);
  return `거리 ${r(m.distance)}px (가로 ${r(Math.abs(m.dx))}px, 세로 ${r(Math.abs(m.dy))}px)`;
}

export interface PromptOptions {
  /** number of images included with the prompt */
  imageCount: number;
  hasMeasurements: boolean;
}

export function toMarkdown(list: Instruction[], opts: PromptOptions): string {
  return toMarkdownPages([list], opts);
}

/** Numbers continue across screenshots so they match the badges drawn on each image. */
export function toMarkdownPages(groups: Instruction[][], opts: PromptOptions): string {
  const total = groups.reduce((n, g) => n + g.length, 0);
  if (total === 0) return '';
  const lines: string[] = [];
  lines.push(
    opts.imageCount > 1
      ? `첨부한 스크린샷 ${opts.imageCount}장에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.`
      : opts.imageCount > 0
        ? '첨부한 스크린샷에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.'
        : '아래 지시대로 수정해 주세요.',
  );
  let n = 0;
  groups.forEach((list, gi) => {
    if (opts.imageCount > 1 && list.length) {
      lines.push('');
      lines.push(`[이미지 ${gi + 1}]`);
    } else if (gi === 0 || list.length) lines.push('');
    list.forEach((ins) => {
      n++;
      const text = ins.text.trim() || '(이미지의 표시 참고)';
      const [first, ...rest] = text.split(/\r?\n/);
      lines.push(`${n}. ${first}`);
      for (const r of rest) lines.push(`   ${r}`);
    });
  });
  if (opts.hasMeasurements) {
    lines.push('');
    lines.push('※ 측정값은 스크린샷 이미지 픽셀 기준이며, 화면 배율(DPR)에 따라 CSS 픽셀과 다를 수 있습니다.');
  }
  return lines.join('\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function toHtml(markdown: string): string {
  const out: string[] = [];
  let inList = false;
  for (const line of markdown.split('\n')) {
    const m = /^(\d+)\. (.*)$/.exec(line);
    if (m) {
      if (!inList) out.push('<ol>');
      inList = true;
      out.push(`<li>${esc(m[2])}</li>`);
    } else if (inList && line.startsWith('   ')) {
      out[out.length - 1] = out[out.length - 1].replace(/<\/li>$/, `<br>${esc(line.trim())}</li>`);
    } else {
      if (inList) out.push('</ol>');
      inList = false;
      if (line.trim()) out.push(`<p>${esc(line)}</p>`);
    }
  }
  if (inList) out.push('</ol>');
  return out.join('');
}
