export interface IRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rectangle from two drag points, rounded to whole pixels and clamped to the image. */
export function dragRect(ax: number, ay: number, bx: number, by: number, W: number, H: number): IRect {
  const x0 = Math.max(0, Math.min(W, Math.round(Math.min(ax, bx))));
  const y0 = Math.max(0, Math.min(H, Math.round(Math.min(ay, by))));
  const x1 = Math.max(0, Math.min(W, Math.round(Math.max(ax, bx))));
  const y1 = Math.max(0, Math.min(H, Math.round(Math.max(ay, by))));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** True when two boxes overlap (touching edges do not count). */
export const intersects = (a: IRect, b: { left: number; top: number; width: number; height: number }) =>
  b.left < a.x + a.w && b.left + b.width > a.x && b.top < a.y + a.h && b.top + b.height > a.y;
