# Bibi — Personal EPUB Reader (`jul1n/bibi`)

🇬🇧 **English** | 🇫🇷 [Version française](README.md)

A modernized, hardened, and slimmed-down fork of [Bibi v1.2.0](https://github.com/satorumurmur/bibi) tailored for self-hosted personal reading: PHP library with thumbnails, 100% offline PWA, reading themes, self-hosted accessible font, exportable annotations, and server-side EPUB sanitization — while preserving progressive HTTP streaming (`on-the-fly`).


## 🔊 New: read aloud

Bibi now reads the book aloud with the voices already on the device, with no account and no online service. The sentence being read is highlighted and pages turn by themselves.

<table>
  <tr>
    <td width="66%"><img alt="Read aloud on a PC: the sentence being read is highlighted, the player floats over the text" src="docs/images/lecture-voix-haute-pc.png"></td>
    <td width="34%"><img alt="Full-screen mode on a phone: book cover, current sentence and large buttons" src="docs/images/lecture-voix-haute-mobile.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>On a PC: the sentence being read is highlighted</sub></td>
    <td align="center"><sub>On a phone: full-screen mode</sub></td>
  </tr>
</table>

* **Best voices first.** Bibi ranks voices by keywords, because their names change from one device to another: Edge's *Multilingual* and *Natural* voices, iOS and macOS *Premium* and *Enhanced* voices, Samsung voices and Google network voices. **🗣 Next voice** tries the next one.
* **A player that stays out of the way.** The panel is semi-transparent and can be moved with the ⠿ handle or the keyboard. It shrinks to a small pill (▁) or goes **full screen (⛶)**, like an audio player, with the book cover.
* **×1.3 speed by default**, from ×0.75 to ×2, plus a **sleep timer** (10 / 20 / 30 min or end of chapter). Bibi remembers the chosen speed and, for each language, the voice.
* **On Android**, **❔ Other voices?** explains how to install better voices in the phone settings.
* **Light:** 40 KB (16 KB compressed), loaded only the first time 🔊 is pressed.

> The voices offered depend on the browser. On Android, Chrome and Firefox only offer one voice per language: the one set in the phone's text-to-speech settings.

## 📊 At a glance (compared with the original Bibi)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/kpi-en-dark.svg">
  <img alt="186 known flaws down to 0, 14 original bugs fixed, 68% fewer bytes, .epub reader from 467 to 10 KB" src="docs/images/kpi-en-light.svg" width="900">
</picture>

---

## 1. Enhancements over `satorumurmur/bibi`

* **Dynamic Library (`bibi/bookshelf.php`)**:
  * Automatic indexing of `.epub` files (case-insensitive) and unpacked EPUB directories in `bibi-bookshelf/`.
  * OPF metadata extraction (title, author) and cached JPEG thumbnail generation (`240px`) in `bibi/covers/` with automatic cleanup of orphan cache files.
  * Minimal icon-based library toolbar (collapsible search, filters hidden by default, `⇅` sort with brief toast, theme, SVG flag language picker, profile, `+` add), reading-status filters (**All / Reading / Unread / Finished / Offline**), clean book covers (title, author, thin progress bar, discreet `✓` offline mark), **swipeable text-only recent-readings carousel** (book name + progress, no thumbnail) with an **audio resume widget** (exact sentence memory), **book context menu / action sheet** (scroll-safe mobile long-press, desktop right-click, or `⋮` outside installed PWA mode), **footer offline cache bar**, **EPUB download** (toggled via `ENABLE_EPUB_DOWNLOAD` at the top of `bibi-enhancements.js`), **authenticated library management** (`bibi/manage-book.php`), and **full reader profile backup/restore (JSON)**.
* **Enhanced Reader UI (`bibi/resources/scripts/bibi-enhancements.js` & `.css`)**:
  * **Minimal 4-icon reader dock (`🔍`, `Aa`, `🔊`, `⋯`) & center-tap chrome toggle**: tapping the center of the page shows/hides all chrome (Kindle / Apple Books style), slimmed Bibi top bar (**← Library**, **TOC**, **Bookmarks**, **Settings**), and a `⋯` overflow menu for *Notes*, *Offline*, *Download EPUB*, and *Selection mode*.
  * **Unified appearance & typography panel (`Aa`)**: **5 themes** (Auto, Light, Sepia, Dark, **OLED Black `#000000`**), font choice (Book, Atkinson Hyperlegible, Serif, Sans), text size (75%–175%), line height, margins, 1- or 2-column layout on reflowable books, **night brightness dimmer** (50%–100%), **remaining reading time** (chapter & book), **fullscreen illustration/SVG zoom** (lightbox), and **keyboard shortcuts** (`T`, `N`, `A`, `C`, `D`, `F`, `V`, `?` + help toggled by any other key).
  * **Self-hosted accessible font**: **Atkinson Hyperlegible** (`.woff2` latin + latin-ext, 400/700, normal/italic, SIL OFL) bundled locally — zero external Google Fonts requests.
  * **In-book search**: **`Ctrl+F` / `⌘F`** or `F` shortcut, match highlighting and previous/next navigation with automatic page switching in paged mode (`Bibi.focusOn`).
  * **Highlights, quotes & notes**: 4 highlight colors, one-click formatted quote copy (`« … » — Title, Author`), attached notes, dedicated side panel, **Markdown (`.md`)** and **JSON (`.json`)** export.
  * **Progressive startup & responsive streaming**: on large reflowable novels (> 6 chapters), Bibi initially loads only the 2–3 chapters around the landing position so Chapter 1 opens immediately, then bulk-fetches the archive in a single background `GET` (`<= 12 MiB`, automatically cached into `bibi-books-v1` for zero-network reopening) and hydrates remaining chapters with zero scroll shift; pre-paginated manga/comics keep `206 Range` streaming with next 1–2 page prefetch.
  * **Multilingual UI (12 languages)** in `__src/bibi/resources/locales/translations.json` (bundled into JS, with voice strings in `bibi-tts.js`): FR, EN, ZH, ES, HI, AR with RTL, PT, RU, JA, DE, KO, IT, auto-detection, built-in language selector, and translation of Bibi's native menus.
  * **Read aloud** (`bibi-tts.js`, loaded on demand): device voices ranked by quality, highlighting of the sentence being read, automatic page turns, **Audible-inspired full-screen audiobook mode** (launched directly from a book's menu or the audio widget: top-left close button, 3 centered transport buttons, discreet bottom speed/sleep/voice dock), **per-book playback memory** (resumes at the exact sentence + compact floating mini-widget with `⏮ ▶ ⏭`), and sleep timer (10 / 20 / 30 min or end of chapter).
* **100% Offline PWA (`bibi/sw.js` & `bibi/manifest.webmanifest`)**:
  * Installable on mobile and desktop (192px & 512px icons, built-in iOS install guide) with **app-icon long-press shortcuts** (*Resume reading*, *Resume audio*, *Offline books*, *Currently reading*).
  * Service Worker (`bibi-reader-v50`) pre-caching the app shell, extensions (`sanitizer.js`, `on-the-fly.js`, `at-once.js`, worker), and fonts, bypassing Cache Storage for `Range` requests (keeping HTTP `206` streaming active on returning visits), while caching opened or pinned offline books (from the library or directly inside the reader) and covers.
* **Server-side EPUB Import & Sanitization (`bibi/sanitize-epub.php`, `bibi/bibi-common.php`)**:
  * Spec-compliant EPUB repackaging (uncompressed `mimetype` first), removal of files unreferenced by the OPF manifest, DOM-based HTML/XHTML/SVG/CSS sanitization, and GD image re-encoding.

---

## 2. Security, Bug & Accessibility Fixes

### Security
* **Authentication & CSRF on `sanitize-epub.php`**: server upload is **disabled by default** until a token (`BIBI_UPLOAD_TOKEN` or `.bibi-secret.php`) is configured; verified with server token + PHP session CSRF token (`hash_equals`).
* **Zip-Bomb & Image-Bomb protection**: strict limits (10 MiB upload, 5,000 entries max, 20 MiB/entry, 150 MiB total uncompressed), bounded streaming reads (`readZipEntryBounded()`) defeating lying-header Zip Bombs, `getimagesizefromstring()` checks (max 8000×8000 / 16 MP, dropping oversized or corrupt images) prior to GD decoding, and binary allowlist / font magic-byte verification respecting `META-INF/encryption.xml`.
* **Strict DOM sanitization**: replaced HTML/SVG regexes with `DOMDocument` (strips scripts, iframes, objects, `on*` handlers, `javascript:`/`vbscript:`/`data:` URIs, `@import`, `expression()`, and external URLs in `<style>` and `<use>`).
* **Core Bibi XSS fixes (`bibi.heart.js` & `extensions/sanitizer.js`)**: HTML-escaped OPF metadata in `h1` and covers, DOMPurify sanitization of navigation documents (`nav.xhtml` / `toc.ncx`), upgraded to **DOMPurify 3.5.1** (**0 vulnerabilities** in `npm audit --omit=dev`), blocked `<meta http-equiv>` and external `<link>` tags.
* **Server & HTTP hardening**: removed raw-byte fallback write in `bookshelf.php`, symlink traversal protection (`realpath`), atomic cache writes, strict Apache allowlist in `covers/.htaccess` (`^[a-f0-9]{32}\.jpg$`), PHP execution disabled in `covers/` and `bibi-bookshelf/`, tightened CSP (no `'unsafe-inline'`/`'unsafe-eval'` in `script-src`, added `frame-ancestors 'self'` and HSTS).

### Accessibility (WCAG)
* Dynamic `lang` attribute on `<html>` and removed `maximum-scale=1.0` from `<meta name="viewport">` to restore mobile pinch-to-zoom.
* Replaced clickable `<label tabindex="0">` and `<div>` elements with real keyboard-accessible `<button>` controls.
* Replaced `window.prompt()` / `window.alert()` with an accessible in-page modal (`role="dialog"`, `aria-modal="true"`, `Tab`/`Shift+Tab` focus trap, `Escape` dismissal, focus restoration).
* Added comprehensive `aria-label`s, `aria-live="polite"`, global `:focus-visible`, `@media (prefers-reduced-motion: reduce)`, and improved calm-mode contrast.

### Bug Fixes & Consistency
* **EPUB 2 / Calibre compatibility**: cover declared with `<meta name="cover">`, UTF-16 or ISO-8859-1 text, self-closing XHTML tags (`<div/>`), NCX table of contents without `spine@toc`, OPF with `opf:`-prefixed tags, books with no declared language (read aloud guesses it). On import, `sanitize-epub.php` no longer empties non-UTF-8 chapters, nor strips the whole book when the OPF is prefixed.
* **Modernized build (`esbuild` + `sass`)**: replaced Webpack 5, Gulp 5, and BrowserSync with `build/build.mjs` (~0.4 s build, −521 npm packages, clean copy of PHP/Apache/SW/fonts, subsetted 1.9 KB `MaterialIcons-Regular.woff2`, no duplicate `translations.json` or `__samples` in `__dist/`).
* **Removed 1,234 ms mobile startup delay**: instant start on phones with conditional viewport-height settle over 1.6 s if the mobile address bar animates.
* **Fixed Service Worker**: actually caches network responses for `bookshelf.php`, `covers/`, and `.epub`, resilient pre-caching (`Promise.allSettled`), `?book=...` navigation support, and automatic hiding of the server upload button when offline.
* **Highlights & reading**: chapter-scoped highlights with unique IDs, mutually exclusive Search and Notes panels (no overlap), preserved RTL/ZWJ characters and PNG alpha transparency in `sanitize-epub.php`, delegated exact position restore to Bibi's native mechanism (eliminating scroll conflicts).
* **i18n consistency**: unified FR/EN strings (`← Library`, `MB/KB/B` vs `Mo/Ko/o`, localized highlight colors, consistent `getPref`/`setPref`).

---

## 3. Size and security, measured (vs `satorumurmur/bibi` v1.2.0)

Size measurements were taken on 2026-12-14 (speed benchmarks on 2026-12-12). The reference is the official `Bibi-v1.2.0.zip` archive, the latest release.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/size-en-dark.svg">
  <img alt="File size: bibi folder 2282 KB vs 727 KB, .epub reader 467 KB vs 10 KB, bibi.js 215 vs 191 KB, additions 179 KB" src="docs/images/size-en-light.svg" width="900">
</picture>

* **Rewritten `.epub` file readers without `JSZip` or WASM.** The `on-the-fly` worker went from 467 KB to 10 KB and the local `at-once.js` extractor went from 101 KB to 7 KB: decompression is handled natively by the browser (`DecompressionStream`).
* **Dead weight removed:** the Internet Explorer 11 fallback engine (796 KB), `Trident`/`EdgeHTML`/`BibiZine` branches in core, 11 polyfills, old font formats, 98.5% unused `MaterialIcons` glyphs (128 KB → 1.9 KB), and unused extensions (`zine.js`, `analytics.js`, `unaccessibilizer.js`).
* **All the additions together** (library, filters, profile backup, typography panel, notes, search, themes, 12 languages, read aloud + sleep timer…) weigh 179 KB. Read aloud is only loaded on demand.
* **Dependencies:** the reader needs 2 runtime packages (`dompurify`, `sml.js`) instead of 17, plus 3 dev tools (`esbuild`, `sass`, `material-icons`).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/flaws-en-dark.svg">
  <img alt="Known flaws in dependencies: 186 including 22 critical originally, 0 today" src="docs/images/flaws-en-light.svg" width="900">
</picture>

* `npm audit` finds **186 known flaws** in the original dependencies, 22 of them critical and 60 high. It finds **none** today, build tools included.
* Beyond dependencies, flaws were also fixed in Bibi's own code. Section 2 has the details:
  * **XSS in the core:** title and cover read from the book, table of contents, `<meta http-equiv>`;
  * **upload protected** by token and CSRF;
  * **ZIP and image bomb protection**;
  * **strict CSP**.
* **Bugs reported on the original Bibi and fixed here (14):** [#150](https://github.com/satorumurmur/bibi/issues/150), [#152](https://github.com/satorumurmur/bibi/issues/152), [#43](https://github.com/satorumurmur/bibi/issues/43), [#97](https://github.com/satorumurmur/bibi/issues/97), [#113](https://github.com/satorumurmur/bibi/issues/113), [#136](https://github.com/satorumurmur/bibi/issues/136), [#153](https://github.com/satorumurmur/bibi/issues/153), [#122](https://github.com/satorumurmur/bibi/issues/122), [#110](https://github.com/satorumurmur/bibi/issues/110), [#126](https://github.com/satorumurmur/bibi/issues/126), [#112](https://github.com/satorumurmur/bibi/issues/112), [#98](https://github.com/satorumurmur/bibi/issues/98), [#118](https://github.com/satorumurmur/bibi/issues/118), [#42](https://github.com/satorumurmur/bibi/issues/42).
* **Feature requests done (10):** [#63](https://github.com/satorumurmur/bibi/issues/63), [#144](https://github.com/satorumurmur/bibi/issues/144), [#54](https://github.com/satorumurmur/bibi/issues/54), [#145](https://github.com/satorumurmur/bibi/issues/145), [#50](https://github.com/satorumurmur/bibi/issues/50), [#51](https://github.com/satorumurmur/bibi/issues/51), [#78](https://github.com/satorumurmur/bibi/issues/78), [#101](https://github.com/satorumurmur/bibi/issues/101), [#111](https://github.com/satorumurmur/bibi/issues/111), [#137](https://github.com/satorumurmur/bibi/issues/137).

---

## 4. Speed: what is faster, and what is not yet

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/speed-en-dark.svg">
  <img alt="Time to open: small book 2.57 s vs 2.03 s, reopen 0.79 vs 0.64 s; large book 13 s vs 21.4 s, reopen 13.2 vs 18.6 s" src="docs/images/speed-en-light.svg" width="900">
</picture>

**How it was measured.** Both versions open the same book and are served the same way: gzip and one-week cache, as on houss.in. The test runs in Chrome with the CPU slowed 4 times and a 9 Mbit/s, 60 ms mobile network, to mimic a phone. Each figure is the median of 3 runs. The clock stops when Bibi reports the book open.

* **Small books: about 20% faster**, on first open and afterwards.
* **Later visits: nothing to download again.** The app and books already opened are served from the offline cache (service worker), which the original Bibi does not do. Bibi even works without a network.
* **Large books: slower on phones, to be fixed.**
  * A 2 MB book in 86 parts opens in 21 s, against 13 s originally.
  * On a PC, without slowdown, the gap disappears: 5.2 s vs 5.6 s.
  * Profiling shows about 50% more computing to prepare each chapter. It comes from security cleaning (DOMPurify 3), the core and the additions.
  * This is the next planned improvement.

---

## 5. Setup & Deployment

### Server requirements (optional for library & upload)
* **PHP 7.4+ / 8.x** with `zip` (`ZipArchive`), `gd`, `dom` (`DOMDocument`), and `simplexml` extensions.
* Web server write permissions on `bibi/covers/` (and `bibi-bookshelf/` only if server upload is enabled).
* **Enabling server upload (`sanitize-epub.php`)**: disabled by default. Set the `BIBI_UPLOAD_TOKEN` environment variable or copy `bibi/.bibi-secret.php.example` to `bibi/.bibi-secret.php` (gitignored) with a strong random token.
* **Native Kobo sync (`bibi/kobo.php`)**: disabled by default. Set `BIBI_KOBO_TOKEN` (or `kobo_token` in `bibi/.bibi-secret.php`), grant write permissions on `bibi/kobo-cache/` and `bibi/` (for `bibi/kobo-shelf.json`), and toggle books from the library context menu (**Send to Kobo**).
  * **Apache**: `bibi/.htaccess` already rewrites `/bibi/kobo/<token>/...` to `bibi/kobo.php`. For root `/kobo/<token>/...` URLs, add `RewriteRule ^kobo/(.*)$ bibi/kobo.php?kobo_path=$1 [QSA,L]` to the root `.htaccess`.
  * **Nginx / Reverse proxy**: set `large_client_header_buffers 4 16k;` (for `x-kobo-synctoken` headers), forward `X-Forwarded-Proto $scheme`, and add `location ^~ /kobo/ { access_log off; rewrite ^/kobo/(.*)$ /bibi/kobo.php?kobo_path=$1 last; }` (`access_log off;` avoids logging the URL token).
  * **On the Kobo e-reader**: in `.kobo/Kobo/Kobo eReader.conf` (`[OneStoreServices]`), set `api_endpoint=https://your-domain/bibi/kobo/<token>` (or `/kobo/<token>`), along with `image_host=https://your-domain`, `image_url_template=.../cover/{ImageId}/{width}/{height}/false/image.jpg`, and `image_url_quality_template=.../cover/{ImageId}/{width}/{height}/{Quality}/{IsGreyscale}/image.jpg`, then reboot the Kobo. A quick guide is also built into the library toolbar (`K` button).
  * **Optional**: install `kepubify` (`kepubify_bin` or `/usr/local/bin/kepubify`) for cached on-the-fly `.kepub.epub` conversion, and set `kobo_store_proxy => true` to forward other endpoints to `storeapi.kobo.com`.
* **Anti-spoiler X-Ray & Recap (`bibi/xray.php`, `bibi/xray-worker.php`)**: disabled until an AI provider is configured (local/VPS Ollama via [docs/ollama-docker-compose.yml](docs/ollama-docker-compose.yml), or OpenAI / Gemini / Claude API key via the library `✦` *AI Settings* dialog or `.bibi-secret.php`). Generated JSON caches live in `bibi/xray-cache/` (HTTP denied) and are strictly filtered up to the current chapter.

* **Maximum upload size: 10 MiB** (enforced in `bibi-enhancements.js`, `sanitize-epub.php`, `.user.ini`, and `.htaccess`).

### Build & verify from source
```bash
npm install
npm run build
npm test
```
Production-ready files are generated in `__dist/` (`__dist/bibi/` — including `bibi-common.php`, `bookshelf.php`, `sanitize-epub.php`, and `manage-book.php` — and `__dist/bibi-bookshelf/`).

### Static version, without PHP (GitHub Pages)
```bash
npm run build:static                                        # into __dist-static/
node build/build.mjs --static --out=../bibi-lecteur/site    # updates the published site
```
Published at [jul1n.github.io/bibi-lecteur](https://jul1n.github.io/bibi-lecteur/): no library and no upload, it opens an EPUB (or bibiZine `.zip`) file of the device. With `--out=`, only the files made by the build are replaced. **Never move `resources/scripts/bibi.js` or `presets/default.js`**: Bibi files the readers' bookmarks under the address of `presets/default.js`.

---

## 6. License & Credits

* **Bibi**: © [Satoru Matsushima](https://string-letters.com) ([@satorumurmur](https://github.com/satorumurmur/bibi)) — [MIT License](LICENSE).
* **Atkinson Hyperlegible**: Braille Institute — [SIL Open Font License 1.1](__src/bibi/resources/fonts/OFL-LICENSE.txt).
* Bundled libraries: `sML.js` 3 (MIT), `DOMPurify` (Apache-2.0 / MPL-2.0), rewritten `bibi-zip-loader` (MIT), `Material Icons` 29-icon subset (Apache-2.0).
