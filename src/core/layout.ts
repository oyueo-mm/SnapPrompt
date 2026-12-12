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

/** Instructions go below the untouched original-size image; panel gets a readable minimum width. */
export function compositeLayout(imgW: number, imgH: number, panelTextHeight: (width: number, font: number) => number): CompositeLayout {
  const width = Math.max(imgW, 560);
  const fontSize = Math.round(Math.min(32, Math.max(16, width / 60)));
  const padding = Math.round(fontSize * 1.2);
  const textH = panelTextHeight(width - padding * 2, fontSize);
  return { width, height: imgH + textH + padding * 2, fontSize, padding, imageY: 0, panelY: imgH };
}
