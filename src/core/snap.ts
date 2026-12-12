export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  /** scene x / y of the guide lines that matched (for drawing) */
  gx: number | null;
  gy: number | null;
}

/** Edges and centres of a box. */
export const lines = (b: Box) => ({
  xs: [b.left, b.left + b.width / 2, b.left + b.width],
  ys: [b.top, b.top + b.height / 2, b.top + b.height],
});

function best(own: number[], targets: number[], threshold: number) {
  let d: number | null = null;
  let at: number | null = null;
  for (const o of own)
    for (const t of targets) {
      const diff = t - o;
      if (Math.abs(diff) <= threshold && (d === null || Math.abs(diff) < Math.abs(d))) {
        d = diff;
        at = t;
      }
    }
  return { d: d ?? 0, at };
}

/** Smallest move that aligns an edge/centre of `box` with any target line within `threshold`. */
export function snapBox(box: Box, targets: { xs: number[]; ys: number[] }, threshold: number): SnapResult {
  const own = lines(box);
  const x = best(own.xs, targets.xs, threshold);
  const y = best(own.ys, targets.ys, threshold);
  return { dx: x.d, dy: y.d, gx: x.at, gy: y.at };
}
