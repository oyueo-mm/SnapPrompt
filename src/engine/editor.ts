import {
  ActiveSelection,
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
import { formatMeasurement, move, numberMap, prune, uid } from '../core/instructions';
import type { Instruction, Style, Tool } from '../core/types';
import { drawBadges, flatten } from './badges';
import { Obscure, type Role, Segment, setObscureSource } from './shapes';

export interface ImageRec {
  id: string;
  blob: Blob;
  url: string;
  el: HTMLImageElement;
  width: number;
  height: number;
}

interface Snapshot {
  imageId: string | null;
  objects: string; // JSON array; string so equality is cheap
  instructions: Instruction[];
}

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
  /** bumps on every content change; used to tell whether the clipboard is stale */
  revision: number;
}

export type Toast = { text: string; kind?: 'ok' | 'warn' | 'error'; actions?: { label: string; run: () => void }[] };

const NUMBERED_DEFAULT: Partial<Record<Tool, boolean>> = { rect: true, ellipse: true, arrow: true, pen: true, measure: true };
const DRAG_TOOLS: Tool[] = ['rect', 'ellipse', 'arrow', 'line', 'highlight', 'redact', 'mosaic', 'blur', 'measure'];

export class Editor {
  readonly canvas: Canvas;
  private listeners = new Set<() => void>();
  private state: EditorState;
  private history = new History<Snapshot>({ imageId: null, objects: '[]', instructions: [] });
  private images = new Map<string, ImageRec>();
  private imageId: string | null = null;
  private drawing: { obj: FabricObject; start: Point } | null = null;
  private panning: { last: Point } | null = null;
  private spaceDown = false;
  private restoring = false;
  private exporting = false;
  private pixelCache: { id: string; ctx: CanvasRenderingContext2D } | null = null;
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
      revision: 0,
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
      const img = this.currentImage;
      if (!img) return;
      drawBadges(ctx, c.getObjects(), {
        numbers: numberMap(this.state.instructions),
        imgW: img.width,
        imgH: img.height,
        emphasis: this.exporting || !this.state.focusSid ? undefined : new Set([this.state.focusSid]),
        vpt: c.viewportTransform as TMat2D,
      });
    });
    c.on('mouse:down', (e) => this.onDown(e));
    c.on('mouse:move', (e) => this.onMove(e));
    c.on('mouse:up', () => this.onUp());
    c.on('mouse:wheel', (e) => this.onWheel(e.e as WheelEvent));
    c.on('object:modified', () => this.commit());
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

  private onDown(e: TPointerEventInfo) {
    const ev = e.e as MouseEvent;
    if (this.spaceDown || ev.button === 1) {
      this.panning = { last: new Point(ev.clientX, ev.clientY) };
      this.canvas.setCursor('grabbing');
      return;
    }
    if (!this.currentImage) return;
    const p = e.scenePoint;
    const tool = this.state.tool;
    if (tool === 'eyedropper') return this.pickColor(p);
    if (tool === 'text') {
      if (e.target instanceof IText) return;
      const img = this.currentImage;
      const t = new IText('', {
        left: p.x,
        top: p.y,
        fill: this.state.style.color,
        fontSize: Math.max(18, Math.round(img.width / 70)),
        fontFamily: 'system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif',
        fontWeight: '600',
        ...this.baseProps('text'),
      });
      this.canvas.add(t);
      this.canvas.setActiveObject(t);
      t.enterEditing();
      this.setTool('select');
      return;
    }
    if (!DRAG_TOOLS.includes(tool)) return;
    const obj = this.createShape(tool, p);
    this.drawing = { obj, start: p };
    this.canvas.add(obj);
  }

  private onMove(e: TPointerEventInfo) {
    const ev = e.e as MouseEvent;
    if (this.panning) {
      const now = new Point(ev.clientX, ev.clientY);
      this.canvas.relativePan(now.subtract(this.panning.last));
      this.panning.last = now;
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

  private onUp() {
    if (this.panning) {
      this.panning = null;
      this.canvas.setCursor(this.spaceDown ? 'grab' : 'default');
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
      const text = obj instanceof Segment && obj.kind === 'measure' ? `측정: ${formatMeasurement(obj.measurement())}` : '';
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
    c.requestRenderAll();
    this.set({ tool });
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
  async loadImage(blob: Blob, opts: { keepObjects?: boolean; id?: string; silent?: boolean } = {}) {
    const url = URL.createObjectURL(blob);
    const el = new Image();
    el.decoding = 'async';
    el.src = url;
    try {
      await el.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error('이미지를 읽을 수 없습니다');
    }
    const rec: ImageRec = { id: opts.id ?? uid(), blob, url, el, width: el.naturalWidth, height: el.naturalHeight };
    this.images.set(rec.id, rec);
    if (!opts.keepObjects) {
      this.canvas.remove(...this.canvas.getObjects());
      this.set({ instructions: [] });
    }
    this.applyImage(rec.id);
    this.fit();
    if (!opts.silent) this.commit();
    return rec;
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
  resize(w: number, h: number) {
    this.canvas.setDimensions({ width: w, height: h });
    this.canvas.requestRenderAll();
  }

  fit() {
    const img = this.currentImage;
    if (!img) return;
    const pad = 24;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const z = Math.min((W - pad * 2) / img.width, (H - pad * 2) / img.height, 1);
    this.canvas.setViewportTransform([z, 0, 0, z, (W - img.width * z) / 2, (H - img.height * z) / 2]);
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
      },
    });
  }

  /** Panel → canvas link */
  focus(sid: string | null, select = true) {
    this.set({ focusSid: sid });
    if (select && sid) {
      const o = this.canvas.getObjects().find((x) => x.sid === sid);
      if (o) this.canvas.setActiveObject(o);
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
    this.commitSoon();
  }

  selectAll() {
    const objs = this.canvas.getObjects();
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

  removeInstruction(id: string) {
    const ins = this.state.instructions.find((i) => i.id === id);
    if (!ins) return;
    if (ins.objectId) {
      const o = this.canvas.getObjects().find((x) => x.sid === ins.objectId);
      if (o) {
        this.canvas.discardActiveObject();
        this.canvas.remove(o);
      }
    }
    this.set({ instructions: this.state.instructions.filter((i) => i.id !== id), focusSid: null });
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
        { label: 'HEX 복사', run: () => void navigator.clipboard.writeText(hex.toUpperCase()) },
        { label: '지시문에 추가', run: () => this.appendToFocused(`색상 ${hex.toUpperCase()}`) },
      ],
    });
  }

  // ---------- history ----------
  private snapshot(): Snapshot {
    return {
      imageId: this.imageId,
      objects: JSON.stringify(this.canvas.getObjects().map((o) => o.toObject())),
      instructions: this.state.instructions,
    };
  }

  private commitTimer: ReturnType<typeof setTimeout> | undefined;
  private commitSoon() {
    clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => this.commit(), 600);
  }

  commit() {
    if (this.restoring) return;
    clearTimeout(this.commitTimer);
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
        .map((o) => [o.sid!, `측정: ${formatMeasurement(o.measurement())}`]),
    );
    if (measures.size)
      all = all.map((i) => {
        const t = i.objectId ? measures.get(i.objectId) : undefined;
        return t && i.text.startsWith('측정: ') && !i.text.includes('\n') && i.text !== t ? { ...i, text: t } : i;
      });
    if (all !== this.state.instructions) this.set({ instructions: all });
    const changed = this.history.push(this.snapshot(), (a, b) => a.objects === b.objects && a.instructions === b.instructions && a.imageId === b.imageId);
    this.set({
      revision: changed ? this.state.revision + 1 : this.state.revision,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      hasMeasurements: flatten(this.canvas.getObjects()).some((o) => o.role === 'measure'),
    });
    this.canvas.requestRenderAll();
    this.onCommit();
  }

  async undo() {
    this.flushPending();
    const s = this.history.undo();
    if (s) await this.restore(s);
  }
  async redo() {
    const s = this.history.redo();
    if (s) await this.restore(s);
  }

  private flushPending() {
    if (this.commitTimer) this.commit();
  }

  private async restore(s: Snapshot, resetHistory = false) {
    this.restoring = true;
    try {
      this.canvas.discardActiveObject();
      this.canvas.remove(...this.canvas.getObjects());
      const objs = (await util.enlivenObjects(JSON.parse(s.objects))) as FabricObject[];
      this.canvas.add(...objs);
      if (s.imageId !== this.imageId) this.applyImage(s.imageId && this.images.has(s.imageId) ? s.imageId : null);
      this.set({ instructions: s.instructions, focusSid: null, selection: null });
    } finally {
      this.restoring = false;
    }
    if (resetHistory) this.history.reset(this.snapshot());
    this.set({
      revision: this.state.revision + 1,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      hasMeasurements: flatten(this.canvas.getObjects()).some((o) => o.role === 'measure'),
    });
    this.canvas.requestRenderAll();
    this.onCommit();
  }

  // ---------- persistence ----------
  serialize() {
    const img = this.currentImage;
    return { image: img ? { id: img.id, blob: img.blob } : null, ...this.snapshot() };
  }

  async hydrate(data: { image: { id: string; blob: Blob } | null; objects: string; instructions: Instruction[] }) {
    if (data.image) await this.loadImage(data.image.blob, { id: data.image.id, silent: true });
    await this.restore({ imageId: data.image?.id ?? null, objects: data.objects, instructions: data.instructions }, true);
  }

  clearAll() {
    this.canvas.discardActiveObject();
    this.canvas.remove(...this.canvas.getObjects());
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

  dispose() {
    void this.canvas.dispose();
    for (const r of this.images.values()) URL.revokeObjectURL(r.url);
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hexToRgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
