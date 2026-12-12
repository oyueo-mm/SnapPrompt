export interface PixelData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Compare over the intersection size. Mask is (min w) x (min h), 1 = changed. */
export function diffMask(
  a: PixelData,
  b: PixelData,
  threshold = 24,
): { mask: Uint8Array; changed: number; bbox: Box | null; width: number; height: number } {
  const w = Math.min(a.width, b.width);
  const h = Math.min(a.height, b.height);
  const mask = new Uint8Array(w * h);
  let changed = 0;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    let ia = y * a.width * 4;
    let ib = y * b.width * 4;
    for (let x = 0; x < w; x++, ia += 4, ib += 4) {
      const dr = Math.abs(a.data[ia] - b.data[ib]);
      const dg = Math.abs(a.data[ia + 1] - b.data[ib + 1]);
      const db = Math.abs(a.data[ia + 2] - b.data[ib + 2]);
      const da = Math.abs(a.data[ia + 3] - b.data[ib + 3]);
      if (Math.max(dr, dg, db) > threshold || da > threshold) {
        mask[y * w + x] = 1;
        changed++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const bbox = changed ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null;
  return { mask, changed, bbox, width: w, height: h };
}

/** Coarse grid clustering; 8-connected cells merged into bounding boxes. */
export function changedRegions(mask: Uint8Array, width: number, height: number, cell = 16): Box[] {
  const cw = Math.ceil(width / cell);
  const ch = Math.ceil(height / cell);
  const grid = new Uint8Array(cw * ch);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const cy = Math.floor(y / cell) * cw;
    for (let x = 0; x < width; x++) {
      if (mask[row + x]) grid[cy + Math.floor(x / cell)] = 1;
    }
  }
  const out: Box[] = [];
  const stack: number[] = [];
  for (let s = 0; s < grid.length; s++) {
    if (grid[s] !== 1) continue;
    grid[s] = 2;
    stack.push(s);
    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % cw;
      const cy = (c - cx) / cw;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
          const n = ny * cw + nx;
          if (grid[n] === 1) {
            grid[n] = 2;
            stack.push(n);
          }
        }
      }
    }
    const x = minX * cell;
    const y = minY * cell;
    out.push({
      x,
      y,
      w: Math.min(width, (maxX + 1) * cell) - x,
      h: Math.min(height, (maxY + 1) * cell) - y,
    });
  }
  return out;
}
