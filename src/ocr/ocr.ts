/**
 * On-device OCR (tesseract.js, Korean + English). The engine and language data are this site's own
 * files under ./ocr/ (scripts/copy-ocr.mjs): no CDN, no upload. Loaded only when first used.
 */
import type { Worker } from "tesseract.js";

let worker: Promise<Worker> | null = null;

export type OcrProgress = (stage: string, ratio: number) => void;
let progress: OcrProgress = () => {};

const STAGES: Record<string, string> = {
  "loading tesseract core": "엔진 불러오는 중",
  "initializing tesseract": "엔진 준비 중",
  "loading language traineddata": "한국어·영어 데이터 불러오는 중",
  "initializing api": "준비 중",
  "recognizing text": "인식 중",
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

/** Trim lines and collapse long blank runs. Words are left exactly as recognised. */
export function tidy(text: string): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
