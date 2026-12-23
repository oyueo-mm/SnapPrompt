import { count, tr } from './lang';
import type { Instruction, Intent, Measurement } from './types';

export const INTENTS: { id: Intent; label: string; hint: string }[] = [
  { id: 'change', label: tr('변경', 'Change'), hint: tr('이렇게 바꿔 주세요', 'Please change it like this') },
  { id: 'bug', label: tr('버그', 'Bug'), hint: tr('잘못 동작하거나 깨진 부분', 'Something broken or behaving wrongly') },
  { id: 'keep', label: tr('유지', 'Keep'), hint: tr('이 부분은 바꾸지 마세요', 'Do not change this part') },
  { id: 'ask', label: tr('질문', 'Question'), hint: tr('바꾸지 말고 답만 해 주세요', 'Just answer, do not change anything') },
];
export const intentLabel = (i?: Intent) => INTENTS.find((x) => x.id === i)?.label;

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 12);

/** Instructions still to send (not checked off). */
export const pending = (list: Instruction[]): Instruction[] => (list.some((i) => i.done) ? list.filter((i) => !i.done) : list);

/** objectId -> display number (1-based). Derived from the order of pending instructions so reordering or checking off never breaks links. */
export function numberMap(list: Instruction[], offset = 0): Map<string, number> {
  const m = new Map<string, number>();
  pending(list).forEach((ins, i) => {
    if (ins.objectId) m.set(ins.objectId, offset + i + 1);
  });
  return m;
}

/** instruction id -> display number, or null for checked-off ones. */
export function displayNumbers(list: Instruction[], offset = 0): (number | null)[] {
  let n = offset;
  return list.map((i) => (i.done ? null : ++n));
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

/** Screen scale presets for converting screenshot px to CSS px (1 = no conversion). */
export const DPR_PRESETS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

export const normalizeDpr = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0.5 && v <= 4 ? Math.round(v * 100) / 100 : 1;

export function formatMeasurement(m: Measurement, dpr = 1): string {
  const r = (n: number) => Math.round(n);
  const h = tr('가로', 'horizontal');
  const v = tr('세로', 'vertical');
  const base = `${tr('거리', 'distance')} ${r(m.distance)}px (${h} ${r(Math.abs(m.dx))}px, ${v} ${r(Math.abs(m.dy))}px)`;
  if (dpr === 1) return base;
  return `${base} ≈ CSS ${r(m.distance / dpr)}px (${h} ${r(Math.abs(m.dx) / dpr)}, ${v} ${r(Math.abs(m.dy) / dpr)}) @${dpr}x`;
}

/** Instruction text of a measurement line, kept up to date until the user edits it (either language: it may have been switched since). */
export const measureText = (m: Measurement, dpr = 1): string => `${tr('측정', 'Measured')}: ${formatMeasurement(m, dpr)}`;
export const isMeasureText = (text: string): boolean => /^(측정|Measured): [^\n]*$/.test(text);

/** Bounds of a mark as fractions of its screenshot: [left, top, right, bottom], each 0..1. */
export type MarkBox = [number, number, number, number];

const pct = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100);

/** Where a mark sits, so the model can match it without reading the badge: "(위치: 가로 12~30%, 세로 40~55%)". */
export function positionText(b: MarkBox, imageNo?: number): string {
  const span = (a: number, z: number) => (pct(a) === pct(z) ? `${pct(a)}%` : `${pct(a)}~${pct(z)}%`);
  const [x, y] = [span(b[0], b[2]), span(b[1], b[3])];
  return tr(
    `(${imageNo ? `이미지 ${imageNo} ` : ''}위치: 가로 ${x}, 세로 ${y})`,
    `(position${imageNo ? ` in image ${imageNo}` : ''}: ${x} from left, ${y} from top)`,
  );
}

/** One instruction as sent: its text (or a fallback) with the mark's position after the first line. */
export function itemText(ins: Instruction, box?: MarkBox, imageNo?: number): string {
  const label = intentLabel(ins.intent);
  const text = (label ? `[${label}] ` : '') + (ins.text.trim() || (ins.intent === 'keep' ? tr('이 부분은 그대로 두세요', 'Leave this part as it is') : tr('(이미지의 표시 참고)', '(see the mark in the image)')));
  if (!box) return text;
  const [first, ...rest] = text.split(/\r?\n/);
  return [`${first} ${positionText(box, imageNo)}`, ...rest].join('\n');
}

/** Display numbers of marks that say nothing yet: the AI would only see "(see the mark in the image)". */
export function blankMarks(pages: Instruction[][]): { page: number; sid: string; n: number }[] {
  let n = 0;
  return pages.flatMap((list, page) =>
    pending(list).flatMap((ins) => {
      n++;
      return ins.objectId && !ins.text.trim() && ins.intent !== 'keep' ? [{ page, sid: ins.objectId, n }] : [];
    }),
  );
}

/** For the composite image, where the list sits under the screenshots: says what the % refer to. */
export const COMPOSITE_POSITION_NOTE = tr('※ 위치(%)는 위 스크린샷 기준이며, 이 글 영역은 포함하지 않습니다.', 'Note: positions (%) are relative to the screenshot above, not including this text area.');

/** Closing notes that keep the model from treating our marks as part of the UI or changing unmarked parts. */
export function guideLines(imageCount: number, redactions: number): string[] {
  if (imageCount < 1) return [];
  const out = [tr('※ 번호 원과 표시 도형은 제가 덧붙인 것이며 원래 화면에는 없습니다.', 'Note: I added the numbered circles and shapes. They are not part of the actual screen.')];
  if (redactions > 0) out.push(tr(`※ 단색으로 덮은 영역 ${redactions}곳은 민감한 정보를 가린 것입니다. 원래 화면의 일부로 보지 마세요.`, `Note: ${count(redactions, 'solid-color block')} ${redactions === 1 ? 'hides' : 'hide'} sensitive information. Do not treat ${redactions === 1 ? 'it' : 'them'} as part of the actual screen.`));
  out.push(tr('※ 표시하지 않은 부분은 바꾸지 말아 주세요.', 'Note: please do not change anything I did not mark.'));
  return out;
}

export interface PromptOptions {
  /** number of images included with the prompt */
  imageCount: number;
  hasMeasurements: boolean;
  /** user-defined first line; blank/undefined = built-in sentence */
  header?: string;
  /** screen scale used for CSS px conversion of measurements (1 = none) */
  dpr?: number;
  /** per group: mark bounds by object sid, to add positions */
  marks?: (Record<string, MarkBox> | undefined)[];
  /** closing notes (see guideLines); undefined = none */
  guide?: { redactions: number };
}

export const MAX_HEADER = 500;

/** Built-in first line of the prompt for the given number of images. */
export function defaultHeader(imageCount: number): string {
  return imageCount > 1
    ? tr(`첨부한 스크린샷 ${imageCount}장에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.`, `Please fix the numbered parts in the ${imageCount} attached screenshots as described below.`)
    : imageCount > 0
      ? tr('첨부한 스크린샷에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.', 'Please fix the numbered parts in the attached screenshot as described below.')
      : tr('아래 지시대로 수정해 주세요.', 'Please make the changes described below.');
}

/** `{n}` in a custom header becomes the number of images. */
export function headerLine(imageCount: number, custom?: string): string {
  const c = custom?.trim().slice(0, MAX_HEADER);
  return c ? c.replace(/\{n\}/g, String(imageCount)) : defaultHeader(imageCount);
}

export function toMarkdown(list: Instruction[], opts: PromptOptions): string {
  return toMarkdownPages([list], opts);
}

/** Numbers continue across screenshots so they match the badges drawn on each image. */
export function toMarkdownPages(all: Instruction[][], opts: PromptOptions): string {
  const groups = all.map(pending);
  const total = groups.reduce((n, g) => n + g.length, 0);
  if (total === 0) return '';
  const lines: string[] = [];
  lines.push(...headerLine(opts.imageCount, opts.header).split(/\r?\n/));
  let n = 0;
  groups.forEach((list, gi) => {
    if (opts.imageCount > 1 && list.length) {
      lines.push('');
      lines.push(`[${tr('이미지', 'Image')} ${gi + 1}]`);
    } else if (gi === 0 || list.length) lines.push('');
    list.forEach((ins) => {
      n++;
      const box = ins.objectId ? opts.marks?.[gi]?.[ins.objectId] : undefined;
      const [first, ...rest] = itemText(ins, box).split(/\r?\n/);
      lines.push(`${n}. ${first}`);
      for (const r of rest) lines.push(`   ${r}`);
    });
  });
  if (opts.hasMeasurements) {
    lines.push('');
    lines.push(
      opts.dpr && opts.dpr !== 1
        ? tr(`※ 측정값은 스크린샷 이미지 픽셀 기준이며, "CSS"는 화면 배율 ${opts.dpr}x로 나눈 환산값입니다.`, `Note: measurements are in screenshot image pixels. "CSS" is that value divided by the ${opts.dpr}x display scale.`)
        : tr('※ 측정값은 스크린샷 이미지 픽셀 기준이며, 화면 배율(DPR)에 따라 CSS 픽셀과 다를 수 있습니다.', 'Note: measurements are in screenshot image pixels and may differ from CSS pixels depending on the display scale (DPR).'),
    );
  }
  if (opts.guide) {
    const g = guideLines(opts.imageCount, opts.guide.redactions);
    if (g.length) {
      if (!opts.hasMeasurements) lines.push('');
      lines.push(...g);
    }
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
