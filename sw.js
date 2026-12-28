// Service worker: caches the app shell so the app opens without internet.
// Change CACHE_VERSION when you change any app file.
const CACHE_VERSION = 'tindahan-sales-v10';
const APP_SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './css/data.css',
  './css/help.css',
  './css/report.css',
  './css/undo.css',
  './css/install.css',
  './js/app.js',
  './js/data-ui.js',
  './js/day-sheets.js',
  './js/help.js',
  './js/help-ui.js',
  './js/month-report.js',
  './js/undo.js',
  './js/offline.js',
  './js/db.js',
  './js/store.js',
  './js/ai-reader.js',
  './js/gemini.js',
  './js/photo.js',
  './js/scan.js',
  './js/scan-ui.js',
  './js/export.js',
  './js/backup.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: try the cached page first so the app opens offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(req))
    );
    return;
  }

  // Files: answer from cache, then refresh the cache in the background.
  event.respondWith(
    caches.match(req).then((cached) => {
      const fromNetwork = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fromNetwork;
    })
  );
});
