// Bump together with "bibi-enhancements.{css,js}?v=" (in index.html and SHELL_ASSETS below) at every deploy
// so the old cache is purged; versioned "?v=" requests also bypass stale cache entries online.
const CACHE_NAME = 'bibi-reader-v42';
// Books get their own cache, bounded: an EPUB can weigh up to 50 MB and the
// origin's storage quota is shared. Books can also be pinned/unpinned explicitly
// from the library UI.
const BOOKS_CACHE_NAME = 'bibi-books-v1';
const MAX_CACHED_BOOKS = 20;
const MAX_CACHED_BOOK_BYTES = 60 * 1024 * 1024;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './resources/icons/icon-192.png',
  './resources/icons/icon-512.png',
  './resources/styles/bibi.css',
  './resources/styles/bibi-enhancements.css?v=42',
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
  './resources/scripts/bibi-enhancements.js?v=42',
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
        // cache: 'reload' skips the browser's HTTP cache (scripts are cached for a week by .htaccess):
        // without it a new CACHE_NAME could be filled with the previous version of the files.
        SHELL_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== BOOKS_CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

async function cacheBook(request, response) {
  // Partial (206) responses cannot be stored; huge files are not worth it.
  if (response.status !== 200) return;
  // Without Content-Length (chunked answer) the size is unknown: not stored rather than unbounded.
  const length = Number(response.headers.get('Content-Length') || 0);
  if (!length || length > MAX_CACHED_BOOK_BYTES) return;
  const cache = await caches.open(BOOKS_CACHE_NAME);
  // Delete then put, so that the key order reflects the last use (LRU).
  await cache.delete(request, { ignoreSearch: true });
  await cache.put(request, response);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_CACHED_BOOKS; i++) {
    await cache.delete(keys[i]);
  }
}

async function networkFirstBook(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cacheBook(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cache = await caches.open(BOOKS_CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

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
  // Range requests (O.tryRangeRequest() probe on bibi.js AND on-the-fly extraction on .epub)
  // must bypass Cache Storage: returning a cached 200 breaks 206 detection and silently disables streaming.
  if (event.request.headers.has('Range')) return;
  // Session tokens (bookshelf.php?csrf=1), import and management scripts are never stored.
  if (url.searchParams.has('csrf') || url.pathname.endsWith('sanitize-epub.php') || url.pathname.endsWith('manage-book.php')) return;

  if (url.pathname.endsWith('.epub')) {
    event.respondWith(networkFirstBook(event.request));
    return;
  }

  const isDynamic =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('bookshelf.php') ||
    url.pathname.includes('/covers/');

  if (isDynamic) {
    event.respondWith(networkFirstAndCache(event.request));
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Versioned assets (?v=...) match their exact query first so a new ?v= (e.g. bibi-tts.js?v=<hash>
      // or a bumped ?v= in index.html) fetches fresh even if CACHE_NAME was forgotten, while still
      // falling back to ignoreSearch offline.
      const hasVersion = url.searchParams.has('v');
      const cached = await cache.match(event.request, hasVersion ? undefined : { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response && response.ok && response.type === 'basic') {
          cache.put(event.request, response.clone()).catch(() => {});
        }
        return response;
      } catch (err) {
        if (hasVersion) {
          const fallback = await cache.match(event.request, { ignoreSearch: true });
          if (fallback) return fallback;
        }
        throw err;
      }
    })
  );
});
