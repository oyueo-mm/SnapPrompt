import { count, tr } from '../core/lang';
import { useEffect, useMemo, useRef, useState } from 'react';
import { changedRegions, diffMask, type Box } from '../core/diff';
import './compare.css';
import { Dialog } from './Dialog';

type Img = CanvasImageSource & { width: number; height: number };
type Mode = 'slider' | 'overlay' | 'diff';

interface Props {
  before: Img;
  after: Img;
  beforeLabel?: string;
  afterLabel?: string;
  onClose: () => void;
}

interface DiffResult {
  tint: HTMLCanvasElement;
  regions: Box[];
  scale: number;
}

const MAX_DIFF_PIXELS = 16_000_000;

function readPixels(src: Img, scale: number) {
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

function computeDiff(before: Img, after: Img): DiffResult {
  const big = Math.max(before.width * before.height, after.width * after.height) > MAX_DIFF_PIXELS;
  const scale = big ? 0.5 : 1;
  const a = readPixels(before, scale);
  const b = readPixels(after, scale);
  const r = diffMask(a, b);
  const tint = document.createElement('canvas');
  tint.width = r.width;
  tint.height = r.height;
  const tctx = tint.getContext('2d')!;
  const out = tctx.createImageData(r.width, r.height);
  for (let i = 0; i < r.mask.length; i++) {
    if (r.mask[i]) {
      const o = i * 4;
      out.data[o] = 229;
      out.data[o + 1] = 72;
      out.data[o + 2] = 77;
      out.data[o + 3] = 200;
    }
  }
  tctx.putImageData(out, 0, 0);
  const regions = changedRegions(r.mask, r.width, r.height, 16);
  return { tint, regions, scale };
}

export function Compare({ before, after, beforeLabel = tr('이전', 'Before'), afterLabel = tr('이후', 'After'), onClose }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>('slider');
  const [opacity, setOpacity] = useState(0.5);
  const [split, setSplit] = useState(0.5);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const dragging = useRef(false);

  const diff = useMemo(() => (mode === 'diff' ? computeDiff(before, after) : null), [mode, before, after]);
  const cached = useRef<DiffResult | null>(null);
  if (diff) cached.current = diff;
  const d = cached.current;

  const W = Math.max(before.width, after.width);
  const H = Math.max(before.height, after.height);
  const sameSize = before.width === after.width && before.height === after.height;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // layout: scale + origin of the image area inside the canvas (CSS px)
  const fit = useMemo(() => {
    if (!size.w || !size.h || !W || !H) return null;
    const s = Math.min(size.w / W, size.h / H);
    return { s, ox: (size.w - W * s) / 2, oy: (size.h - H * s) / 2 };
  }, [size, W, H]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !fit) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.imageSmoothingEnabled = fit.s < 1;
    const { s, ox, oy } = fit;
    const draw = (img: Img) => ctx.drawImage(img, ox, oy, img.width * s, img.height * s);

    if (mode === 'slider') {
      const sx = ox + split * W * s;
      draw(after);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, sx - ox, H * s);
      ctx.clip();
      draw(before);
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.fillRect(Math.round(sx) - 1, oy, 2, H * s);
      ctx.strokeStyle = '#2f80ed';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(sx) - 1.5, oy + 0.5, 3, H * s - 1);
    } else if (mode === 'overlay') {
      draw(before);
      ctx.globalAlpha = opacity;
      draw(after);
      ctx.globalAlpha = 1;
    } else if (d) {
      ctx.globalAlpha = 0.35;
      draw(before);
      ctx.globalAlpha = 1;
      const inv = 1 / d.scale;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(d.tint, ox, oy, d.tint.width * inv * s, d.tint.height * inv * s);
      ctx.strokeStyle = '#e5484d';
      ctx.lineWidth = 1;
      for (const r of d.regions) {
        ctx.strokeRect(
          Math.round(ox + r.x * inv * s) + 0.5,
          Math.round(oy + r.y * inv * s) + 0.5,
          Math.max(1, r.w * inv * s),
          Math.max(1, r.h * inv * s),
        );
      }
    }
  }, [mode, opacity, split, fit, size, before, after, d, W, H]);

  const moveTo = (clientX: number) => {
    const cv = canvasRef.current;
    if (!cv || !fit) return;
    const rect = cv.getBoundingClientRect();
    const v = (clientX - rect.left - fit.ox) / (W * fit.s);
    setSplit(Math.min(1, Math.max(0, v)));
  };

  const modes: [Mode, string][] = [
    ['slider', tr('슬라이더', 'Slider')],
    ['overlay', tr('겹쳐보기', 'Overlay')],
    ['diff', tr('차이', 'Difference')],
  ];

  return (
    <Dialog className="cmp" label={tr('전후 비교', 'Before and after')} onClose={onClose}>
      <div className="cmp-bar">
        {modes.map(([m, label]) => (
          <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {label}
          </button>
        ))}
        {mode === 'overlay' && (
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(opacity * 100)}
            aria-label={tr('이후 불투명도', 'Opacity of the after image')}
            onChange={(e) => setOpacity(Number(e.target.value) / 100)}
          />
        )}
        {mode === 'diff' && <span>{tr(`변경 영역 ${d ? d.regions.length : 0}곳`, count(d ? d.regions.length : 0, 'changed area'))}</span>}
        <span className="note">
          {beforeLabel} | {afterLabel}
        </span>
        {!sameSize && (
          <span className="warn">
            {tr('크기 다름', 'Different sizes')} {before.width}×{before.height} / {after.width}×{after.height}
          </span>
        )}
        <span className="sp" />
        <button onClick={onClose}>{tr('닫기 (Esc)', 'Close (Esc)')}</button>
      </div>
      <div className="cmp-stage" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={mode === 'slider' ? '' : 'nocur'}
          tabIndex={mode === 'slider' ? 0 : -1}
          role="slider"
          aria-label={tr('이전·이후 경계 위치', 'Divider between before and after')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(split * 100)}
          aria-hidden={mode !== 'slider'}
          onPointerDown={(e) => {
            if (mode !== 'slider') return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            moveTo(e.clientX);
          }}
          onPointerMove={(e) => dragging.current && moveTo(e.clientX)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          onKeyDown={(e) => {
            if (mode !== 'slider') return;
            const step = e.shiftKey ? 0.1 : 0.02;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setSplit((v) => Math.max(0, v - step));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setSplit((v) => Math.min(1, v + step));
            }
          }}
        />
      </div>
    </Dialog>
  );
}
