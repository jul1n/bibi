const CACHE_NAME = 'bibi-reader-v16';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './resources/icons/icon-192.png',
  './resources/icons/icon-512.png',
  './resources/styles/bibi.css',
  './resources/styles/bibi-enhancements.css',
  './resources/styles/fonts/MaterialIcons-Regular.woff2',
  './resources/fonts/atkinson-hyperlegible.css',
  './resources/fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  './resources/fonts/atkinson-hyperlegible-latin-400-italic.woff2',
  './resources/fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  './resources/fonts/atkinson-hyperlegible-latin-700-italic.woff2',
  './resources/fonts/atkinson-hyperlegible-latin-ext-400-normal.woff2',
  './resources/fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2',
  './wardrobe/everyday/bibi.dress.css',
  './resources/scripts/bibi.js',
  './resources/scripts/bibi-enhancements.js',
  './presets/default.js',
  './extensions/sanitizer.js',
  './extensions/extractor/at-once.js',
  './extensions/extractor/on-the-fly.js',
  './extensions/extractor/on-the-fly.bibi-zip-loader.worker.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_ASSETS.map((asset) =>
          cache.add(asset).catch(() => null)
        )
      )
    )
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

async function networkFirstAndCache(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html') || await cache.match('./');
      if (shell) return shell;
    }
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isDynamic =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('bookshelf.php') ||
    url.pathname.endsWith('.epub') ||
    url.pathname.includes('/covers/');

  if (isDynamic) {
    event.respondWith(networkFirstAndCache(event.request));
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response && response.ok && response.type === 'basic') {
        cache.put(event.request, response.clone()).catch(() => {});
      }
      return response;
    })
  );
});
