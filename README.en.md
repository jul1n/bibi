# Bibi — Personal EPUB Reader (`jul1n/bibi`)

🇬🇧 **English** | 🇫🇷 [Version française](README.md)

A modernized, hardened, and slimmed-down fork of [Bibi v1.2.0](https://github.com/satorumurmur/bibi) tailored for self-hosted personal reading: PHP library with thumbnails, 100% offline PWA, reading themes, self-hosted accessible font, exportable annotations, and server-side EPUB sanitization — while preserving progressive HTTP streaming (`on-the-fly`).

---

## 1. Enhancements over `satorumurmur/bibi`

* **Dynamic Library (`bibi/bookshelf.php`)**:
  * Automatic indexing of `.epub` files (case-insensitive) and unpacked EPUB directories in `bibi-bookshelf/`.
  * OPF metadata extraction (title, author) and cached JPEG thumbnail generation (`240px`) in `bibi/covers/` with automatic cleanup of orphan cache files.
  * Instant title/author filtering, A–Z / Recent sorting, and a "Resume" banner displaying reading progress percentage.
* **Enhanced Reader UI (`bibi/resources/scripts/bibi-enhancements.js` & `.css`)**:
  * **Themes**: Auto (system), Light, Sepia, and Dark applied to both the UI and EPUB chapters.
  * **Reading comfort**: distraction-free Calm View, 1- or 2-column layout on wide screens, dedicated text-selection mode.
  * **Self-hosted accessible font**: **Atkinson Hyperlegible** (`.woff2` latin + latin-ext, 400/700, normal/italic, SIL OFL) bundled locally — zero external Google Fonts requests.
  * **In-book search**: match highlighting and previous/next navigation with automatic page switching in paged mode (`Bibi.focusOn`).
  * **Highlights & notes**: 4 highlight colors, attached notes, dedicated side panel, **Markdown (`.md`)** and **JSON (`.json`)** export.
  * **Multilingual UI (12 languages)** centralized in `__src/bibi/resources/locales/translations.json` (FR, EN, ZH, ES, HI, AR with RTL, PT, RU, JA, DE, KO, IT) with auto-detection, built-in language selector, and translation of Bibi's native menus.
* **100% Offline PWA (`bibi/sw.js` & `bibi/manifest.webmanifest`)**:
  * Installable on mobile and desktop (192px & 512px icons, built-in iOS install guide).
  * Service Worker (`bibi-reader-v15`) pre-caching the app shell, extensions (`sanitizer.js`, `on-the-fly.js`, `at-once.js`, worker), and fonts, while caching opened books and covers.
* **Server-side EPUB Import & Sanitization (`bibi/sanitize-epub.php`)**:
  * Spec-compliant EPUB repackaging (uncompressed `mimetype` first), removal of files unreferenced by the OPF manifest, DOM-based HTML/XHTML/SVG/CSS sanitization, and GD image re-encoding.

---

## 2. Security, Bug & Accessibility Fixes

### Security
* **Authentication & CSRF on `sanitize-epub.php`**: server upload is **disabled by default** until a token (`BIBI_UPLOAD_TOKEN` or `.bibi-secret.php`) is configured; verified with server token + PHP session CSRF token (`hash_equals`).
* **Zip-Bomb & Image-Bomb protection**: strict limits (50 MiB upload, 5,000 entries max, 20 MiB/entry, 150 MiB total uncompressed), bounded streaming reads (`getStream()`) defeating lying-header Zip Bombs, and `getimagesizefromstring()` checks (max 8000×8000 / 40 MP) prior to GD decoding.
* **Strict DOM sanitization**: replaced HTML/SVG regexes with `DOMDocument` (strips scripts, iframes, objects, `on*` handlers, `javascript:`/`vbscript:`/`data:` URIs, `@import`, `expression()`, and external URLs in `<style>` and `<use>`).
* **Core Bibi XSS fixes (`bibi.heart.js` & `extensions/sanitizer.js`)**: HTML-escaped OPF metadata in `h1` and covers, DOMPurify sanitization of navigation documents (`nav.xhtml` / `toc.ncx`), upgraded to **DOMPurify 3.5.1** (**0 vulnerabilities** in `npm audit --omit=dev`), blocked `<meta http-equiv>` and external `<link>` tags.
* **Server & HTTP hardening**: removed raw-byte fallback write in `bookshelf.php`, symlink traversal protection (`realpath`), atomic cache writes, strict Apache allowlist in `covers/.htaccess` (`^[a-f0-9]{32}\.jpg$`), PHP execution disabled in `covers/` and `bibi-bookshelf/`, tightened CSP (no `'unsafe-inline'`/`'unsafe-eval'` in `script-src`, added `frame-ancestors 'self'` and HSTS).

### Accessibility (WCAG)
* Dynamic `lang` attribute on `<html>` and removed `maximum-scale=1.0` from `<meta name="viewport">` to restore mobile pinch-to-zoom.
* Replaced clickable `<label tabindex="0">` and `<div>` elements with real keyboard-accessible `<button>` controls.
* Replaced `window.prompt()` / `window.alert()` with an accessible in-page modal (`role="dialog"`, `aria-modal="true"`, `Tab`/`Shift+Tab` focus trap, `Escape` dismissal, focus restoration).
* Added comprehensive `aria-label`s, `aria-live="polite"`, global `:focus-visible`, `@media (prefers-reduced-motion: reduce)`, and improved calm-mode contrast.

### Bug Fixes & Consistency
* **Fixed Webpack / Gulp build**: copies all fork files (`.htaccess`, PHP, SW, manifest, fonts, icons) preserving directory structure, removed duplicate `bibi.js` entry, and added Windows compatibility (`cross-env`).
* **Fixed Service Worker**: actually caches network responses for `bookshelf.php`, `covers/`, and `.epub`, resilient pre-caching (`Promise.allSettled`), `?book=...` navigation support, and automatic hiding of the server upload button when offline.
* **Highlights & reading**: chapter-scoped highlights with unique IDs, mutually exclusive Search and Notes panels (no overlap), preserved RTL/ZWJ characters and PNG alpha transparency in `sanitize-epub.php`, delegated exact position restore to Bibi's native mechanism (eliminating scroll conflicts).
* **i18n consistency**: unified FR/EN strings (`← Library`, `MB/KB/B` vs `Mo/Ko/o`, localized highlight colors, consistent `getPref`/`setPref`).

---

## 3. Measured Size Reduction (vs Upstream `satorumurmur/bibi`)

By removing legacy Internet Explorer 11 dead weight (796 KB `.alt.js` worker, legacy `.ttf`/`.woff`/`.eot` Material Icons formats, 11 IE11 polyfills, obsolete extensions `zine.js`, `analytics.js`, `unaccessibilizer.js`, and `presets/README.md` in production), targeting modern browsers (`not IE 11`, Terser `ecma: 2018`), and minifying `bibi-enhancements.*` through Webpack/Terser/cssnano:

| Metric | `satorumurmur/bibi` (upstream) | `jul1n/bibi` (before) | `jul1n/bibi` (current) | Final Delta |
| --- | ---: | ---: | ---: | ---: |
| **`__src/bibi` sources** *(excl. samples)* | 1,898 KB (77 files) | 2,113 KB (96 files) | **1,309 KB** (89 files) | **-31% vs upstream** |
| **Full `__dist/bibi` distribution** | ~2,310 KB raw | 2,492 KB raw / 1,019 KB gzip | **1,231 KB raw / 516 KB gzip** | **-1,261 KB (-50.6%)** |
| **Compiled `bibi.js`** | ~215 KB raw | 216.4 KB raw / 60.3 KB gzip | **197.5 KB raw / 57.2 KB gzip** | **-18.9 KB** |
| **`bibi-enhancements.js` + `.css`** | — | 77.2 KB raw / 18.5 KB gzip | **52.5 KB raw / 15.2 KB gzip** | **-32% raw** |
| **First-load network payload (`on-the-fly`)** | ~406 KB raw / **~103 KB gzip** | ~487 KB raw / ~123 KB gzip | **430 KB raw / 113 KB gzip** | **+10 KB gzip** *(for all enhancements + PWA)* |
| **Runtime dependencies (`package.json`)** | 17 packages | 17 packages | **6 packages** | **-11 deps** *(0 vulnerabilities)* |

---

## 4. Execution Speed & Performance Gains

* **Cold start**: targeting ES2018 trims ~19 KB from `bibi.js`, eliminates ES5 Babel helpers and conditional polyfill loading; the minified `bibi-enhancements.js` (12 KB gzip, zero-framework vanilla JS) adds under **2–5 ms** of parse/eval time.
* **Warm start (subsequent loads)**: **significantly faster than upstream Bibi** thanks to the Service Worker serving the shell, extensions, fonts, and previously opened books directly from Cache Storage (~0 ms network latency, full offline support).
* **Runtime reading smoothness**:
  * `MutationObserver` scoped strictly to `#bibi-main` inspecting only `addedNodes` (no global `querySelectorAll('iframe')` on slider or menu updates).
  * Highlight restoration optimized to a **single `TreeWalker` pass per chapter** ($O(N_{\text{nodes}} + N_{\text{notes}})$ in reverse document order) instead of re-walking the DOM per highlight.
  * Progressive HTTP streaming (`on-the-fly.js` + `worker.js`) preserved for fast loading of large EPUBs.

---

## 5. Setup & Deployment

### Server requirements (optional for library & upload)
* **PHP 7.4+ / 8.x** with `zip` (`ZipArchive`), `gd`, `dom` (`DOMDocument`), and `simplexml` extensions.
* Web server write permissions on `bibi/covers/` (and `bibi-bookshelf/` only if server upload is enabled).
* **Enabling server upload (`sanitize-epub.php`)**: disabled by default. Set the `BIBI_UPLOAD_TOKEN` environment variable or copy `bibi/.bibi-secret.php.example` to `bibi/.bibi-secret.php` (gitignored) with a strong random token.

### Build from source
```bash
npm install
npm run build
```
Production-ready files are generated in `__dist/` (`__dist/bibi/` and `__dist/bibi-bookshelf/`).

---

## 6. License & Credits

* **Bibi**: © [Satoru Matsushima](https://string-letters.com) ([@satorumurmur](https://github.com/satorumurmur/bibi)) — [MIT License](LICENSE).
* **Atkinson Hyperlegible**: Braille Institute — [SIL Open Font License 1.1](__src/bibi/resources/fonts/OFL-LICENSE.txt).
* Bundled libraries: `sML.js` (MIT), `DOMPurify` (Apache-2.0 / MPL-2.0), `JSZip` & `JSZipUtils` (MIT / GPLv3), `bibi-zip-loader` (MIT), `Material Icons` (Apache-2.0).
