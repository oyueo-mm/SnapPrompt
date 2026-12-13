import { dragRect, type IRect } from './crop';

/** Minimum selection (image px) the area overlay accepts; smaller drags count as a click. */
export const MIN_AREA = 4;

/**
 * Drag in overlay (CSS px) → rectangle in screenshot pixels. The overlay covers exactly one
 * monitor, so the scale is just image size / viewport size (handles any Windows display scaling).
 */
export function toImageRect(a: [number, number], b: [number, number], view: [number, number], img: [number, number]): IRect {
  const sx = img[0] / view[0];
  const sy = img[1] / view[1];
  return dragRect(a[0] * sx, a[1] * sy, b[0] * sx, b[1] * sy, img[0], img[1]);
}

export const bigEnough = (r: IRect) => r.w >= MIN_AREA && r.h >= MIN_AREA;
