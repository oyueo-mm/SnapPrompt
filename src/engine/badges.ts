import { Group, Point, type FabricObject, type TMat2D } from 'fabric';
import { Segment, polyScenePoints } from './shapes';

export const badgeRadius = (imgW: number, imgH: number) => Math.max(11, Math.round(Math.max(imgW, imgH) / 100));

/** Scene-space axis-aligned bounds, valid for nested group children too. */
export function sceneBounds(o: FabricObject) {
  const m = o.calcTransformMatrix();
  const w = o.width + (o.strokeWidth || 0);
  const h = o.height + (o.strokeWidth || 0);
  const pts = [
    new Point(-w / 2, -h / 2),
    new Point(w / 2, -h / 2),
    new Point(w / 2, h / 2),
    new Point(-w / 2, h / 2),
  ].map((p) => p.transform(m));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

export function flatten(objs: FabricObject[]): FabricObject[] {
  const out: FabricObject[] = [];
  for (const o of objs) {
    out.push(o);
    if (o instanceof Group) out.push(...flatten(o.getObjects()));
  }
  return out;
}

function anchor(o: FabricObject, r: number) {
  const p = defaultAnchor(o, r);
  return o.badgeOffset ? p.add(new Point(o.badgeOffset.x, o.badgeOffset.y)) : p;
}

function defaultAnchor(o: FabricObject, r: number) {
  if (o instanceof Segment) {
    const [a, b] = polyScenePoints(o);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    return new Point(a.x - Math.cos(ang) * r * 1.3, a.y - Math.sin(ang) * r * 1.3);
  }
  const b = sceneBounds(o);
  return new Point(b.left, b.top);
}

/** Badge centre in scene px, kept inside the image like the drawn badge. */
function badgeCenter(o: FabricObject, r: number, imgW: number, imgH: number) {
  const p = anchor(o, r);
  return new Point(Math.min(Math.max(p.x, r), imgW - r), Math.min(Math.max(p.y, r), imgH - r));
}

/**
 * Top-level object whose number badge contains scene point `p` (topmost first), or null.
 * `top` is the canvas-level object (the group for grouped shapes), `owner` the numbered object itself.
 */
export function badgeHit(
  objects: FabricObject[],
  numbers: Map<string, number>,
  imgW: number,
  imgH: number,
  p: Point,
): { top: FabricObject; owner: FabricObject } | null {
  const r = badgeRadius(imgW, imgH);
  for (let i = objects.length - 1; i >= 0; i--) {
    const top = objects[i];
    for (const o of flatten([top])) {
      if (!o.sid || !o.numbered || !numbers.has(o.sid)) continue;
      if (badgeCenter(o, r, imgW, imgH).distanceFrom(p) <= r * 1.15) return { top, owner: o };
    }
  }
  return null;
}

export interface BadgeContext {
  numbers: Map<string, number>;
  imgW: number;
  imgH: number;
  /** sids to emphasise (selected in the panel); never drawn on export */
  emphasis?: Set<string>;
  vpt: TMat2D;
}

export function drawBadges(ctx: CanvasRenderingContext2D, objects: FabricObject[], bc: BadgeContext) {
  const r = badgeRadius(bc.imgW, bc.imgH);
  ctx.save();
  ctx.transform(...bc.vpt);
  for (const o of flatten(objects)) {
    if (!o.sid) continue;
    if (bc.emphasis?.has(o.sid)) {
      const b = sceneBounds(o);
      const pad = r * 0.4;
      ctx.save();
      ctx.lineWidth = Math.max(2, r / 6);
      ctx.setLineDash([r / 2, r / 3]);
      ctx.strokeStyle = '#2f80ed';
      ctx.strokeRect(b.left - pad, b.top - pad, b.right - b.left + pad * 2, b.bottom - b.top + pad * 2);
      ctx.restore();
    }
    const n = bc.numbers.get(o.sid);
    if (!o.numbered || n === undefined) continue;
    const { x, y } = badgeCenter(o, r, bc.imgW, bc.imgH);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = (typeof o.stroke === 'string' && o.stroke) || (typeof o.fill === 'string' && o.fill) || '#e5484d';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r / 7);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${Math.round(r * (n > 9 ? 1.05 : 1.25))}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), x, y + r * 0.05);
  }
  ctx.restore();
}
