import { classRegistry, controlsUtils, Ellipse, FabricObject, Path, Point, Polyline, Rect } from 'fabric';
import type { Measurement } from '../core/types';

/** Custom props persisted with every object. sid = stable id (never the display number). */
FabricObject.customProperties = ['sid', 'numbered', 'role', 'note', 'badgeOffset'];
FabricObject.ownDefaults.originX = 'left';
FabricObject.ownDefaults.originY = 'top';
FabricObject.ownDefaults.strokeUniform = true;
FabricObject.ownDefaults.borderColor = '#2f80ed';
FabricObject.ownDefaults.cornerColor = '#ffffff';
FabricObject.ownDefaults.cornerStrokeColor = '#2f80ed';
FabricObject.ownDefaults.cornerStyle = 'rect';
FabricObject.ownDefaults.transparentCorners = false;
FabricObject.ownDefaults.cornerSize = 9;
FabricObject.ownDefaults.padding = 2;

// Fabric draws every object to a canvas of its own first. For plain outlines that costs far more than
// drawing them (150 marks: 56ms a frame instead of 12ms), and it blurs very large ones in exports.
for (const c of [Rect, Ellipse, Path]) c.ownDefaults = { ...c.ownDefaults, objectCaching: false };

export type Role = 'shape' | 'highlight' | 'redact' | 'mosaic' | 'blur' | 'measure';

declare module 'fabric' {
  interface FabricObject {
    sid?: string;
    numbered?: boolean;
    role?: Role;
    note?: string;
    /** number badge moved by the user, image px from its default spot */
    badgeOffset?: { x: number; y: number };
  }
}

/** Scene-space endpoints of a 2-point polyline (accounts for move/scale/rotate). */
export function polyScenePoints(p: Polyline): Point[] {
  const m = p.calcTransformMatrix();
  return p.points.map((pt) => new Point(pt).subtract(p.pathOffset).transform(m));
}

/** Source pixels for mosaic/blur. Set by the editor whenever the base image changes. */
let obscureSource: HTMLImageElement | null = null;
export const setObscureSource = (img: HTMLImageElement | null) => {
  obscureSource = img;
};

/** Annotation chrome scales with the image so it reads the same on screen and in exports. */
export const labelScale = () => (obscureSource ? Math.max(11, Math.max(obscureSource.naturalWidth, obscureSource.naturalHeight) / 100) : 11);

/** Two-point line with editable endpoints. kind: plain line, arrow, or measurement. */
export class Segment extends Polyline {
  static type = 'Segment';
  declare kind: 'line' | 'arrow' | 'measure';

  constructor(points: { x: number; y: number }[] = [], options: Record<string, unknown> = {}) {
    super(points, { objectCaching: false, perPixelTargetFind: true, hasBorders: false, fill: '', strokeLineCap: 'round', ...options });
    this.kind = (options.kind as Segment['kind']) ?? 'line';
    this.controls = controlsUtils.createPolyControls(this, { cursorStyle: 'crosshair', sizeX: 11, sizeY: 11 });
  }

  measurement(): Measurement {
    const [a, b] = polyScenePoints(this);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return { dx, dy, distance: Math.hypot(dx, dy) };
  }

  _render(ctx: CanvasRenderingContext2D) {
    super._render(ctx);
    if (this.points.length < 2) return;
    const [a, b] = this.points.map((p) => new Point(p).subtract(this.pathOffset));
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const sw = this.strokeWidth || 1;
    ctx.save();
    ctx.fillStyle = (this.stroke as string) || '#000';
    ctx.strokeStyle = ctx.fillStyle;
    if (this.kind === 'arrow') {
      const len = Math.max(10, sw * 4);
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(ang) * sw * 0.5, b.y + Math.sin(ang) * sw * 0.5);
      ctx.lineTo(b.x - len * Math.cos(ang - 0.45), b.y - len * Math.sin(ang - 0.45));
      ctx.lineTo(b.x - len * Math.cos(ang + 0.45), b.y - len * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else if (this.kind === 'measure') {
      const t = Math.max(6, sw * 3, labelScale() * 0.6);
      ctx.lineWidth = sw;
      for (const p of [a, b]) {
        ctx.beginPath();
        ctx.moveTo(p.x - Math.sin(ang) * t, p.y + Math.cos(ang) * t);
        ctx.lineTo(p.x + Math.sin(ang) * t, p.y - Math.cos(ang) * t);
        ctx.stroke();
      }
      const m = this.measurement();
      const label = `${Math.round(m.distance)}px`;
      const fs = Math.max(12, sw * 4, labelScale() * 1.3);
      ctx.font = `600 ${fs}px system-ui, sans-serif`;
      const w = ctx.measureText(label).width + fs * 0.6;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      ctx.fillRect(cx - w / 2, cy - fs * 0.75, w, fs * 1.5);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
    }
    ctx.restore();
  }

  toObject(propertiesToInclude: any[] = []): any {
    return { ...super.toObject(propertiesToInclude), kind: this.kind };
  }
}
classRegistry.setClass(Segment);


const scratch = () => document.createElement('canvas');

/** Mosaic / blur region computed live from the ORIGINAL image pixels under it. Not a secure redaction. */
export class Obscure extends Rect {
  static type = 'Obscure';
  declare mode: 'mosaic' | 'blur';
  declare amount: number;
  /** last blurred pixels drawn on screen; reused while neither the area nor the zoom changes */
  private blurred: { key: string; img: HTMLImageElement; canvas: HTMLCanvasElement } | null = null;

  constructor(options: Record<string, unknown> = {}) {
    super({ objectCaching: false, lockRotation: true, fill: 'rgba(0,0,0,0)', strokeWidth: 0, ...options });
    this.mode = (options.mode as Obscure['mode']) ?? 'mosaic';
    this.amount = (options.amount as number) ?? 12;
    this.setControlVisible('mtr', false);
  }

  _render(ctx: CanvasRenderingContext2D) {
    const img = obscureSource;
    const w = this.width;
    const h = this.height;
    if (!img || w < 1 || h < 1) return;
    const m = this.calcTransformMatrix();
    const tl = new Point(-w / 2, -h / 2).transform(m);
    const br = new Point(w / 2, h / 2).transform(m);
    const sx = Math.min(tl.x, br.x);
    const sy = Math.min(tl.y, br.y);
    const sw = Math.abs(br.x - tl.x);
    const sh = Math.abs(br.y - tl.y);
    if (sw < 1 || sh < 1) return;
    const a = Math.max(2, this.amount);
    ctx.save();
    if (this.mode === 'mosaic') {
      const c = scratch();
      c.width = Math.max(1, Math.ceil(sw / a));
      c.height = Math.max(1, Math.ceil(sh / a));
      c.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(c, -w / 2, -h / 2, w, h);
    } else {
      const pad = a * 2;
      // zoomed out, the screen shows fewer pixels than the image has: blur only those. Exports draw at full size.
      const t = ctx.getTransform();
      const k = Math.min(1, Math.hypot(t.a, t.b) * (w / sw), Math.hypot(t.c, t.d) * (h / sh));
      const onScreen = ctx === this.canvas?.getContext();
      const key = [sx, sy, sw, sh, a, k].join();
      const hit = onScreen && this.blurred?.key === key && this.blurred.img === img;
      const c = hit ? this.blurred!.canvas : scratch();
      const cx = c.getContext('2d')!;
      if (!hit) {
        c.width = Math.ceil((sw + pad * 2) * k);
        c.height = Math.ceil((sh + pad * 2) * k);
        cx.filter = `blur(${(a / 2) * k}px)`;
        cx.drawImage(img, sx - pad, sy - pad, c.width / k, c.height / k, 0, 0, c.width, c.height);
        if (onScreen) this.blurred = { key, img, canvas: c };
      }
      if (cx.filter === 'none' || !('filter' in cx)) {
        // no canvas filter support (older Safari): fall back to heavy pixelation
        const p = scratch();
        p.width = Math.max(1, Math.ceil(sw / (a * 2)));
        p.height = Math.max(1, Math.ceil(sh / (a * 2)));
        p.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, p.width, p.height);
        ctx.drawImage(p, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(c, pad * k, pad * k, sw * k, sh * k, -w / 2, -h / 2, w, h);
      }
    }
    ctx.restore();
  }

  toObject(propertiesToInclude: any[] = []): any {
    return { ...super.toObject(propertiesToInclude), mode: this.mode, amount: this.amount };
  }
}
classRegistry.setClass(Obscure);
