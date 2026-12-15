// Minimal SnapPrompt service worker. Bump VERSION to invalidate caches.
const VERSION = 'v2';
const CACHE = `snapprompt-${VERSION}`;
const ROOT = new URL('./', self.location).href;
const ASSETS = new URL('./assets/', self.location).pathname;
// OCR engine (worker + wasm core). Language data is kept by tesseract.js itself (IndexedDB).
const OCR = new URL('./ocr/', self.location).pathname;
const OCR_LANG = new URL('./ocr/lang/', self.location).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(ROOT)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('snapprompt-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(ROOT, copy));
          }
          return res;
        })
        .catch(() => caches.match(ROOT).then((r) => r || Response.error())),
    );
    return;
  }

  // network first so the worker and core always match the deployed version; the last copy is used offline
  if (url.pathname.startsWith(OCR) && !url.pathname.startsWith(OCR_LANG)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() => caches.match(url.pathname).then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith(ASSETS)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
