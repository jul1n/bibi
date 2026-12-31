// Bump together with "bibi-enhancements.{css,js}?v=" (in index.html and SHELL_ASSETS below) at every deploy
// so the old cache is purged; versioned "?v=" requests also bypass stale cache entries online.
const CACHE_NAME = 'bibi-reader-v51';
// Books get their own cache, bounded: an EPUB can weigh up to 50 MB and the
// origin's storage quota is shared. Books can also be pinned/unpinned explicitly
// from the library UI.
const BOOKS_CACHE_NAME = 'bibi-books-v1';
const MAX_CACHED_BOOKS = 20;
const MAX_CACHED_BOOK_BYTES = 60 * 1024 * 1024;
// Covers live in the shell cache: bounded too (a library of hundreds of books would fill it).
const MAX_CACHED_COVERS = 200;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './resources/icons/icon-192.png',
  './resources/icons/icon-512.png',
  './resources/styles/bibi.css',
  './resources/styles/bibi-enhancements.css?v=51',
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
  './resources/scripts/bibi-enhancements.js?v=51',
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

/**
 * Keeps the worker alive until a background write or cleanup of the cache is over: the browser may otherwise stop
 * it as soon as the page has its answer. A failed write (quota...) never fails the page.
 */
function inBackground(event, promise) {
  event.waitUntil(promise.catch(() => {}));
}

async function networkFirstBook(event) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      inBackground(event, cacheBook(request, response.clone()));
    }
    return response;
  } catch (err) {
    const cache = await caches.open(BOOKS_CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

/** Keeps only the newest MAX_CACHED_COVERS covers (Cache Storage lists keys in insertion order). */
async function trimCovers(cache) {
  const covers = (await cache.keys()).filter((r) => new URL(r.url).pathname.includes('/covers/'));
  for (let i = 0; i < covers.length - MAX_CACHED_COVERS; i++) await cache.delete(covers[i]);
}

async function storeCover(cache, request, response) {
  // Delete then put: the cover moves to the end of the key order (last used), then the oldest go.
  await cache.delete(request, { ignoreSearch: true });
  await cache.put(request, response);
  await trimCovers(cache);
}

async function networkFirstAndCache(event) {
  const request = event.request;
  const cache = await caches.open(CACHE_NAME);
  // Every "?book=…" page is the same index.html: stored once under the page's address without its
  // query, not once per book and per position in it (the cache would otherwise grow without end).
  const isNavigation = request.mode === 'navigate';
  const key = isNavigation ? new URL(request.url).origin + new URL(request.url).pathname : request;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic' && !response.redirected) {
      const isCover = new URL(request.url).pathname.includes('/covers/');
      inBackground(event, isCover ? storeCover(cache, request, response.clone()) : cache.put(key, response.clone()));
    }
    return response;
  } catch (err) {
    const cached = await cache.match(key, isNavigation ? { ignoreSearch: true } : undefined);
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
  // Session tokens (bookshelf.php?csrf=1), import, management, Kobo and X-Ray scripts are never stored.
  if (url.searchParams.has('csrf') || url.pathname.endsWith('sanitize-epub.php') || url.pathname.endsWith('manage-book.php') || url.pathname.endsWith('kobo.php') || url.pathname.endsWith('xray.php') || url.pathname.includes('/kobo/')) return;

  if (url.pathname.endsWith('.epub')) {
    event.respondWith(networkFirstBook(event));
    return;
  }

  const isDynamic =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('bookshelf.php') ||
    url.pathname.includes('/covers/');

  if (isDynamic) {
    event.respondWith(networkFirstAndCache(event));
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
          inBackground(event, cache.put(event.request, response.clone()));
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
