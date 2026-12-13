// Copies the OCR engine (tesseract.js worker + wasm core) and Korean/English data into public/ocr/
// so OCR runs fully on this site's own files: no CDN, nothing uploaded. Run before dev/build.
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve('public/ocr');
const nm = (p) => path.resolve('node_modules', p);
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js/LICENSE.md', 'LICENSE-tesseract.js.txt'],
  ['tesseract.js-core/LICENSE', 'LICENSE-tesseract-core.txt'],
  // LSTM-only cores (OEM 1): the worker picks one by CPU support
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz', 'lang/kor.traineddata.gz'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
];
await mkdir(path.join(out, 'lang'), { recursive: true });
let bytes = 0;
for (const [from, to] of files) {
  const src = nm(from);
  const dst = path.join(out, to);
  const [a, b] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
  if (!b || b.size !== a.size || b.mtimeMs < a.mtimeMs) await copyFile(src, dst);
  bytes += a.size;
}
const v = JSON.parse(await readFile(nm('tesseract.js/package.json'), 'utf8')).version;
console.log(`ocr: tesseract.js ${v}, ${files.length} files, ${(bytes / 1048576).toFixed(1)} MiB → public/ocr/`);
