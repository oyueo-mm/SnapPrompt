/**
 * On-device OCR (tesseract.js, Korean + English). The engine and language data are this site's own
 * files under ./ocr/ (scripts/copy-ocr.mjs): no CDN, no upload. Loaded only when first used.
 */
import { tr } from '../core/lang';
import type { Worker } from "tesseract.js";
import type { OcrWord } from "../core/sensitive";

let worker: Promise<Worker> | null = null;

export type OcrProgress = (stage: string, ratio: number) => void;
let progress: OcrProgress = () => {};

const STAGES: Record<string, string> = {
  "loading tesseract core": tr('엔진 불러오는 중', 'Loading the engine'),
  "initializing tesseract": tr('엔진 준비 중', 'Preparing the engine'),
  "loading language traineddata": tr('한국어·영어 데이터 불러오는 중', 'Loading Korean and English data'),
  "initializing api": tr('준비 중', 'Preparing'),
  "recognizing text": tr('인식 중', 'Reading'),
};

function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    const base = new URL("./ocr/", document.baseURI).href;
    return createWorker(["kor", "eng"], OEM.LSTM_ONLY, {
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: `${base}lang`,
      workerBlobURL: false,
      logger: (m: { status: string; progress: number }) =>
        progress(STAGES[m.status] ?? m.status, m.progress),
    });
  })().catch((e) => {
    worker = null; // retry on the next attempt
    throw e;
  });
  return worker;
}

/** Text in the image (lines kept). */
export async function recognize(
  img: HTMLCanvasElement,
  onProgress: OcrProgress = () => {},
): Promise<string> {
  progress = onProgress;
  try {
    const w = await getWorker();
    const { data } = await w.recognize(img);
    return tidy(data.text);
  } finally {
    progress = () => {};
  }
}

/**
 * Words with their boxes (image px), grouped by line. Small screenshots are read at 2x, which helps
 * with UI-sized text; boxes are mapped back to the original size.
 */
export async function recognizeLines(
  img: HTMLCanvasElement,
  onProgress: OcrProgress = () => {},
): Promise<OcrWord[][]> {
  const scale = Math.max(img.width, img.height) < 2000 ? 2 : 1;
  let src = img;
  if (scale > 1) {
    src = document.createElement("canvas");
    src.width = img.width * scale;
    src.height = img.height * scale;
    const ctx = src.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, src.width, src.height);
  }
  progress = onProgress;
  try {
    const w = await getWorker();
    const { data } = await w.recognize(src, {}, { blocks: true });
    const lines: OcrWord[][] = [];
    for (const b of data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines)
          lines.push(
            l.words
              .filter((wd) => wd.text.trim())
              .map((wd) => ({
                text: wd.text.trim(),
                box: {
                  x: Math.floor(wd.bbox.x0 / scale),
                  y: Math.floor(wd.bbox.y0 / scale),
                  w: Math.ceil((wd.bbox.x1 - wd.bbox.x0) / scale),
                  h: Math.ceil((wd.bbox.y1 - wd.bbox.y0) / scale),
                },
              })),
          );
    return lines;
  } finally {
    progress = () => {};
  }
}

/** Trim lines and collapse long blank runs. Words are left exactly as recognised. */
export function tidy(text: string): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
