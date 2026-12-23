import { tr } from '../core/lang';
import {
  ActiveSelection,
  StaticCanvas,
  Canvas,
  Ellipse,
  FabricImage,
  type FabricObject,
  Group,
  IText,
  PencilBrush,
  Point,
  Rect,
  type TMat2D,
  type TPointerEventInfo,
  util,
} from 'fabric';
import { History } from '../core/history';
import { lines, snapBox } from '../core/snap';
import { dragRect, intersects, type IRect } from '../core/crop';
import { align, type AlignOp, type Box, canAlign, gapBetween } from '../core/align';
import { isMeasureText, measureText, type MarkBox, move, numberMap, pending, prune, uid } from '../core/instructions';
import type { Instruction, Intent, Style, Tool } from '../core/types';
import { badgeHit, drawBadges, flatten, sceneBounds } from './badges';
import { Obscure, type Role, Segment, setObscureSource } from './shapes';

export interface ImageRec {
  id: string;
  blob: Blob;
  url: string;
  el: HTMLImageElement;
  width: number;
  height: number;
}

/** One screenshot with its annotations. objects is a JSON string so equality checks are cheap. */
export interface PageSnap {
  id: string;
  imageId: string | null;
  objects: string;
  instructions: Instruction[];
  /** mark bounds by sid as fractions of the image (derived from objects; absent in old saves until the page is shown) */
  marks?: Record<string, MarkBox>;
}

interface Snapshot {
  pages: PageSnap[];
  pageIndex: number;
}

export interface PageInfo {
  id: string;
  imageId: string | null;
  count: number;
}

type ShapeTool = 'rect' | 'ellipse' | 'arrow' | 'line';
const SHAPE_NAMES: Record<ShapeTool, string> = {
  rect: tr('영역 그리기', 'Draw a box'),
  ellipse: tr('원 그리기', 'Draw a circle'),
  arrow: tr('화살표 그리기', 'Draw an arrow'),
  line: tr('직선 그리기', 'Draw a line'),
};

const emptyPage = (): PageSnap => ({ id: uid(), imageId: null, objects: '[]', instructions: [] });
const samePage = (a: PageSnap, b: PageSnap) =>
  a.id === b.id && a.imageId === b.imageId && a.objects === b.objects && a.instructions === b.instructions;
const sameDoc = (a: Snapshot, b: Snapshot) => a.pages.length === b.pages.length && a.pages.every((p, i) => samePage(p, b.pages[i]));

export interface SelectionInfo {
  sids: string[];
  count: number;
  isGroup: boolean;
  canGroup: boolean;
  numbered: boolean;
  opacity: number;
  color: string | null;
  strokeWidth: number | null;
  role: Role | null;
  /** text only */
  fontSize: number | null;
  /** single object: rotation in degrees (0–359) */
  angle: number | null;
  /** a measurement line is part of the selection */
  hasMeasure: boolean;
  /** exactly two objects: empty space between them (image px) */
  gap: { h: number; v: number } | null;
  /** single object: bounding box in image px */
  box: { x: number; y: number; w: number; h: number } | null;
}

export interface EditorState {
  tool: Tool;
  style: Style;
  image: { width: number; height: number } | null;
  instructions: Instruction[];
  selection: SelectionInfo | null;
  focusSid: string | null;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  hasMeasurements: boolean;
  /** screen scale for converting measurements to CSS px (1 = off) */
  dpr: number;
  pages: PageInfo[];
  pageIndex: number;
  /** numbers continue across screenshots: first number on this page = numberOffset + 1 */
  numberOffset: number;
  /** bumps on every content change; used to tell whether the clipboard is stale */
  revision: number;
  /** pending crop rectangle (image px) while the crop tool is active */
  crop: IRect | null;
}

export type Toast = { text: string; kind?: 'ok' | 'warn' | 'error'; actions?: { label: string; run: () => void }[] };

const NUMBERED_DEFAULT: Partial<Record<Tool, boolean>> = { rect: true, ellipse: true, arrow: true, pen: true, measure: true };
const DRAG_TOOLS: Tool[] = ['rect', 'ellipse', 'arrow', 'line', 'highlight', 'redact', 'mosaic', 'blur', 'measure'];

export class Editor {
  readonly canvas: Canvas;
  private listeners = new Set<() => void>();
  private state: EditorState;
  private pages: PageSnap[] = [emptyPage()];
  private pageIndex = 0;
  private history = new History<Snapshot>({ pages: this.pages, pageIndex: 0 });
  private images = new Map<string, ImageRec>();
  private imageId: string | null = null;
  private drawing: { obj: FabricObject; start: Point } | null = null;
  private panning: { last: Point } | null = null;
  private spaceDown = false;
  private restoring = false;
  private exporting = false;
  private pixelCache: { id: string; ctx: CanvasRenderingContext2D } | null = null;
  private guides: { gx: number | null; gy: number | null } | null = null;
  private cropDrag: Point | null = null;
  private badgeDrag: { top: FabricObject; owner: FabricObject; start: Point; orig: { x: number; y: number }; moved: boolean } | null = null;
  /** where a drag with the Select tool started on an empty spot */
  private emptyDrag: Point | null = null;
  private lastShape: ShapeTool = 'rect';
  private hintsLeft = 2;
  /** view set by the last fit(), to tell whether the user has moved it since */
  private fitted = '';
  onToast: (t: Toast) => void = () => {};
  onCommit: () => void = () => {};
  /** called after a numbered object is created so the UI can focus its instruction */
  onCreated: (sid: string) => void = () => {};

  constructor(el: HTMLCanvasElement, style: Style, tool: Tool = 'select') {
    this.canvas = new Canvas(el, {
      selection: true,
      preserveObjectStacking: true,
      stopContextMenu: true,
      fireMiddleClick: true,
      uniformScaling: false,
      targetFindTolerance: 6,
      selectionColor: 'rgba(47,128,237,0.08)',
      selectionBorderColor: '#2f80ed',
    });
    this.state = {
      tool,
      style,
      image: null,
      instructions: [],
      selection: null,
      focusSid: null,
      zoom: 1,
      canUndo: false,
      canRedo: false,
      hasMeasurements: false,
      dpr: 1,
      revision: 0,
      pages: [],
      pageIndex: 0,
      numberOffset: 0,
      crop: null,
    };
    this.bind();
    this.setTool(tool);
  }

  // ---------- store ----------
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(patch: Partial<EditorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  get currentImage(): ImageRec | null {
    return this.imageId ? (this.images.get(this.imageId) ?? null) : null;
  }

  // ---------- events ----------
  private bind() {
    const c = this.canvas;
    c.on('after:render', ({ ctx }) => {
      // Fabric also fires after:render for the upper (interaction) canvas, which is not cleared by
      // renderAll — drawing overlays there left stale crop/guide/badge marks. Draw on the main canvas only.
      // An export renders to its own canvas (toCanvasElement), and the numbers must be on it.
      if (ctx !== c.getContext() && !this.exporting) return;
      const img = this.currentImage;
      if (!img) return;
      drawBadges(ctx, c.getObjects(), {
        numbers: numberMap(this.state.instructions, this.state.numberOffset),
        imgW: img.width,
        imgH: img.height,
        emphasis: this.exporting || !this.state.focusSid ? undefined : new Set([this.state.focusSid]),
        vpt: c.viewportTransform as TMat2D,
      });
      if (this.guides && !this.exporting) this.drawGuides(ctx, img.width, img.height);
      if (this.state.tool === 'crop' && !this.exporting) this.drawCrop(ctx, img.width, img.height);
    });
    c.on('object:moving', ({ target, e }) => this.snap(target, e as MouseEvent));
    c.on('mouse:down', (e) => this.onDown(e));
    c.on('mouse:move', (e) => this.onMove(e));
    c.on('mouse:up', (e) => {
      // the last move can be dropped when the page is busy (fast flick, slow PC): size the shape from the release point too
      if (this.drawing) this.onMove(e);
      if (this.guides) {
        this.guides = null;
        c.requestRenderAll();
      }
      this.onUp(e);
    });
    c.on('mouse:wheel', (e) => this.onWheel(e.e as WheelEvent));
    c.on('object:modified', () => {
      this.commit();
      this.syncSelection();
    });
    c.on('path:created', ({ path }) => {
      Object.assign(path, this.baseProps('pen'));
      path.set({ perPixelTargetFind: true });
      this.afterCreate(path);
    });
    c.on('text:editing:exited', ({ target }) => {
      if (!(target as IText).text?.trim()) c.remove(target);
      this.commit();
    });
    const sel = () => this.syncSelection();
    c.on('selection:created', sel);
    c.on('selection:updated', sel);
    c.on('selection:cleared', sel);
  }

  // ---------- smart guides ----------
  /** Snap a moving object to image edges/centre and other objects (hold Alt to move freely). */
  private snap(target: FabricObject, ev: MouseEvent) {
    const img = this.currentImage;
    if (!img || ev?.altKey) {
      this.guides = null;
      return;
    }
    const moving = new Set(this.canvas.getActiveObjects());
    const xs = [0, img.width / 2, img.width];
    const ys = [0, img.height / 2, img.height];
    for (const o of this.canvas.getObjects()) {
      if (moving.has(o) || o === target || !o.visible) continue;
      const l = lines(o.getBoundingRect());
      xs.push(...l.xs);
      ys.push(...l.ys);
    }
    target.setCoords(); // coords are stale while dragging
    const r = snapBox(target.getBoundingRect(), { xs, ys }, 6 / this.canvas.getZoom());
    if (r.dx || r.dy) {
      target.set({ left: target.left + r.dx, top: target.top + r.dy });
      target.setCoords();
    }
    this.guides = r.gx === null && r.gy === null ? null : { gx: r.gx, gy: r.gy };
  }

  private drawGuides(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const v = this.canvas.viewportTransform;
    ctx.save();
    ctx.strokeStyle = '#ff2fa3';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    if (this.guides!.gx !== null) {
      const x = Math.round(this.guides!.gx * v[0] + v[4]) + 0.5;
      ctx.moveTo(x, v[5]);
      ctx.lineTo(x, h * v[3] + v[5]);
    }
    if (this.guides!.gy !== null) {
      const y = Math.round(this.guides!.gy * v[3] + v[5]) + 0.5;
      ctx.moveTo(v[4], y);
      ctx.lineTo(w * v[0] + v[4], y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ---------- crop ----------
  private drawCrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const v = this.canvas.viewportTransform;
    const r = this.state.crop;
    const X = (x: number) => x * v[0] + v[4];
    const Y = (y: number) => y * v[3] + v[5];
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.rect(X(0), Y(0), w * v[0], h * v[3]);
    if (r) ctx.rect(X(r.x + r.w), Y(r.y), -r.w * v[0], r.h * v[3]); // hole (opposite winding)
    ctx.fill('evenodd');
    if (r) {
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(X(r.x)) + 0.5, Math.round(Y(r.y)) + 0.5, Math.round(r.w * v[0]), Math.round(r.h * v[3]));
      ctx.setLineDash([]);
      ctx.font = '12px ui-monospace, monospace';
      const label = `${r.w}×${r.h}`;
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(X(r.x), Y(r.y) - 18, tw, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, X(r.x) + 4, Y(r.y) - 5);
    }
    ctx.restore();
  }

  /** Crop the current screenshot to the pending rectangle. Original pixels, annotations kept in place. */
  async applyCrop(rect: IRect | null = this.state.crop) {
    const img = this.currentImage;
    if (!img || !rect || rect.w < 1 || rect.h < 1) return;
    if (rect.x === 0 && rect.y === 0 && rect.w === img.width && rect.h === img.height) return this.setTool('select');
    const c = document.createElement('canvas');
    c.width = rect.w;
    c.height = rect.h;
    c.getContext('2d')!.drawImage(img.el, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr('자르기 실패', 'Crop failed')))), 'image/png'));
    const rec = await this.decode(blob);
    this.canvas.discardActiveObject();
    const outside = this.canvas.getObjects().filter((o) => !intersects(rect, o.getBoundingRect()));
    this.canvas.remove(...outside);
    for (const o of this.canvas.getObjects()) {
      o.set({ left: o.left - rect.x, top: o.top - rect.y });
      o.setCoords();
    }
    this.applyImage(rec.id);
    this.setTool('select');
    this.fit();
    this.commit();
    this.canvas.renderAll(); // repaint now so the crop overlay never lingers on the new image
    return { removed: outside.length };
  }

  private onDown(e: TPointerEventInfo) {
    const ev = e.e as MouseEvent;
    if (this.spaceDown || ev.button === 1) {
      this.panning = { last: new Point(ev.clientX, ev.clientY) };
      this.canvas.setCursor('grabbing');
      return;
    }
    if (!this.currentImage) {
      if (this.state.tool !== 'select') this.onToast({ text: tr('먼저 스크린샷을 넣어 주세요', 'Add a screenshot first') });
      return;
    }
    const p = e.scenePoint;
    const tool = this.state.tool;
    if (tool === 'eyedropper') return this.pickColor(p);
    if (tool === 'select' && !e.target) {
      // number badges sit outside their shape: clicking one selects the shape and jumps to its instruction
      const img = this.currentImage;
      const hit = badgeHit(this.canvas.getObjects(), numberMap(this.state.instructions, this.state.numberOffset), img.width, img.height, p);
      if (hit) {
        // no rubber-band selection while the badge is held
        (this.canvas as unknown as { _groupSelector: unknown })._groupSelector = null;
        // selecting now would re-layout the toolbar and shift the canvas mid-drag → select on mouse-up
        this.badgeDrag = { top: hit.top, owner: hit.owner, start: p, orig: hit.owner.badgeOffset ?? { x: 0, y: 0 }, moved: false };
        return;
      }
    }
    if (tool === 'crop') {
      this.cropDrag = p;
      this.set({ crop: null });
      return;
    }
    if (tool === 'text') {
      if (e.target instanceof IText) return;
      this.addText(p);
      return;
    }
    if (tool === 'select' && !e.target) this.emptyDrag = p;
    if (!DRAG_TOOLS.includes(tool)) return;
    const obj = this.createShape(tool, p);
    this.drawing = { obj, start: p };
    this.canvas.add(obj);
  }

  private addText(p: Point) {
    const t = new IText('', {
      left: p.x,
      top: p.y,
      fill: this.state.style.color,
      fontSize: Math.max(18, Math.round(this.currentImage!.width / 70)),
      fontFamily: 'system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif',
      fontWeight: '600',
      ...this.baseProps('text'),
    });
    this.canvas.add(t);
    this.canvas.setActiveObject(t);
    t.enterEditing();
    this.setTool('select');
  }

  /** Keyboard counterpart of dragging: a mark with the current tool in the middle of the visible image. */
  addAtCenter() {
    const img = this.currentImage;
    const { tool } = this.state;
    if (!img || (tool !== 'text' && !DRAG_TOOLS.includes(tool))) return;
    const [z, , , , tx, ty] = this.canvas.viewportTransform;
    // visible part of the image, or all of it when it was panned out of view
    const span = (size: number, view: number, t: number): [number, number] => {
      const a = Math.max(0, -t / z);
      const b = Math.min(size, (view - t) / z);
      return b - a >= 8 ? [a, b] : [0, size];
    };
    const [x0, x1] = span(img.width, this.canvas.width, tx);
    const [y0, y1] = span(img.height, this.canvas.height, ty);
    const w = Math.round((x1 - x0) / 4);
    const h = Math.round((y1 - y0) / 4);
    const p = new Point(Math.round((x0 + x1 - w) / 2), Math.round((y0 + y1 - h) / 2));
    if (tool === 'text') return this.addText(p);
    const o = this.createShape(tool, p);
    if (o instanceof Segment) {
      o.points[1] = new Point(p.x + w, tool === 'measure' ? p.y : p.y + h);
      o.setBoundingBox(true);
    } else if (o instanceof Ellipse) o.set({ rx: w / 2, ry: h / 2 });
    else o.set({ width: w, height: h });
    this.canvas.add(o);
    this.afterCreate(o);
    this.setTool('select');
    this.canvas.setActiveObject(o);
    this.canvas.requestRenderAll();
  }

  /** Steps through the marks in drawing order. */
  selectNext(step: 1 | -1) {
    const objs = this.canvas.getObjects().filter((o) => o.visible !== false);
    if (!objs.length) return;
    const cur = this.canvas.getActiveObject();
    const at = cur ? objs.indexOf(cur) : -1;
    const next = objs[at < 0 ? (step > 0 ? 0 : objs.length - 1) : (at + step + objs.length) % objs.length];
    this.canvas.setActiveObject(next);
    this.canvas.requestRenderAll();
  }

  private onMove(e: TPointerEventInfo) {
    const ev = e.e as MouseEvent;
    if (this.badgeDrag) {
      const d = e.scenePoint.subtract(this.badgeDrag.start);
      if (!this.badgeDrag.moved && Math.hypot(d.x, d.y) * this.canvas.getZoom() < 3) return;
      this.badgeDrag.moved = true;
      const { orig } = this.badgeDrag;
      this.badgeDrag.owner.badgeOffset = { x: Math.round(orig.x + d.x), y: Math.round(orig.y + d.y) };
      this.canvas.requestRenderAll();
      return;
    }
    if (this.panning) {
      const now = new Point(ev.clientX, ev.clientY);
      this.canvas.relativePan(now.subtract(this.panning.last));
      this.panning.last = now;
      return;
    }
    if (this.cropDrag) {
      const img = this.currentImage!;
      const p = e.scenePoint;
      this.set({ crop: dragRect(this.cropDrag.x, this.cropDrag.y, p.x, p.y, img.width, img.height) });
      this.canvas.requestRenderAll();
      return;
    }
    if (!this.drawing) return;
    const { obj, start } = this.drawing;
    let p = e.scenePoint;
    if (obj instanceof Segment) {
      if (ev.shiftKey) {
        // snap to 45°
        const d = p.subtract(start);
        const ang = Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(d.x, d.y);
        p = new Point(start.x + Math.cos(ang) * len, start.y + Math.sin(ang) * len);
      }
      obj.points[1] = new Point(p.x, p.y);
      obj.setBoundingBox(true);
    } else {
      let w = p.x - start.x;
      let h = p.y - start.y;
      if (ev.shiftKey) {
        const s = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * s;
        h = Math.sign(h || 1) * s;
      }
      const left = Math.min(start.x, start.x + w);
      const top = Math.min(start.y, start.y + h);
      if (obj instanceof Ellipse) obj.set({ left, top, rx: Math.abs(w) / 2, ry: Math.abs(h) / 2 });
      else obj.set({ left, top, width: Math.abs(w), height: Math.abs(h) });
    }
    obj.setCoords();
    this.canvas.requestRenderAll();
  }

  private onUp(e: TPointerEventInfo) {
    const from = this.emptyDrag;
    this.emptyDrag = null;
    if (from && !this.canvas.getActiveObjects().length && this.hintsLeft > 0) {
      // dragging again after a shape is drawn selects instead of drawing: say so rather than do nothing
      const d = e.scenePoint.subtract(from);
      if (Math.min(Math.abs(d.x), Math.abs(d.y)) * this.canvas.getZoom() > 12) {
        this.hintsLeft--;
        const tool = this.lastShape;
        this.onToast({
          text: tr('지금은 선택 도구입니다. 표시를 그리려면 도구를 고르세요', 'The Select tool is on. Pick a drawing tool to add a mark'),
          actions: [{ label: SHAPE_NAMES[tool], run: () => this.setTool(tool) }],
        });
      }
    }
    if (this.badgeDrag) {
      const { top, owner, moved } = this.badgeDrag;
      this.badgeDrag = null;
      this.canvas.setActiveObject(top);
      this.canvas.requestRenderAll();
      if (moved) this.commit();
      // a plain click jumps to the instruction (after mouse-up, or the canvas takes focus back)
      else if (owner.sid) setTimeout(() => this.onCreated(owner.sid!));
      return;
    }
    if (this.panning) {
      this.panning = null;
      this.canvas.setCursor(this.spaceDown ? 'grab' : 'default');
      return;
    }
    if (this.cropDrag) {
      this.cropDrag = null;
      const r = this.state.crop;
      if (r && (r.w < 4 || r.h < 4)) this.set({ crop: null });
      this.canvas.requestRenderAll();
      return;
    }
    if (!this.drawing) return;
    const { obj } = this.drawing;
    this.drawing = null;
    const tiny = obj instanceof Segment ? obj.measurement().distance < 4 : obj.getScaledWidth() < 4 || obj.getScaledHeight() < 4;
    if (tiny) {
      this.canvas.remove(obj);
      this.canvas.requestRenderAll();
      return;
    }
    this.afterCreate(obj);
    if (this.state.tool in SHAPE_NAMES) this.lastShape = this.state.tool as ShapeTool;
    this.setTool('select');
    this.canvas.setActiveObject(obj);
  }

  private onWheel(ev: WheelEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.ctrlKey || ev.metaKey) {
      const z = this.canvas.getZoom() * Math.pow(0.999, ev.deltaY * (ev.deltaMode === 1 ? 30 : 1));
      this.zoomTo(z, new Point(ev.offsetX, ev.offsetY));
    } else {
      this.canvas.relativePan(new Point(-ev.deltaX, -ev.deltaY));
    }
  }

  setSpace(down: boolean) {
    this.spaceDown = down;
    this.canvas.defaultCursor = down ? 'grab' : this.cursorFor(this.state.tool);
    this.canvas.setCursor(this.canvas.defaultCursor);
  }

  // ---------- creation ----------
  private baseProps(tool: Tool): Partial<FabricObject> {
    const numbered = this.state.style.numbered && !!NUMBERED_DEFAULT[tool];
    return { sid: uid(), numbered };
  }

  private createShape(tool: Tool, p: Point): FabricObject {
    const { color, strokeWidth } = this.state.style;
    const common = { left: p.x, top: p.y, width: 0, height: 0, ...this.baseProps(tool) };
    switch (tool) {
      case 'rect':
        return new Rect({ ...common, fill: '', stroke: color, strokeWidth, role: 'shape' });
      case 'ellipse':
        return new Ellipse({ ...common, rx: 0, ry: 0, fill: '', stroke: color, strokeWidth, role: 'shape' });
      case 'highlight':
        return new Rect({ ...common, fill: hexToRgba(color, 0.35), strokeWidth: 0, globalCompositeOperation: 'multiply', role: 'highlight' });
      case 'redact':
        return new Rect({ ...common, fill: '#000000', strokeWidth: 0, role: 'redact', lockRotation: true });
      case 'mosaic':
      case 'blur':
        return new Obscure({ ...common, mode: tool, amount: tool === 'mosaic' ? 14 : 10, role: tool });
      case 'arrow':
      case 'line':
      case 'measure':
        return new Segment([new Point(p.x, p.y), new Point(p.x, p.y)], {
          ...this.baseProps(tool),
          stroke: color,
          strokeWidth: tool === 'measure' ? Math.max(2, strokeWidth / 2) : strokeWidth,
          kind: tool,
          role: tool === 'measure' ? 'measure' : 'shape',
        });
      default:
        throw new Error(`no shape for ${tool}`);
    }
  }

  private afterCreate(obj: FabricObject) {
    obj.setCoords();
    if (obj.numbered && obj.sid) {
      const text = obj instanceof Segment && obj.kind === 'measure' ? measureText(obj.measurement(), this.state.dpr) : '';
      this.set({ instructions: [...this.state.instructions, { id: uid(), objectId: obj.sid, text }] });
    }
    this.commit();
    if (obj.numbered && obj.sid) this.onCreated(obj.sid);
  }

  // ---------- tools & style ----------
  private cursorFor(tool: Tool) {
    return tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair';
  }

  setTool(tool: Tool) {
    const c = this.canvas;
    if (tool !== 'select') c.discardActiveObject();
    c.isDrawingMode = tool === 'pen';
    if (tool === 'pen') {
      const b = new PencilBrush(c);
      b.color = this.state.style.color;
      b.width = this.state.style.strokeWidth;
      c.freeDrawingBrush = b;
    }
    c.selection = tool === 'select';
    c.skipTargetFind = tool !== 'select' && tool !== 'text';
    c.defaultCursor = this.cursorFor(tool);
    const leavingCrop = this.state.tool === 'crop' && tool !== 'crop';
    this.set({ tool, crop: tool === 'crop' ? this.state.crop : null });
    if (leavingCrop) {
      c.clearContext(c.contextTop);
      c.renderAll();
    }
    else c.requestRenderAll();
  }

  setStyle(patch: Partial<Style>) {
    const style = { ...this.state.style, ...patch };
    this.set({ style });
    if (this.canvas.freeDrawingBrush) {
      this.canvas.freeDrawingBrush.color = style.color;
      this.canvas.freeDrawingBrush.width = style.strokeWidth;
    }
    // apply to selection
    const objs = this.canvas.getActiveObjects();
    if (!objs.length || (patch.color === undefined && patch.strokeWidth === undefined)) return;
    for (const o of flatten(objs)) {
      if (o instanceof Group) continue;
      if (patch.color) {
        if (o.role === 'highlight') o.set({ fill: hexToRgba(patch.color, 0.35) });
        else if (o instanceof IText) o.set({ fill: patch.color });
        else if (o.role !== 'redact' && o.role !== 'mosaic' && o.role !== 'blur') o.set({ stroke: patch.color });
      }
      if (patch.strokeWidth && o.stroke && !(o instanceof IText)) o.set({ strokeWidth: patch.strokeWidth });
    }
    this.canvas.requestRenderAll();
    this.commit();
  }

  setOpacity(v: number) {
    for (const o of this.canvas.getActiveObjects()) if (o.role !== 'redact') o.set({ opacity: v });
    this.canvas.requestRenderAll();
    this.commit();
  }

  // ---------- image ----------
  private async decode(blob: Blob, id?: string): Promise<ImageRec> {
    const url = URL.createObjectURL(blob);
    const el = new Image();
    el.decoding = 'async';
    el.src = url;
    try {
      await el.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error(tr('이미지를 읽을 수 없습니다', 'This image cannot be read'));
    }
    const rec: ImageRec = { id: id ?? uid(), blob, url, el, width: el.naturalWidth, height: el.naturalHeight };
    this.images.set(rec.id, rec);
    return rec;
  }

  /** Adds a screenshot as a new page (or fills the current page if it is still empty). */
  async addImage(blob: Blob) {
    const rec = await this.decode(blob);
    const emptyHere = !this.imageId && this.canvas.getObjects().length === 0 && this.state.instructions.length === 0;
    if (!emptyHere) {
      this.syncPages();
      this.pages = [...this.pages, { ...emptyPage(), imageId: rec.id }];
      await this.showPage(this.pages.length - 1);
    } else this.applyImage(rec.id);
    this.fit();
    this.commit();
    return rec;
  }

  /** Swap the screenshot of the current page, keeping annotations (e.g. an updated capture). */
  async replaceImage(blob: Blob) {
    const rec = await this.decode(blob);
    this.applyImage(rec.id);
    this.fit();
    this.commit();
  }

  // ---------- pages ----------
  private livePage(): PageSnap {
    return {
      id: this.pages[this.pageIndex].id,
      imageId: this.imageId,
      objects: JSON.stringify(
        this.canvas
          .getObjects()
          .filter((o) => !(o instanceof IText) || o.text.trim()) // a text box just opened, nothing typed yet
          .map(toSceneObject),
      ),
      instructions: this.state.instructions,
      marks: this.markBoxes(),
    };
  }

  private markBoxes(): Record<string, MarkBox> | undefined {
    const img = this.currentImage;
    if (!img) return undefined;
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const out: Record<string, MarkBox> = {};
    for (const o of this.canvas.getObjects()) {
      if (!o.sid) continue;
      const b = sceneBounds(o);
      out[o.sid] = [r(b.left / img.width), r(b.top / img.height), r(b.right / img.width), r(b.bottom / img.height)];
    }
    return out;
  }

  /** Write the live canvas back into the page list (keeps object identity when unchanged). */
  private syncPages() {
    const live = this.livePage();
    if (!samePage(this.pages[this.pageIndex], live)) {
      this.pages = this.pages.slice();
      this.pages[this.pageIndex] = live;
    }
  }

  private publishPages() {
    const offset = this.pages.slice(0, this.pageIndex).reduce((n, p) => n + pending(p.instructions).length, 0);
    this.set({
      pages: this.pages.map((p, i) => ({
        id: p.id,
        imageId: p.imageId,
        count: pending(i === this.pageIndex ? this.state.instructions : p.instructions).length,
      })),
      pageIndex: this.pageIndex,
      numberOffset: offset,
    });
  }

  /** Shows page `i` of `pages`. Unreadable objects throw before anything on screen has changed. */
  private async showPage(i: number, pages = this.pages) {
    const p = pages[i];
    const objs = (await util.enlivenObjects(JSON.parse(p.objects))) as FabricObject[];
    this.pages = pages;
    this.pageIndex = i;
    this.restoring = true;
    try {
      this.canvas.discardActiveObject();
      this.canvas.remove(...this.canvas.getObjects());
      this.canvas.add(...objs);
      this.applyImage(p.imageId && this.images.has(p.imageId) ? p.imageId : null);
      this.set({ instructions: p.instructions, focusSid: null, selection: null });
    } finally {
      this.restoring = false;
    }
    this.publishPages();
    this.canvas.requestRenderAll();
  }

  async switchPage(i: number) {
    if (i === this.pageIndex || i < 0 || i >= this.pages.length) return;
    this.flushPending();
    this.syncPages();
    await this.showPage(i);
    this.history.replace({ pages: this.pages, pageIndex: i });
    this.fit();
  }

  async removePage(i: number) {
    if (this.pages.length <= 1) return this.clearAll();
    this.flushPending();
    this.syncPages();
    this.pages = this.pages.filter((_, k) => k !== i);
    await this.showPage(Math.min(i === this.pageIndex ? i : this.pageIndex - (i < this.pageIndex ? 1 : 0), this.pages.length - 1));
    this.fit();
    this.commit();
  }

  async movePage(from: number, to: number) {
    if (to < 0 || to >= this.pages.length || from === to) return;
    this.flushPending();
    this.syncPages();
    const cur = this.pages[this.pageIndex].id;
    this.pages = move(this.pages, from, to);
    this.pageIndex = this.pages.findIndex((p) => p.id === cur);
    this.publishPages();
    this.commit();
  }

  pageImage(i: number): ImageRec | null {
    const id = this.pages[i]?.imageId;
    return id ? (this.images.get(id) ?? null) : null;
  }

  /** All pages (live page synced) with their global number offsets. */
  allPages(): { page: PageSnap; offset: number; image: ImageRec | null }[] {
    this.syncPages();
    let offset = 0;
    return this.pages.map((page) => {
      const r = { page, offset, image: page.imageId ? (this.images.get(page.imageId) ?? null) : null };
      offset += pending(page.instructions).length;
      return r;
    });
  }

  private applyImage(id: string | null) {
    this.imageId = id;
    const rec = this.currentImage;
    setObscureSource(rec?.el ?? null);
    this.pixelCache = null;
    this.canvas.backgroundImage = rec
      ? new FabricImage(rec.el, { left: 0, top: 0, originX: 'left', originY: 'top', objectCaching: false })
      : undefined;
    this.set({ image: rec ? { width: rec.width, height: rec.height } : null });
    this.canvas.requestRenderAll();
  }

  // ---------- view ----------
  /**
   * `shiftY`: how far the stage's top edge moved on screen (e.g. the toolbar wrapped to a second
   * row in a narrower window). The view is panned back so the image stays put.
   */
  resize(w: number, h: number, shiftY = 0) {
    // still showing the whole image (nobody zoomed or panned): keep it whole, e.g. when the image list appears beside it
    const refit = w !== this.canvas.width && !this.drawing && this.fitted === this.canvas.viewportTransform.join();
    this.canvas.setDimensions({ width: w, height: h });
    if (refit) this.fit();
    else if (shiftY) this.canvas.relativePan(new Point(0, -shiftY));
    this.canvas.calcOffset();
    this.canvas.requestRenderAll();
  }

  fit() {
    const img = this.currentImage;
    if (!img) return;
    const pad = 24;
    const top = 40; // room for the properties of a selection (.propsbar)
    const W = this.canvas.width;
    const H = this.canvas.height;
    const z = Math.min((W - pad * 2) / img.width, (H - top - pad) / img.height, 1);
    this.canvas.setViewportTransform([z, 0, 0, z, (W - img.width * z) / 2, top + (H - top - pad - img.height * z) / 2]);
    this.fitted = this.canvas.viewportTransform.join();
    this.set({ zoom: z });
  }

  zoomTo(z: number, at?: Point) {
    z = Math.min(32, Math.max(0.05, z));
    this.canvas.zoomToPoint(at ?? new Point(this.canvas.width / 2, this.canvas.height / 2), z);
    this.set({ zoom: z });
  }

  // ---------- selection & object ops ----------
  private syncSelection() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return this.set({ selection: null, focusSid: null });
    const a = this.canvas.getActiveObject()!;
    const first = objs[0];
    const color = (first instanceof IText ? first.fill : first.stroke) as string | null;
    this.set({
      focusSid: objs.length === 1 ? (first.sid ?? null) : null,
      selection: {
        sids: objs.map((o) => o.sid!).filter(Boolean),
        count: objs.length,
        isGroup: a instanceof Group && !(a instanceof ActiveSelection),
        canGroup: a instanceof ActiveSelection,
        numbered: objs.every((o) => o.numbered),
        opacity: first.opacity ?? 1,
        color: typeof color === 'string' ? color : null,
        strokeWidth: first.strokeWidth || null,
        role: first.role ?? null,
        fontSize: objs.length === 1 && first instanceof IText ? Math.round(first.fontSize * (first.scaleY ?? 1)) : null,
        angle: objs.length === 1 && !(a instanceof Segment) ? ((Math.round(a.angle ?? 0) % 360) + 360) % 360 : null,
        hasMeasure: flatten(objs).some((o) => o instanceof Segment && o.kind === 'measure'),
        gap: objs.length === 2 ? gapBetween(...(objs.map((o) => sceneBox(o)) as [Box, Box])) : null,
        box: objs.length === 1 ? roundBox(a.getBoundingRect()) : null,
      },
    });
  }

  setFontSize(n: number) {
    if (!(n >= 4 && n <= 1000)) return;
    for (const o of this.canvas.getActiveObjects()) if (o instanceof IText) o.set({ fontSize: n / (o.scaleY || 1) });
    this.canvas.requestRenderAll();
    this.commit();
    this.syncSelection();
  }

  /** Rotate the single selected object around its centre (degrees). */
  setAngle(deg: number) {
    const o = this.canvas.getActiveObject();
    if (!o || this.canvas.getActiveObjects().length !== 1 || !Number.isFinite(deg)) return;
    o.rotate(((deg % 360) + 360) % 360);
    o.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
    this.syncSelection();
  }

  /** Screen scale for CSS px conversion; auto measurement texts follow. */
  setDpr(dpr: number, commit = true) {
    if (dpr === this.state.dpr) return;
    this.set({ dpr });
    if (commit) this.commit();
  }

  /** Move/resize the single selected object so its bounding box matches (image px). */
  setBox(patch: Partial<{ x: number; y: number; w: number; h: number }>) {
    const o = this.canvas.getActiveObject();
    if (!o || this.canvas.getActiveObjects().length !== 1) return;
    fitBox(o, patch);
    this.canvas.requestRenderAll();
    this.commit();
    this.syncSelection();
  }

  /** Align, distribute or size-match the selected objects (first selected = size reference). */
  alignSelection(op: AlignOp) {
    const objs = this.canvas.getActiveObjects();
    if (!canAlign(objs.length, op)) return;
    this.canvas.discardActiveObject(); // work in canvas coordinates, not selection-relative ones
    const boxes = objs.map((o) => {
      const r = o.getBoundingRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    align(boxes, op).forEach((c, i) => {
      const o = objs[i];
      if ((c.w || c.h) && !(o instanceof IText)) fitBox(o, { x: boxes[i].x, y: boxes[i].y, w: c.w, h: c.h });
      else {
        o.set({ left: o.left + c.dx, top: o.top + c.dy });
        o.setCoords();
      }
    });
    this.canvas.setActiveObject(new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.commit();
    this.syncSelection();
  }

  /** Panel → canvas link */
  focus(sid: string | null, select = true) {
    this.set({ focusSid: sid });
    if (select && sid) {
      const mark = this.findMark(sid);
      if (mark) this.canvas.setActiveObject(mark.top);
      else this.canvas.discardActiveObject();
    }
    this.canvas.requestRenderAll();
  }

  deleteSelection() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    const a = this.canvas.getActiveObject();
    if (a instanceof IText && a.isEditing) return;
    this.canvas.discardActiveObject();
    this.canvas.remove(...objs);
    this.commit();
  }

  async duplicate() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    const clones: FabricObject[] = [];
    for (const o of objs) {
      const c = await o.clone();
      const m = o.calcTransformMatrix();
      util.applyTransformToObject(c, m);
      c.set({ left: (c.left ?? 0) + 16, top: (c.top ?? 0) + 16 });
      for (const x of flatten([c])) x.sid = uid();
      clones.push(c);
    }
    this.canvas.discardActiveObject();
    this.canvas.add(...clones);
    const ins = [...this.state.instructions];
    for (const c of flatten(clones)) if (c.numbered && c.sid) ins.push({ id: uid(), objectId: c.sid, text: '' });
    this.set({ instructions: ins });
    this.canvas.setActiveObject(clones.length > 1 ? new ActiveSelection(clones, { canvas: this.canvas }) : clones[0]);
    this.commit();
  }

  group() {
    const a = this.canvas.getActiveObject();
    if (!(a instanceof ActiveSelection)) return;
    const objs = a.removeAll();
    this.canvas.discardActiveObject();
    this.canvas.remove(...objs);
    const g = new Group(objs);
    g.sid = uid();
    this.canvas.add(g);
    this.canvas.setActiveObject(g);
    this.commit();
  }

  ungroup() {
    const g = this.canvas.getActiveObject();
    if (!(g instanceof Group) || g instanceof ActiveSelection) return;
    const objs = g.removeAll();
    this.canvas.remove(g);
    this.canvas.add(...objs);
    this.canvas.setActiveObject(new ActiveSelection(objs, { canvas: this.canvas }));
    this.commit();
  }

  layer(dir: 'up' | 'down' | 'top' | 'bottom') {
    for (const o of this.canvas.getActiveObjects()) {
      if (dir === 'up') this.canvas.bringObjectForward(o);
      else if (dir === 'down') this.canvas.sendObjectBackwards(o);
      else if (dir === 'top') this.canvas.bringObjectToFront(o);
      else this.canvas.sendObjectToBack(o);
    }
    this.canvas.requestRenderAll();
    this.commit();
  }

  toggleNumbered() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return this.setStyle({ numbered: !this.state.style.numbered });
    const on = !objs.every((o) => o.numbered);
    let ins = [...this.state.instructions];
    for (const o of objs) {
      if (!o.sid) o.sid = uid();
      o.numbered = on;
      if (on && !ins.some((i) => i.objectId === o.sid)) ins.push({ id: uid(), objectId: o.sid, text: '' });
      if (!on) ins = ins.filter((i) => i.objectId !== o.sid);
    }
    this.set({ instructions: ins });
    this.commit();
    this.syncSelection();
  }

  nudge(dx: number, dy: number) {
    const a = this.canvas.getActiveObject();
    if (!a) return;
    a.set({ left: a.left + dx, top: a.top + dy });
    a.setCoords();
    this.canvas.requestRenderAll();
    this.syncSelection();
    this.commitSoon();
  }

  selectAll() {
    const objs = this.canvas.getObjects().filter((o) => o.visible !== false);
    if (!objs.length) return;
    this.setTool('select');
    this.canvas.setActiveObject(objs.length === 1 ? objs[0] : new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
  }

  // ---------- instructions ----------
  addInstruction() {
    const ins = { id: uid(), text: '' };
    this.set({ instructions: [...this.state.instructions, ins] });
    this.commit();
    return ins.id;
  }

  /** typing: update live, coalesce into one undo step */
  editInstruction(id: string, text: string) {
    this.set({ instructions: this.state.instructions.map((i) => (i.id === id ? { ...i, text } : i)), revision: this.state.revision + 1 });
    this.commitSoon();
  }

  /** The marked object, also inside a group. `top` is what sits on the canvas (the group, or the object itself). */
  private findMark(sid: string | undefined): { top: FabricObject; o: FabricObject } | null {
    if (!sid) return null;
    for (const top of this.canvas.getObjects()) {
      const o = flatten([top]).find((x) => x.sid === sid);
      if (o) return { top, o };
    }
    return null;
  }

  removeInstruction(id: string) {
    const ins = this.state.instructions.find((i) => i.id === id);
    if (!ins) return;
    const mark = this.findMark(ins.objectId);
    if (mark) {
      this.canvas.discardActiveObject();
      const { top, o } = mark;
      const parent = o === top ? null : (o.group as Group);
      if (parent) parent.remove(o);
      if (!parent || !flatten([top]).some((x) => !(x instanceof Group))) this.canvas.remove(top);
    }
    this.set({ instructions: this.state.instructions.filter((i) => i.id !== id), focusSid: null });
    this.commit();
  }

  setIntent(id: string, intent: Intent | undefined) {
    this.set({
      instructions: this.state.instructions.map((i) => {
        if (i.id !== id) return i;
        const next = { ...i, intent };
        if (!intent) delete next.intent;
        return next;
      }),
    });
    this.commit();
  }

  /** Check off / bring back an instruction; its mark is hidden while checked off (so it stays out of exports). */
  setDone(id: string, done: boolean) {
    const ins = this.state.instructions.find((i) => i.id === id);
    if (!ins || !!ins.done === done) return;
    const mark = this.findMark(ins.objectId);
    if (mark) {
      if (done && this.canvas.getActiveObjects().includes(mark.top)) this.canvas.discardActiveObject();
      mark.o.set({ visible: !done });
      for (let g = mark.o.group; g; g = g.group) g.set({ dirty: true });
    }
    this.set({
      instructions: this.state.instructions.map((i) => {
        if (i.id !== id) return i;
        const next: Instruction = { ...i, done: true };
        if (!done) delete next.done;
        return next;
      }),
      focusSid: done && ins.objectId === this.state.focusSid ? null : this.state.focusSid,
    });
    this.canvas.requestRenderAll();
    this.commit();
  }

  moveInstruction(from: number, to: number) {
    this.set({ instructions: move(this.state.instructions, from, to) });
    this.canvas.requestRenderAll();
    this.commit();
  }

  appendToFocused(text: string) {
    const sid = this.state.focusSid;
    const ins = this.state.instructions.find((i) => i.objectId === sid) ?? this.state.instructions.at(-1);
    if (!ins) return false;
    this.editInstruction(ins.id, ins.text ? `${ins.text} ${text}` : text);
    return true;
  }

  // ---------- eyedropper ----------
  sampleColor(p: Point): string | null {
    const img = this.currentImage;
    if (!img) return null;
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null;
    if (this.pixelCache?.id !== img.id) {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img.el, 0, 0);
      this.pixelCache = { id: img.id, ctx };
    }
    const [r, g, b] = this.pixelCache.ctx.getImageData(x, y, 1, 1).data;
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  private pickColor(p: Point) {
    const hex = this.sampleColor(p);
    if (!hex) return;
    const rgb = hexToRgb(hex);
    this.setStyle({ color: hex });
    this.onToast({
      text: `${hex.toUpperCase()} · rgb(${rgb.join(', ')}) · (${Math.floor(p.x)}, ${Math.floor(p.y)})`,
      actions: [
        { label: tr('HEX 복사', 'Copy HEX'), run: () => void navigator.clipboard.writeText(hex.toUpperCase()) },
        { label: tr('지시문에 추가', 'Add to instruction'), run: () => this.appendToFocused(`${tr('색상', 'Color')} ${hex.toUpperCase()}`) },
      ],
    });
  }

  // ---------- history ----------
  private snapshot(): Snapshot {
    this.syncPages();
    return { pages: this.pages, pageIndex: this.pageIndex };
  }

  private commitTimer: ReturnType<typeof setTimeout> | undefined;
  private commitSoon() {
    clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => this.commit(), 600);
  }

  commit() {
    if (this.restoring) return;
    clearTimeout(this.commitTimer);
    this.commitTimer = undefined;
    // keep instructions in sync with live objects
    const live = new Set(flatten(this.canvas.getObjects()).filter((o) => o.numbered && o.sid).map((o) => o.sid!));
    const instructions = prune(this.state.instructions, live);
    // numbered objects without instruction (e.g. after redo edge cases) get one
    const linked = new Set(instructions.map((i) => i.objectId));
    const missing = [...live].filter((s) => !linked.has(s)).map((s) => ({ id: uid(), objectId: s, text: '' }));
    let all = missing.length ? [...instructions, ...missing] : instructions;
    // measurement instructions follow their line while the auto text is untouched
    const measures = new Map(
      flatten(this.canvas.getObjects())
        .filter((o): o is Segment => o instanceof Segment && o.kind === 'measure' && !!o.sid)
        .map((o) => [o.sid!, measureText(o.measurement(), this.state.dpr)]),
    );
    if (measures.size)
      all = all.map((i) => {
        const t = i.objectId ? measures.get(i.objectId) : undefined;
        return t && isMeasureText(i.text) && i.text !== t ? { ...i, text: t } : i;
      });
    if (all !== this.state.instructions) this.set({ instructions: all });
    const snap = this.snapshot();
    const changed = this.history.push(snap, sameDoc);
    if (!changed) this.history.replace(snap);
    this.releaseImages();
    this.publishPages();
    this.set({
      revision: changed ? this.state.revision + 1 : this.state.revision,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      hasMeasurements: this.allPages().some(({ page }) => page.objects.includes('"kind":"measure"')),
    });
    this.canvas.requestRenderAll();
    if (changed) this.onCommit(); // leaving a field without editing it is not something to save
  }

  async undo() {
    this.flushPending();
    const s = this.history.undo();
    if (s) await this.restore(s);
  }
  async redo() {
    this.flushPending(); // text typed since the undo becomes its own step instead of vanishing
    const s = this.history.redo();
    if (s) await this.restore(s);
  }

  private flushPending() {
    if (this.commitTimer) this.commit();
  }

  /** Commits what is still being typed (instruction or text on the canvas), e.g. before the page closes. */
  flush() {
    const a = this.canvas.getActiveObject();
    if (this.commitTimer || (a instanceof IText && a.isEditing && a.text.trim())) this.commit();
  }

  /** Frees screenshots that no undo step refers to any more (the desktop app stays open for days). */
  private releaseImages() {
    const used = new Set<string>();
    for (const s of this.history.all()) for (const p of s.pages) if (p.imageId) used.add(p.imageId);
    // only ones that were in the history before: an image being added right now is not there yet
    for (const id of this.inHistory) {
      const rec = used.has(id) ? undefined : this.images.get(id);
      if (!rec) continue;
      URL.revokeObjectURL(rec.url);
      this.images.delete(id);
    }
    this.inHistory = used;
  }
  private inHistory = new Set<string>();

  private async restore(s: Snapshot, resetHistory = false) {
    await this.showPage(Math.max(0, Math.min(s.pageIndex, s.pages.length - 1)), s.pages);
    if (resetHistory) {
      this.history.reset(this.snapshot());
      this.releaseImages();
    }
    this.set({
      revision: this.state.revision + 1,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      hasMeasurements: s.pages.some((p) => p.objects.includes('"kind":"measure"')),
    });
    this.canvas.requestRenderAll();
    this.onCommit();
  }

  // ---------- persistence ----------
  serialize(): SavedDoc {
    const snap = this.snapshot();
    const used = new Set(snap.pages.map((p) => p.imageId).filter(Boolean));
    return {
      version: 2,
      images: [...used].flatMap((id) => {
        const rec = this.images.get(id!);
        return rec ? [{ id: id!, blob: rec.blob }] : [];
      }),
      pages: snap.pages,
      pageIndex: snap.pageIndex,
    };
  }

  /**
   * Accepts v2 (multi-page) and v1 (single image) documents. Returns how many screenshots could not
   * be read: their pages keep marks and instructions. Throws, changing nothing, when none can be read.
   */
  async hydrate(data: SavedDoc | LegacyDoc): Promise<number> {
    let doc: SavedDoc;
    if ('version' in data && data.version === 2) doc = data;
    else {
      const d = data as LegacyDoc;
      doc = {
        version: 2,
        images: d.image ? [d.image] : [],
        pages: [{ id: uid(), imageId: d.image?.id ?? null, objects: d.objects ?? '[]', instructions: d.instructions ?? [] }],
        pageIndex: 0,
      };
    }
    const failed: unknown[] = [];
    for (const im of doc.images) if (!this.images.has(im.id)) await this.decode(im.blob, im.id).catch((err) => failed.push(err));
    if (failed.length && failed.length === doc.images.length) throw failed[0];
    await this.restore({ pages: doc.pages.length ? doc.pages : [emptyPage()], pageIndex: doc.pageIndex }, true);
    this.fit();
    return failed.length;
  }

  clearAll() {
    this.canvas.discardActiveObject();
    this.canvas.remove(...this.canvas.getObjects());
    this.pages = [emptyPage()];
    this.pageIndex = 0;
    this.set({ instructions: [] });
    this.applyImage(null);
    this.commit();
  }

  // ---------- export ----------
  /** Renders image + annotations at the ORIGINAL image resolution, independent of zoom. */
  renderFull(): HTMLCanvasElement | null {
    const img = this.currentImage;
    if (!img) return null;
    const c = this.canvas;
    const vpt = [...c.viewportTransform] as TMat2D;
    const focus = this.state.focusSid;
    this.exporting = true;
    this.state = { ...this.state, focusSid: null };
    try {
      c.viewportTransform = [1, 0, 0, 1, 0, 0];
      return c.toCanvasElement(1, { width: img.width, height: img.height });
    } finally {
      c.viewportTransform = vpt;
      c.calcViewportBoundaries();
      this.exporting = false;
      this.state = { ...this.state, focusSid: focus };
      c.requestRenderAll();
    }
  }

  /**
   * Region of the current image as the user sees it in exports (redactions applied), at original
   * resolution — for OCR, so text hidden with 가리기 is never read back out.
   */
  renderRegion(r: IRect): HTMLCanvasElement | null {
    const full = this.renderFull();
    if (!full || r.w < 1 || r.h < 1) return null;
    const c = document.createElement('canvas');
    c.width = r.w;
    c.height = r.h;
    c.getContext('2d')!.drawImage(full, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    return c;
  }

  /** Numbered rectangle around `r` (image px) with its instruction text; leaves crop mode. */
  addNumberedRect(r: IRect, text: string) {
    if (this.state.tool === 'crop') this.setTool('select');
    const { color, strokeWidth } = this.state.style;
    const o = new Rect({ left: r.x, top: r.y, width: r.w, height: r.h, fill: '', stroke: color, strokeWidth, role: 'shape', sid: uid(), numbered: true });
    this.canvas.add(o);
    o.setCoords();
    this.set({ instructions: [...this.state.instructions, { id: uid(), objectId: o.sid!, text }] });
    this.commit();
    this.canvas.requestRenderAll();
    this.onCreated(o.sid!);
    return o.sid!;
  }

  /** 가리기 boxes (image px) added as one undo step, e.g. from the sensitive-text finder. */
  addRedactions(rects: IRect[]) {
    if (!rects.length) return;
    if (this.state.tool === 'crop') this.setTool('select');
    for (const r of rects) {
      const o = new Rect({ left: r.x, top: r.y, width: r.w, height: r.h, fill: '#000000', strokeWidth: 0, role: 'redact', lockRotation: true, sid: uid(), numbered: false });
      this.canvas.add(o);
      o.setCoords();
    }
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Render any page at original resolution (live page uses the main canvas). */
  async renderPage(i: number): Promise<HTMLCanvasElement | null> {
    if (i === this.pageIndex) return this.renderFull();
    const { page, offset, image } = this.allPages()[i] ?? {};
    if (!page || !image) return null;
    const sc = new StaticCanvas(undefined, { width: image.width, height: image.height, enableRetinaScaling: false });
    sc.backgroundImage = new FabricImage(image.el, { left: 0, top: 0, originX: 'left', originY: 'top' });
    const objs = (await util.enlivenObjects(JSON.parse(page.objects))) as FabricObject[];
    sc.add(...objs);
    sc.on('after:render', ({ ctx }) =>
      drawBadges(ctx, sc.getObjects(), { numbers: numberMap(page.instructions, offset), imgW: image.width, imgH: image.height, vpt: [1, 0, 0, 1, 0, 0] }),
    );
    // mosaic/blur and label sizes read the module-level source image; point it at this page while rendering
    setObscureSource(image.el);
    let out: HTMLCanvasElement;
    try {
      out = sc.toCanvasElement(1);
    } finally {
      setObscureSource(this.currentImage?.el ?? null);
    }
    void sc.dispose();
    return out;
  }

  async renderAllPages(): Promise<HTMLCanvasElement[]> {
    const out: HTMLCanvasElement[] = [];
    for (let i = 0; i < this.pages.length; i++) {
      const c = await this.renderPage(i);
      if (c) out.push(c);
    }
    return out;
  }

  dispose() {
    void this.canvas.dispose();
    for (const r of this.images.values()) URL.revokeObjectURL(r.url);
  }
}

export interface SavedDoc {
  version: 2;
  images: { id: string; blob: Blob }[];
  pages: PageSnap[];
  pageIndex: number;
}

export interface LegacyDoc {
  image: { id: string; blob: Blob } | null;
  objects: string;
  instructions: Instruction[];
}

/**
 * Object data in image coordinates. While several objects are selected Fabric keeps their position
 * relative to the selection; saving that would move them on the next undo, page switch or reload.
 */
function toSceneObject(o: FabricObject) {
  if (!(o.group instanceof ActiveSelection)) return o.toObject();
  const { left, top, angle, scaleX, scaleY, skewX, skewY, flipX, flipY } = o;
  util.addTransformToObject(o, o.group.calcOwnMatrix());
  try {
    return o.toObject();
  } finally {
    o.set({ left, top, angle, scaleX, scaleY, skewX, skewY, flipX, flipY });
  }
}

const roundBox = (b: { left: number; top: number; width: number; height: number }) => ({
  x: Math.round(b.left),
  y: Math.round(b.top),
  w: Math.round(b.width),
  h: Math.round(b.height),
});

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export /** Scene bounding box of an object, also when it sits inside an active selection. */
function sceneBox(o: FabricObject): Box {
  const pts = o.getCoords(); // absolute corners (incl. selection transform)
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Scale/move an object so its bounding box (incl. a non-scaling stroke) matches the patch. */
function fitBox(o: FabricObject, patch: Partial<{ x: number; y: number; w: number; h: number }>) {
  let br = o.getBoundingRect();
  for (let k = 0; k < 4 && !(o instanceof IText); k++) {
    if (patch.w && patch.w > 0 && br.width > 0) o.set({ scaleX: (o.scaleX ?? 1) * (patch.w / br.width) });
    if (patch.h && patch.h > 0 && br.height > 0) o.set({ scaleY: (o.scaleY ?? 1) * (patch.h / br.height) });
    o.setCoords();
    br = o.getBoundingRect();
    if ((!patch.w || Math.abs(br.width - patch.w) < 0.5) && (!patch.h || Math.abs(br.height - patch.h) < 0.5)) break;
  }
  o.set({ left: o.left + ((patch.x ?? br.left) - br.left), top: o.top + ((patch.y ?? br.top) - br.top) });
  o.setCoords();
}

function hexToRgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
