import { tr } from './lang';

/** Word wrap that also breaks long tokens (Korean/URLs) by character. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    if (!para) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const candidate = line + word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (/^\s+$/.test(word)) continue;
      // word longer than a line: hard-break by character
      for (const ch of word) {
        if (measure(line + ch) > maxWidth && line) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export interface CompositeLayout {
  width: number;
  height: number;
  fontSize: number;
  padding: number;
  imageY: number;
  panelY: number;
}

/**
 * AI chats shrink large images before reading them; Claude's documented long-edge limit is 1568 px.
 * Text below the screenshot is sized so it stays about this many px tall after that shrink.
 */
export const MODEL_LONG_EDGE = 1568;
export const MIN_READ_PX = 16;

/** Instructions go below the untouched original-size image; panel gets a readable minimum width. */
export function compositeLayout(imgW: number, imgH: number, panelTextHeight: (width: number, font: number) => number): CompositeLayout {
  const width = Math.max(imgW, 560);
  // tall or stacked images shrink by their long side, so width alone would leave the text unreadably small
  const longSide = Math.max(width, imgH);
  const fontSize = Math.round(Math.min(96, Math.max(16, width / 60, (longSide * MIN_READ_PX) / MODEL_LONG_EDGE)));
  const padding = Math.round(fontSize * 1.2);
  const textH = panelTextHeight(width - padding * 2, fontSize);
  return { width, height: imgH + textH + padding * 2, fontSize, padding, imageY: 0, panelY: imgH };
}

/** Conservative browser canvas limits (Chromium/Firefox: 32767 px per side, ~268M px area). */
export const CANVAS_MAX_SIDE = 32767;
export const CANVAS_MAX_AREA = 268_435_456;
export const canvasFits = (w: number, h: number) => w > 0 && h > 0 && w <= CANVAS_MAX_SIDE && h <= CANVAS_MAX_SIDE && w * h <= CANVAS_MAX_AREA;

export class CanvasTooLarge extends Error {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    super(tr(`결합 이미지가 너무 큽니다 (${width}×${height}). 연속 복사나 이미지별 PNG 저장을 사용하세요`, `The combined image is too large (${width}×${height}). Use step-by-step copy or save each image as PNG`));
  }
}

/** Size of screenshots stacked vertically with a gap. */
export function stackSize(sizes: { width: number; height: number }[]) {
  if (sizes.length === 1) return { width: sizes[0].width, height: sizes[0].height, gap: 0 };
  const width = Math.max(...sizes.map((s) => s.width));
  const gap = Math.max(8, Math.round(width / 200));
  return { width, height: sizes.reduce((h, s) => h + s.height, 0) + gap * (sizes.length - 1), gap };
}
