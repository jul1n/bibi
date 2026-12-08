const CACHE_NAME = 'bibi-reader-v14';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './resources/icons/icon-192.png',
  './resources/icons/icon-512.png',
  './resources/styles/bibi.css',
  './resources/styles/bibi-enhancements.css',
  './wardrobe/everyday/bibi.dress.css',
  './resources/scripts/bibi.js',
  './resources/scripts/bibi-enhancements.js',
  './presets/default.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('bookshelf.php') || url.pathname.endsWith('.epub')) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
