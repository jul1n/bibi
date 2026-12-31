import I18N from '../locales/translations.json';
import * as Static from './bibi-static.js'; // static build only (see build.mjs --static): dropped from the PHP build

(function () {
  // =========================================================================
  // Feature toggle: set to false to hide all EPUB download buttons
  // (on library cards and in the reader toolbar).
  // =========================================================================
  var ENABLE_EPUB_DOWNLOAD = true;

  var BOOKS_CACHE_NAME = 'bibi-books-v1';
  var MAX_PINNED_OFFLINE_BYTES = 50 * 1024 * 1024; // 50 MiB cap for manual offline pin
  var THEME_KEY = 'bibi-theme';
  var LANG_KEY = 'bibi-lang';
  var COLS_KEY = 'bibi-cols';
  var FONT_KEY = 'bibi-font';
  var TYPO_KEY = 'bibi-typo';
  var CALM_KEY = 'bibi-calm';
  var LAST_BOOK_KEY = 'bibi-last-book';
  var RECENT_BOOKS_KEY = 'bibi-recent-books';
  var LAST_AUDIO_KEY = 'bibi-tts-last';
  var AUDIO_POS_PREFIX = 'bibi-tts-pos:';
  var UPLOAD_TOKEN_SESSION_KEY = 'bibi-upload-token';

  function readJsonStorage(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) { return null; }
  }
  function recordRecentBook(bookName) {
    if (!bookName) return;
    try {
      var raw = localStorage.getItem(RECENT_BOOKS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
      var now = Date.now();
      var next = [{ name: bookName, ts: now }];
      for (var i = 0; i < arr.length && next.length < 10; i++) {
        var it = arr[i];
        var n = typeof it === 'string' ? it : (it && typeof it.name === 'string' ? it.name : '');
        if (!n || n === bookName) continue;
        next.push({ name: n, ts: (it && typeof it.ts === 'number') ? it.ts : 0 });
      }
      localStorage.setItem(RECENT_BOOKS_KEY, JSON.stringify(next));
    } catch (e) {}
  }

  var SVG_ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
    filter: '<path d="M3 5h18l-7 8v5l-4 2v-7L3 5z"/>',
    sort: '<path d="M7 16V4m0 0L3.5 7.5M7 4l3.5 3.5M17 8v12m0 0l-3.5-3.5M17 20l3.5-3.5"/>',
    'theme-auto': '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/>',
    'theme-light': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4l1.4-1.4"/>',
    'theme-sepia': '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16.5H6.5A2.5 2.5 0 0 0 4 22V5.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
    'theme-dark': '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    'theme-oled': '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor"/>',
    lang: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    backup: '<path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M4 20v-4.5h4.5M20 4v4.5h-4.5"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    install: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 7v6m0 0l-2.5-2.5M12 13l2.5-2.5"/>',
    audio: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>'
  };
  var LANG_FLAG_SVG = {
    fr: '<rect width="7" height="15" fill="#0055a4"/><rect x="7" width="7" height="15" fill="#fff"/><rect x="14" width="7" height="15" fill="#ef4135"/>',
    en: '<rect width="21" height="15" fill="#012169"/><path d="M0 0L21 15M21 0L0 15" stroke="#fff" stroke-width="2.6"/><path d="M0 0L21 15M21 0L0 15" stroke="#c8102e" stroke-width="1.2"/><path d="M10.5 0v15M0 7.5h21" stroke="#fff" stroke-width="4.2"/><path d="M10.5 0v15M0 7.5h21" stroke="#c8102e" stroke-width="2.4"/>',
    zh: '<rect width="21" height="15" fill="#de2910"/><polygon points="5,2.4 5.7,4.6 8,4.6 6.1,5.9 6.8,8.1 5,6.8 3.2,8.1 3.9,5.9 2,4.6 4.3,4.6" fill="#ffde00"/>',
    es: '<rect width="21" height="15" fill="#aa151b"/><rect y="3.75" width="21" height="7.5" fill="#f1bf00"/>',
    hi: '<rect width="21" height="5" fill="#ff9933"/><rect y="5" width="21" height="5" fill="#fff"/><rect y="10" width="21" height="5" fill="#138808"/><circle cx="10.5" cy="7.5" r="1.8" fill="none" stroke="#000080" stroke-width="0.7"/>',
    ar: '<rect width="21" height="15" fill="#006c35"/><path d="M5 6.2h11M6.5 9.6h8" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>',
    pt: '<rect width="8.5" height="15" fill="#006600"/><rect x="8.5" width="12.5" height="15" fill="#ff0000"/><circle cx="8.5" cy="7.5" r="2.7" fill="#ffcc00"/>',
    ru: '<rect width="21" height="5" fill="#fff"/><rect y="5" width="21" height="5" fill="#0039a6"/><rect y="10" width="21" height="5" fill="#d52b1e"/>',
    ja: '<rect width="21" height="15" fill="#fff"/><circle cx="10.5" cy="7.5" r="3.8" fill="#bc002d"/>',
    de: '<rect width="21" height="5" fill="#111"/><rect y="5" width="21" height="5" fill="#dd0000"/><rect y="10" width="21" height="5" fill="#ffce00"/>',
    ko: '<rect width="21" height="15" fill="#fff"/><path d="M10.5 4.2a3.3 3.3 0 0 1 0 6.6 1.65 1.65 0 0 1 0-3.3 1.65 1.65 0 0 0 0-3.3z" fill="#cd2e3a"/><path d="M10.5 10.8a3.3 3.3 0 0 1 0-6.6 1.65 1.65 0 0 1 0 3.3 1.65 1.65 0 0 0 0 3.3z" fill="#0047a0"/>',
    it: '<rect width="7" height="15" fill="#009246"/><rect x="7" width="7" height="15" fill="#fff"/><rect x="14" width="7" height="15" fill="#ce2b37"/>'
  };
  function flagIconHtml(code) {
    var inner = LANG_FLAG_SVG[code] || LANG_FLAG_SVG.en;
    return '<svg class="bibi-flag-svg" viewBox="0 0 21 15" width="21" height="15" aria-hidden="true">' + inner + '</svg>';
  }
  function svgIconHtml(name) {
    var body = SVG_ICONS[name] || '';
    return '<svg class="bibi-svg-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  // Cookies are a backup of localStorage (which some browsers clear). They are limited to the
  // reader's folder (e.g. /bibi/): with path=/ they were sent with every request to the whole site.
  var COOKIE_PATH = (window.location.pathname || '/').replace(/[^\/]*$/, '') || '/';
  function setCookie(name, val, days, path) {
    try {
      var maxAge = (days === 0 ? 0 : (days || 365)) * 86400;
      var sec = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = name + '=' + encodeURIComponent(val) + '; path=' + (path || COOKIE_PATH) + '; max-age=' + maxAge + '; SameSite=Lax' + sec;
    } catch (e) {}
  }
  /** Once per browser: cookies left at path=/ by earlier versions move to the reader's folder;
   *  the old one-cookie-per-book reading positions are removed (they stay in localStorage). */
  (function migrateCookies() {
    try {
      if (localStorage.getItem('bibi-cookies-migrated') === '1') return;
    } catch (e) {}
    try {
      var seen = {};
      document.cookie.split('; ').forEach(function (c) {
        var name = c.split('=')[0];
        if (!/^bibi_/.test(name) || seen[name]) return;
        seen[name] = true;
        var isOldBookProgress = /^bibi_progress_/.test(name) && name !== 'bibi_progress_last';
        if (COOKIE_PATH === '/') {
          if (isOldBookProgress) setCookie(name, '', 0, '/');
          return;
        }
        var val = getCookie(name);
        setCookie(name, '', 0, '/');
        if (!isOldBookProgress) setCookie(name, val || '');
      });
      try { localStorage.setItem('bibi-cookies-migrated', '1'); } catch (e) {}
    } catch (e) {}
  })();
  function getCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }
  function getPref(lsKey, ckName, defVal) {
    try {
      var v = localStorage.getItem(lsKey);
      if (v !== null && v !== '') return v;
    } catch (e) {}
    var cv = getCookie(ckName);
    return (cv !== null && cv !== '') ? cv : defVal;
  }
  function setPref(lsKey, ckName, val) {
    try { localStorage.setItem(lsKey, val); } catch (e) {}
    setCookie(ckName, val, 365);
  }
  function bookSlug(bookId) {
    return (bookId || 'default').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64);
  }
  function stopAllBubbling(el) {
    if (!el) return;
    ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click'].forEach(function (ev) {
      el.addEventListener(ev, function (e) { e.stopPropagation(); }, ev.indexOf('touch') === 0 ? { passive: true } : false);
    });
  }
  var THEMES = ['auto', 'light', 'sepia', 'dark', 'oled'];
  var SPINES = ['#7b3426', '#284f44', '#314b6e', '#6e4e24', '#504066', '#3d483a'];

  var DEFAULT_TYPO = { font: 'book', size: 100, line: 0, margin: 0, bright: 100 };
  var typoCache = null;
  function getTypo() {
    if (typoCache) return typoCache;
    var out = {
      font: DEFAULT_TYPO.font,
      size: DEFAULT_TYPO.size,
      line: DEFAULT_TYPO.line,
      margin: DEFAULT_TYPO.margin,
      bright: DEFAULT_TYPO.bright
    };
    try {
      var raw = localStorage.getItem(TYPO_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (p.font === 'book' || p.font === 'accessible' || p.font === 'serif' || p.font === 'sans') out.font = p.font;
          if (typeof p.size === 'number' && p.size >= 75 && p.size <= 175) out.size = Math.round(p.size / 5) * 5;
          if (p.line === 0 || p.line === 1.35 || p.line === 1.6 || p.line === 1.9) out.line = p.line;
          if (p.margin === 0 || p.margin === 16 || p.margin === 32 || p.margin === 56) out.margin = p.margin;
          if (typeof p.bright === 'number' && p.bright >= 50 && p.bright <= 100) out.bright = Math.round(p.bright / 5) * 5;
        }
      } else if (getPref(FONT_KEY, 'bibi_font', 'book') === 'accessible') {
        out.font = 'accessible';
      }
    } catch (e) {}
    typoCache = out;
    return out;
  }
  function setTypo(patch) {
    var cur = getTypo();
    var next = {
      font: patch.font !== undefined ? patch.font : cur.font,
      size: patch.size !== undefined ? Math.max(75, Math.min(175, patch.size)) : cur.size,
      line: patch.line !== undefined ? patch.line : cur.line,
      margin: patch.margin !== undefined ? patch.margin : cur.margin,
      bright: patch.bright !== undefined ? Math.max(50, Math.min(100, Math.round(patch.bright / 5) * 5)) : cur.bright
    };
    typoCache = next;
    try { localStorage.setItem(TYPO_KEY, JSON.stringify(next)); } catch (e) {}
    setPref(FONT_KEY, 'bibi_font', next.font === 'accessible' ? 'accessible' : 'book');
    return next;
  }
  function applyBrightness(val) {
    var b = typeof val === 'number' ? Math.max(50, Math.min(100, val)) : getTypo().bright;
    var overlay = document.getElementById('bibi-dim-overlay');
    if (b >= 100) {
      document.documentElement.removeAttribute('data-bibi-bright');
      if (overlay) { overlay.style.opacity = '0'; overlay.style.display = 'none'; }
      return;
    }
    document.documentElement.setAttribute('data-bibi-bright', String(b));
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'bibi-dim-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      document.body.appendChild(overlay);
    }
    overlay.style.display = 'block';
    overlay.style.opacity = ((100 - b) / 100).toFixed(2);
  }
  var relayoutTimer = null;
  function scheduleReaderRelayout() {
    if (!window.L || !L.Opened || document.documentElement.classList.contains('book-pre-paginated')) return;
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(function () {
      if (window.I && I.ResizeObserver && typeof I.ResizeObserver.onResize === 'function') {
        I.ResizeObserver.onResize({ type: 'bibi-typo' });
      } else {
        window.dispatchEvent(new Event((window.E && E.resize) || 'resize'));
      }
    }, 120);
  }

  function getLanguages() {
    return Array.isArray(I18N._languages) ? I18N._languages : [];
  }
  function getLang() {
    var l = getPref(LANG_KEY, 'bibi_lang', '');
    if (l && I18N[l]) return l;
    var nav = (navigator.language || '').toLowerCase();
    var prefix = nav.split('-')[0];
    if (prefix && I18N[prefix]) return prefix;
    return 'en';
  }
  function getLangMeta(code) {
    var langs = getLanguages();
    var target = code || getLang();
    for (var i = 0; i < langs.length; i++) {
      if (langs[i].code === target) return langs[i];
    }
    return { code: 'en', name: 'English', locale: 'en-US', dir: 'ltr' };
  }
  function t(key) {
    if (__BIBI_STATIC__) {
      var own = Static.text(getLang(), key);
      if (own !== undefined) return own;
    }
    var dict = I18N[getLang()] || I18N.en;
    return (dict && dict[key] !== undefined) ? dict[key] : (I18N.en ? I18N.en[key] : key);
  }

  function translateBibiMenus() {
    var menuMap = t('menu');
    if (!menuMap || typeof menuMap !== 'object' || !Object.keys(menuMap).length) return;
    var roots = document.querySelectorAll('#bibi-menu, #bibi-subpanels, #bibi-slider, #bibi-panel');
    for (var r = 0; r < roots.length; r++) {
      var els = roots[r].querySelectorAll('.bibi-h-label, .bibi-button-label, [title]');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        var titleAttr = el.getAttribute('title');
        if (titleAttr && menuMap[titleAttr.trim()]) {
          el.setAttribute('title', menuMap[titleAttr.trim()]);
        }
        if (el.classList.contains('bibi-h-label') || el.classList.contains('bibi-button-label')) {
          for (var c = 0; c < el.childNodes.length; c++) {
            var cn = el.childNodes[c];
            if (cn.nodeType === 3) {
              var trimmed = cn.nodeValue.trim();
              if (trimmed && menuMap[trimmed]) {
                cn.nodeValue = cn.nodeValue.replace(trimmed, menuMap[trimmed]);
              }
            }
          }
        }
      }
    }
  }

  /**
   * Translates a Bibi label (HTML with author-controlled markup such as
   * <span class="non-visual-in-label">Font Size:</span> Large <small>(default)</small>)
   * segment by segment, keeping the markup.
   */
  function translateBibiLabel(html) {
    var menuMap = t('menu');
    if (typeof html !== 'string' || !html || !menuMap || typeof menuMap !== 'object') return html;
    if (menuMap[html]) return menuMap[html];
    return html.split(/(<[^>]+>)/).map(function (part) {
      if (!part || part.charAt(0) === '<') return part;
      var trimmed = part.trim();
      if (!trimmed) return part;
      var tr = menuMap[trimmed];
      if (!tr) {
        var m = trimmed.match(/^Bookmark #(\d+)$/);
        if (m && menuMap.Bookmark) tr = menuMap.Bookmark + ' #' + m[1];
      }
      return tr ? part.replace(trimmed, tr) : part;
    }).join('');
  }

  /**
   * Bibi only knows English and Japanese: hook its label resolution so that every
   * label, including those swapped when a button changes state, uses the reader's
   * language. Installed before Bibi builds its interface (on DOMContentLoaded).
   */
  (function hookBibiLabels() {
    var I = window.I, O = window.O;
    if (!I || !I.distillLabels || typeof I.distillLabels.distillLanguage !== 'function' || !O) return;
    if (getLang() === 'en') return;
    var original = I.distillLabels.distillLanguage;
    I.distillLabels.distillLanguage = function (label) {
      var out = original.apply(this, arguments);
      if (out && typeof out[O.Language] === 'string') {
        var base = typeof out['default'] === 'string' ? out['default'] : out[O.Language];
        var tr = translateBibiLabel(base);
        if (tr !== base) out[O.Language] = tr;
      }
      return out;
    };
  })();

  /** Every page of the book lives in an <iframe>: give each one an accessible name. */
  function titleBookFrames() {
    // Bibi's own drop zone (#bibi-catcher) duplicates the library's "Open a .epub" button
    // and its text is English-only: keep drag & drop, hide it from assistive technologies.
    var catcher = document.getElementById('bibi-catcher');
    if (catcher && !catcher.hasAttribute('aria-hidden')) {
      catcher.setAttribute('aria-hidden', 'true');
      // Hidden from screen readers, so out of the Tab order too (its file input could still take the focus).
      var catcherInputs = catcher.querySelectorAll('input, button, a[href], [tabindex]');
      for (var ci = 0; ci < catcherInputs.length; ci++) catcherInputs[ci].setAttribute('tabindex', '-1');
    }
    var frames = document.querySelectorAll('#bibi-main iframe.item');
    for (var i = 0; i < frames.length; i++) {
      var title = t('bookPage') + ' ' + (i + 1);
      if (frames[i].getAttribute('title') !== title) frames[i].setAttribute('title', title);
    }
  }

  /** Skip link: first focusable element, jumps over the menus straight to the book. */
  function addSkipLink() {
    if (document.getElementById('bibi-skip-link')) return;
    var link = document.createElement('a');
    link.id = 'bibi-skip-link';
    link.href = '#bibi-main';
    link.textContent = t('skipToBook');
    link.addEventListener('click', function (e) {
      var main = document.getElementById('bibi-main');
      if (!main) return;
      e.preventDefault();
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus();
    });
    document.body.insertBefore(link, document.body.firstChild);
    // #bibi-info is a no-script fallback that Bibi collapses to 0 x 0 px:
    // its links must not receive an invisible keyboard focus.
    var info = document.getElementById('bibi-info');
    if (info) info.inert = true;
  }

  function getBookId() {
    var p = new URLSearchParams(window.location.search);
    return p.get('book') || (document.body && document.body.getAttribute('data-bibi-book')) || '';
  }

  function isProtected() {
    return new URLSearchParams(window.location.search).get('protect') === '1';
  }

  function bookFileUrl(bookName) {
    var base = (window.S && S['bookshelf'])
      ? S['bookshelf'].replace(/\/$/, '') + '/'
      : new URL('../bibi-bookshelf/', window.location.href).href;
    var safe = encodeURI(bookName).replace(/#/g, '%23').replace(/\?/g, '%3F');
    return new URL(safe, base).href;
  }

  function resolveTheme(mode) {
    if (mode === 'auto' || !mode) {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return mode;
  }

  function bindModalViewport(backdrop, dialog) {
    var vv = window.visualViewport;
    function sync() {
      if (!vv) return;
      var h = Math.round(vv.height);
      var top = Math.round(vv.offsetTop || 0);
      backdrop.style.top = top + 'px';
      backdrop.style.height = h + 'px';
      backdrop.style.bottom = 'auto';
      if (h <= 600 || window.innerWidth <= 640) {
        backdrop.style.alignItems = 'flex-start';
      } else {
        backdrop.style.alignItems = '';
      }
      dialog.style.maxHeight = Math.max(200, h - 24) + 'px';
    }
    function onFocusIn(ev) {
      var el = ev.target;
      if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
      setTimeout(function () {
        sync();
        try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      }, 140);
    }
    dialog.addEventListener('focusin', onFocusIn);
    if (vv) {
      sync();
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
    }
    return function cleanup() {
      dialog.removeEventListener('focusin', onFocusIn);
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
    };
  }

  function showAccessibleDialog(opts) {
    var opener = document.activeElement;
    var backdrop = document.createElement('div');
    backdrop.className = 'bibi-modal-backdrop';
    stopAllBubbling(backdrop);

    var dialog = document.createElement('div');
    dialog.className = 'bibi-modal';
    dialog.dir = getLangMeta().dir;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'bibi-modal-title');

    var title = document.createElement('h2');
    title.id = 'bibi-modal-title';
    title.className = 'bibi-modal-title';
    title.textContent = opts.title || '';
    dialog.appendChild(title);

    if (opts.message) {
      var msg = document.createElement('p');
      msg.className = 'bibi-modal-msg';
      msg.textContent = opts.message;
      dialog.appendChild(msg);
    }

    var inputEl = null;
    if (opts.input) {
      inputEl = document.createElement(opts.multiline ? 'textarea' : 'input');
      inputEl.className = 'bibi-modal-input';
      if (!opts.multiline) inputEl.type = opts.inputType || 'text';
      if (opts.placeholder) inputEl.placeholder = opts.placeholder;
      if (opts.defaultValue) inputEl.value = opts.defaultValue;
      inputEl.setAttribute('aria-label', opts.message || opts.title || '');
      dialog.appendChild(inputEl);
    }

    var actions = document.createElement('div');
    actions.className = 'bibi-modal-actions';

    var unbindViewport = null;
    function close(result) {
      document.removeEventListener('keydown', onKeyDown, true);
      if (unbindViewport) { unbindViewport(); unbindViewport = null; }
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      if (opener && typeof opener.focus === 'function') {
        try { opener.focus(); } catch (e) {}
      }
      if (typeof opts.onClose === 'function') opts.onClose(result);
    }

    if (opts.showCancel !== false) {
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'bibi-lib-btn';
      cancelBtn.textContent = opts.cancelLabel || t('cancel');
      cancelBtn.addEventListener('click', function () { close(null); });
      actions.appendChild(cancelBtn);
    }

    // Optional third choice: onClose receives 'secondary'.
    if (opts.secondaryLabel) {
      var secondaryBtn = document.createElement('button');
      secondaryBtn.type = 'button';
      secondaryBtn.className = 'bibi-lib-btn';
      secondaryBtn.textContent = opts.secondaryLabel;
      secondaryBtn.addEventListener('click', function () { close('secondary'); });
      actions.appendChild(secondaryBtn);
    }

    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'bibi-lib-btn bibi-modal-primary';
    okBtn.textContent = opts.okLabel || t('ok');
    okBtn.addEventListener('click', function () {
      close(inputEl ? inputEl.value : true);
    });
    actions.appendChild(okBtn);
    dialog.appendChild(actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    unbindViewport = bindModalViewport(backdrop, dialog);

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(null);
      } else if (e.key === 'Tab') {
        var focusables = dialog.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])');
        if (focusables.length) {
          var first = focusables[0];
          var last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      } else if (e.key === 'Enter' && inputEl && !opts.multiline) {
        e.preventDefault();
        close(inputEl.value);
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close(null);
    });

    if (inputEl) inputEl.focus();
    else okBtn.focus();
  }

  // ---- Shared authenticated POST helper & AI Settings modal (used by both Reader & Library) ----
  var sharedCsrfToken = '';
  function postAuthedJson(url, token, payload) {
    return (sharedCsrfToken ? Promise.resolve() : fetch('bookshelf.php?csrf=1', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && typeof d.csrfToken === 'string') sharedCsrfToken = d.csrfToken; })
      .catch(function () {})
    ).then(function () {
      return fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Bibi-Token': token,
          'X-CSRF-Token': sharedCsrfToken
        },
        body: JSON.stringify(payload || {})
      });
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; });
    }).then(function (res) {
      if (res && res.ok) {
        try { sessionStorage.setItem(UPLOAD_TOKEN_SESSION_KEY, token); } catch (e) {}
      } else {
        if (res && res.error === 'Unauthorized') {
          try { sessionStorage.removeItem(UPLOAD_TOKEN_SESSION_KEY); } catch (e) {}
        }
        if (res && res.error === 'Invalid CSRF token') sharedCsrfToken = '';
      }
      return res;
    });
  }

  function withSharedToken(send) {
    var savedToken = '';
    try { savedToken = sessionStorage.getItem(UPLOAD_TOKEN_SESSION_KEY) || ''; } catch (e) {}
    if (savedToken) { send(savedToken); return; }
    showAccessibleDialog({
      title: t('importTokenTitle'),
      message: t('importTokenPrompt'),
      input: true,
      inputType: 'password',
      onClose: function (val) { if (val && val.trim()) send(val.trim()); }
    });
  }

  function showAiSettingsDialog(onSaved) {
    fetch('xray.php?action=config', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .catch(function () { return null; })
      .then(function (res) {
        var cfg = (res && res.ok && res.config) ? res.config : {
          provider: 'ollama', ollama_url: 'http://127.0.0.1:11434',
          ollama_model: 'qwen3.5:4b', openai_model: 'gpt-4o-mini',
          gemini_model: 'gemini-2.5-flash', claude_model: 'claude-haiku-4-5-20251001',
          keys: { openai: '', gemini: '', claude: '' }
        };
        var opener = document.activeElement;
        var backdrop = document.createElement('div');
        backdrop.className = 'bibi-modal-backdrop';
        stopAllBubbling(backdrop);

        var dialog = document.createElement('div');
        dialog.className = 'bibi-modal';
        dialog.dir = getLangMeta().dir;
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'bibi-ai-cfg-title');

        var heading = document.createElement('h2');
        heading.id = 'bibi-ai-cfg-title';
        heading.className = 'bibi-modal-title';
        heading.textContent = t('aiSettings');
        dialog.appendChild(heading);

        var provLbl = document.createElement('label');
        provLbl.className = 'bibi-modal-label';
        provLbl.setAttribute('for', 'bibi-ai-provider');
        provLbl.textContent = t('aiProvider');
        var provSel = document.createElement('select');
        provSel.id = 'bibi-ai-provider';
        provSel.className = 'bibi-modal-input';
        [
          ['ollama', 'Ollama (local / VPS)'],
          ['openai', 'OpenAI'],
          ['gemini', 'Google Gemini'],
          ['claude', 'Anthropic Claude']
        ].forEach(function (pair) {
          var opt = document.createElement('option');
          opt.value = pair[0];
          opt.textContent = pair[1];
          if (cfg.provider === pair[0]) opt.selected = true;
          provSel.appendChild(opt);
        });
        dialog.appendChild(provLbl);
        dialog.appendChild(provSel);

        var urlWrap = document.createElement('div');
        var urlLbl = document.createElement('label');
        urlLbl.className = 'bibi-modal-label';
        urlLbl.setAttribute('for', 'bibi-ai-ollama-url');
        urlLbl.textContent = t('aiOllamaUrl');
        var urlInp = document.createElement('input');
        urlInp.id = 'bibi-ai-ollama-url';
        urlInp.className = 'bibi-modal-input';
        urlInp.type = 'url';
        urlInp.placeholder = 'http://127.0.0.1:11434';
        urlInp.value = cfg.ollama_url || '';
        urlWrap.appendChild(urlLbl);
        urlWrap.appendChild(urlInp);
        dialog.appendChild(urlWrap);

        var keyWrap = document.createElement('div');
        var keyLbl = document.createElement('label');
        keyLbl.className = 'bibi-modal-label';
        keyLbl.setAttribute('for', 'bibi-ai-key');
        keyLbl.textContent = t('aiApiKey');
        var keyInp = document.createElement('input');
        keyInp.id = 'bibi-ai-key';
        keyInp.className = 'bibi-modal-input';
        keyInp.type = 'password';
        keyInp.autocomplete = 'off';
        keyWrap.appendChild(keyLbl);
        keyWrap.appendChild(keyInp);
        dialog.appendChild(keyWrap);

        var modelLbl = document.createElement('label');
        modelLbl.className = 'bibi-modal-label';
        modelLbl.setAttribute('for', 'bibi-ai-model');
        modelLbl.textContent = t('aiModel');
        var modelInp = document.createElement('input');
        modelInp.id = 'bibi-ai-model';
        modelInp.className = 'bibi-modal-input';
        modelInp.type = 'text';
        dialog.appendChild(modelLbl);
        dialog.appendChild(modelInp);

        var modelState = {
          ollama: cfg.ollama_model || 'qwen3.5:4b',
          openai: cfg.openai_model || 'gpt-4o-mini',
          gemini: cfg.gemini_model || 'gemini-2.5-flash',
          claude: cfg.claude_model || 'claude-haiku-4-5-20251001'
        };
        function syncFields() {
          var p = provSel.value;
          urlWrap.style.display = p === 'ollama' ? '' : 'none';
          keyWrap.style.display = p === 'ollama' ? 'none' : '';
          modelInp.value = modelState[p] || '';
          keyInp.value = '';
          var hint = (cfg.keys && cfg.keys[p]) || '';
          keyInp.placeholder = hint ? t('aiKeySaved').replace('{hint}', hint) : '';
        }
        modelInp.addEventListener('input', function () { modelState[provSel.value] = modelInp.value.trim(); });
        provSel.addEventListener('change', syncFields);
        syncFields();

        var actions = document.createElement('div');
        actions.className = 'bibi-modal-actions';
        var unbindVp = null;
        function closeCfg() {
          document.removeEventListener('keydown', onCfgKey, true);
          if (unbindVp) { unbindVp(); unbindVp = null; }
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (opener && typeof opener.focus === 'function') { try { opener.focus(); } catch (e) {} }
        }
        var cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'bibi-lib-btn';
        cancelBtn.textContent = t('cancel');
        cancelBtn.addEventListener('click', closeCfg);

        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'bibi-lib-btn bibi-modal-primary';
        saveBtn.textContent = t('saveChanges');
        saveBtn.addEventListener('click', function () {
          var p = provSel.value;
          var payload = {
            provider: p,
            ollama_url: urlInp.value.trim(),
            ollama_model: modelState.ollama,
            openai_model: modelState.openai,
            gemini_model: modelState.gemini,
            claude_model: modelState.claude
          };
          if (p !== 'ollama' && keyInp.value.trim()) {
            payload[p + '_api_key'] = keyInp.value.trim();
          }
          closeCfg();
          withSharedToken(function (token) {
            postAuthedJson('xray.php?action=save_config', token, payload).then(function (r) {
              if (r && r.ok) {
                if (activeLibToast) activeLibToast(t('aiSaved'));
                if (typeof onSaved === 'function') onSaved(r.config);
              } else {
                showAccessibleDialog({ title: t('aiSettings'), message: (r && r.error) || 'Error', showCancel: false });
              }
            }).catch(function (err) {
              showAccessibleDialog({ title: t('aiSettings'), message: (err && err.message) || 'Network error', showCancel: false });
            });
          });
        });

        actions.appendChild(cancelBtn);
        actions.appendChild(saveBtn);
        dialog.appendChild(actions);
        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);
        unbindVp = bindModalViewport(backdrop, dialog);

        function onCfgKey(e) {
          if (e.key === 'Escape') { e.preventDefault(); closeCfg(); }
        }
        document.addEventListener('keydown', onCfgKey, true);
        backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeCfg(); });
        provSel.focus();
      });
  }

  function buildIframeCss(resolved) {
    var isPrePaginated = document.documentElement.classList.contains('book-pre-paginated');
    var typo = getTypo();
    var baseFix = 'img{max-width:100% !important;height:auto !important;object-fit:contain;} math{font-family:math,"STIX Two Math","Cambria Math",serif;} msub,msup,msubsup{font-size:inherit;vertical-align:baseline;} ';
    if (isProtected()) {
      baseFix += 'html,body,*{user-select:none !important;-webkit-user-select:none !important;} ';
    } else {
      baseFix += 'html,body,p,span,div,h1,h2,h3,h4,h5,h6,li,blockquote,em,strong,a{user-select:text !important;-webkit-user-select:text !important;-webkit-touch-callout:default !important;} ';
    }
    if (!isPrePaginated) {
      baseFix += 'img:not(a img){cursor:zoom-in;pointer-events:auto !important;} html.bibi-flick-hot img{pointer-events:none !important;} ';
      if (getPref(COLS_KEY, 'bibi_cols', '1') === '2' && window.innerWidth >= 900) {
        baseFix += 'body{column-count:2;column-gap:2.5em;} ';
      }
      if (typo.font === 'accessible') {
        baseFix += 'body,p,li,blockquote,dd,dt,td,th,a,h1,h2,h3,h4,h5,h6{font-family:"Atkinson Hyperlegible","Verdana","Tahoma",sans-serif !important;letter-spacing:0.02em !important;word-spacing:0.06em !important;} code,pre,kbd,samp{font-family:ui-monospace,SFMono-Regular,Consolas,monospace !important;letter-spacing:normal !important;word-spacing:normal !important;} ';
        if (!typo.line) baseFix += 'body,p,li,blockquote{line-height:1.65 !important;} ';
      } else if (typo.font === 'serif') {
        baseFix += 'body,p,li,blockquote,dd,dt,td,th,a,h1,h2,h3,h4,h5,h6{font-family:Georgia,"Iowan Old Style","Palatino Linotype",serif !important;} ';
      } else if (typo.font === 'sans') {
        baseFix += 'body,p,li,blockquote,dd,dt,td,th,a,h1,h2,h3,h4,h5,h6{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important;} ';
      }
      if (typo.size && typo.size !== 100) {
        baseFix += 'html{font-size:' + typo.size + '% !important;} ';
      }
      if (typo.line) {
        baseFix += 'body,p,li,blockquote,dd,dt{line-height:' + typo.line + ' !important;} ';
      }
      if (typo.margin) {
        baseFix += 'body{padding-left:' + typo.margin + 'px !important;padding-right:' + typo.margin + 'px !important;box-sizing:border-box !important;} ';
      }
    }
    if (resolved === 'oled') {
      return baseFix + 'html,body{background:#000000 !important;color:#d8d2c6 !important;} a{color:#d48972 !important;} img,svg{opacity:0.88;}';
    }
    if (resolved === 'dark') {
      return baseFix + 'html,body{background:#161513 !important;color:#e6dfd3 !important;} a{color:#c97b63 !important;} img,svg{opacity:0.92;}';
    }
    if (resolved === 'sepia') {
      return baseFix + 'html,body{background:#efe5cf !important;color:#382a1a !important;} a{color:#7c4a15 !important;}';
    }
    return baseFix;
  }

  function applyIframeStyles(iframe, resolved, prebuiltCss) {
    try {
      var doc = iframe.contentDocument;
      if (!doc || !doc.head) return;
      var typo = getTypo();
      if (typo.font === 'accessible' && !document.documentElement.classList.contains('book-pre-paginated')) {
        if (!doc.getElementById('bibi-atkinson-font')) {
          var fl = doc.createElement('link');
          fl.id = 'bibi-atkinson-font';
          fl.rel = 'stylesheet';
          fl.href = new URL('resources/fonts/atkinson-hyperlegible.css', window.location.href).href;
          doc.head.appendChild(fl);
        }
      }
      var css = typeof prebuiltCss === 'string' ? prebuiltCss : buildIframeCss(resolved);
      var id = 'bibi-injected-theme';
      var st = doc.getElementById(id);
      if (!st) {
        st = doc.createElement('style');
        st.id = id;
        doc.head.appendChild(st);
      }
      if (st.textContent !== css) st.textContent = css;
    } catch (e) {}
  }

  function updateThemeButtons(mode) {
    var dict = I18N[getLang()] || I18N.fr;
    var label = dict.themePrefix + (dict.themes[mode] || dict.themes.auto);
    var iconHtml = svgIconHtml('theme-' + (THEMES.indexOf(mode) !== -1 ? mode : 'auto'));
    var libBtn = document.getElementById('bibi-lib-theme-btn');
    if (libBtn) { libBtn.innerHTML = iconHtml; libBtn.setAttribute('aria-label', label); libBtn.title = label; }
    var swatches = document.querySelectorAll('#bibi-typo-panel [data-bibi-theme-opt]');
    for (var i = 0; i < swatches.length; i++) {
      swatches[i].setAttribute('aria-pressed', swatches[i].getAttribute('data-bibi-theme-opt') === mode ? 'true' : 'false');
    }
  }

  var activeLibToast = null;
  function cycleTheme() {
    var cur = getPref(THEME_KEY, 'bibi_theme', 'auto');
    var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    setPref(THEME_KEY, 'bibi_theme', next);
    applyTheme(next);
    if (typeof activeLibToast === 'function' && document.documentElement.classList.contains('bibi-lib-open')) {
      var dict = I18N[getLang()] || I18N.fr;
      activeLibToast(dict.themePrefix + (dict.themes[next] || dict.themes.auto));
    }
  }

  function applyTheme(mode) {
    var resolved = resolveTheme(mode);
    document.documentElement.setAttribute('data-bibi-theme', resolved);
    updateThemeButtons(mode);
    var iframes = document.querySelectorAll('#bibi-main iframe.item, iframe.item');
    if (!iframes.length) return;
    var css = buildIframeCss(resolved);
    for (var i = 0; i < iframes.length; i++) applyIframeStyles(iframes[i], resolved, css);
  }

  function getIframeChapterKey(iframe) {
    if (!iframe) return '';
    if (iframe.dataset && iframe.dataset.bibiChapterKey) return iframe.dataset.bibiChapterKey;
    var key = iframe.getAttribute('name') || iframe.id || '';
    // The chapter's own file: "frame-N" is not known for a chapter that is not in the page yet, and a
    // highlight was then also shown in the other chapters that hold the same words.
    if (__BIBI_STATIC__ && iframe.AnchorPath) key = iframe.AnchorPath;
    if (!key) {
      var all = document.querySelectorAll('iframe');
      for (var i = 0; i < all.length; i++) {
        if (all[i] === iframe) { key = 'frame-' + i; break; }
      }
    }
    if (iframe.dataset) iframe.dataset.bibiChapterKey = key;
    return key;
  }

  var highlightsCache = null;
  var highlightsCacheKey = '';
  function hlStorageKey() { return 'bibi-highlights:' + (__BIBI_STATIC__ ? Static.bookKey() : getBookId()); }
  function loadHighlights() {
    var k = hlStorageKey();
    if (highlightsCache && highlightsCacheKey === k) return highlightsCache;
    highlightsCacheKey = k;
    try { highlightsCache = JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { highlightsCache = []; }
    if (!Array.isArray(highlightsCache)) highlightsCache = [];
    return highlightsCache;
  }
  function saveHighlights(list) {
    highlightsCacheKey = hlStorageKey();
    highlightsCache = list;
    try { localStorage.setItem(highlightsCacheKey, JSON.stringify(list)); } catch (e) {}
  }

  function wrapRangeTextNodes(doc, range, id, color) {
    var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      try {
        if (range.intersectsNode(n)) nodes.push(n);
      } catch (e) {}
    }
    for (var i = 0; i < nodes.length; i++) {
      var tn = nodes[i];
      if (tn.parentNode && tn.parentNode.classList && tn.parentNode.classList.contains('bibi-user-hl')) continue;
      var start = (tn === range.startContainer) ? range.startOffset : 0;
      var end = (tn === range.endContainer) ? range.endOffset : tn.nodeValue.length;
      if (end <= start) continue;
      var subRange = doc.createRange();
      subRange.setStart(tn, start);
      subRange.setEnd(tn, end);
      var mark = doc.createElement('mark');
      mark.className = 'bibi-user-hl';
      mark.setAttribute('data-bibi-hl-id', id);
      mark.style.cssText = 'background:' + (color || '#fef08a') + ' !important;color:#111 !important;padding:0 1px;border-radius:2px;';
      try { subRange.surroundContents(mark); } catch (e) {}
    }
  }

  function applySavedHighlightsToDoc(doc, chapterKey) {
    if (!doc || !doc.body) return;
    var list = loadHighlights();
    if (!list.length) return;
    var pending = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item.text) continue;
      if (item.chapter && chapterKey && item.chapter !== chapterKey) continue;
      if (doc.querySelector('[data-bibi-hl-id="' + item.id + '"]')) continue;
      pending.push(item);
    }
    if (!pending.length) return;

    var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null, false);
    var allNodes = [];
    var fullText = '';
    var n;
    while ((n = walker.nextNode())) {
      allNodes.push({ node: n, start: fullText.length, end: fullText.length + n.nodeValue.length });
      fullText += n.nodeValue;
    }
    if (!allNodes.length) return;

    var matches = [];
    for (var p = 0; p < pending.length; p++) {
      var it = pending[p];
      var idx = fullText.indexOf(it.text);
      var matchLen = it.text.length;
      if (idx === -1 && it.text.length > 48) {
        var snippet = it.text.slice(0, 48);
        idx = fullText.indexOf(snippet);
        matchLen = snippet.length;
      }
      if (idx !== -1) {
        matches.push({ item: it, start: idx, end: idx + matchLen });
      }
    }
    if (!matches.length) return;

    // Apply in reverse document order so earlier text node offsets stay valid without re-walking the DOM
    matches.sort(function (a, b) { return b.start - a.start; });
    for (var m = 0; m < matches.length; m++) {
      var cur = matches[m];
      var range = doc.createRange();
      var started = false;
      for (var j = 0; j < allNodes.length; j++) {
        var seg = allNodes[j];
        if (!started && seg.end > cur.start) {
          range.setStart(seg.node, Math.max(0, cur.start - seg.start));
          started = true;
        }
        if (started && seg.end >= cur.end) {
          range.setEnd(seg.node, Math.min(seg.node.nodeValue.length, cur.end - seg.start));
          break;
        }
      }
      if (started) wrapRangeTextNodes(doc, range, cur.item.id, cur.item.color);
    }
  }

  function revealElementInReader(iframe, el) {
    if (!el) return;
    try {
      var spreadBox = iframe ? iframe.closest('div.spread-box') : null;
      if (window.Bibi && typeof window.Bibi.focusOn === 'function') {
        window.Bibi.focusOn({ Destination: { Element: el } }).catch(function () {
          if (spreadBox) spreadBox.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        });
      } else if (spreadBox && !spreadBox.classList.contains('current')) {
        spreadBox.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    } catch (e) {}
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); } catch (e) { el.scrollIntoView(); }
  }

  var selectModeActive = false;
  var openLoaderDismissed = false;
  function hideOpenLoader() {
    if (openLoaderDismissed) return;
    openLoaderDismissed = true;
    var ld = document.getElementById('bibi-open-loader');
    if (ld) {
      ld.classList.add('done');
      setTimeout(function () { if (ld.parentNode) ld.parentNode.removeChild(ld); }, 350);
    }
  }

  // Save only reading percentage for the library "Resume" badge;
  // exact position restoration is handled natively by Bibi (resume-from-last-position: "yes").
  function saveReadingProgress() {
    var bookId = getBookId();
    if (!bookId) return;
    try {
      var main = document.getElementById('bibi-main');
      var pctEl = document.querySelector('#bibi-nombre .bibi-nombre-percent, #bibi-nombre');
      var pct = 0;
      if (pctEl) {
        var m = (pctEl.textContent || '').match(/(\d+(?:\.\d+)?)\s*%/);
        if (m) pct = Math.round(parseFloat(m[1]));
      }
      if (!pct && main) {
        var maxY = Math.max(1, main.scrollHeight - main.clientHeight);
        var maxX = Math.max(1, main.scrollWidth - main.clientWidth);
        pct = Math.min(100, Math.round(Math.max(main.scrollTop / maxY, main.scrollLeft / maxX) * 100));
      }
      var payload = JSON.stringify({ pct: pct, ts: Date.now() });
      // localStorage for every book; a single cookie for the last one only (one per book
      // used to pile up until the request headers became too large for the server).
      try { localStorage.setItem('bibi-progress:' + bookId, payload); } catch (e) {}
      setCookie('bibi_progress_last', bookSlug(bookId) + '|' + payload, 365);
    } catch (e) {}
  }

  var activeSearchController = null;
  var activeShortcutHandler = null;
  var activeShortcutDismiss = null;
  var activeLightboxOpener = null;

  function handleFindShortcut(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (String(e.key || '').toLowerCase() !== 'f') return;
    if (document.documentElement.classList.contains('bibi-lib-open')) {
      var libSearchWrap = document.getElementById('bibi-lib-search-wrap');
      var libSearchToggle = document.getElementById('bibi-lib-search-toggle');
      var libSearch = document.getElementById('bibi-lib-search');
      if (libSearch) {
        e.preventDefault();
        e.stopPropagation();
        if (libSearchWrap && !libSearchWrap.classList.contains('open')) {
          libSearchWrap.hidden = false;
          libSearchWrap.classList.add('open');
          if (libSearchToggle) libSearchToggle.setAttribute('aria-expanded', 'true');
        }
        libSearch.focus();
        libSearch.select();
      }
      return;
    }
    if (activeSearchController && typeof activeSearchController.open === 'function') {
      e.preventDefault();
      e.stopPropagation();
      activeSearchController.open();
    }
  }

  function copyTextToClipboard(str) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(str).catch(function () {
        return fallbackCopyText(str);
      });
    }
    return fallbackCopyText(str);
  }
  function fallbackCopyText(str) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = str;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject();
      } catch (err) { reject(err); }
    });
  }

  // Couvertures : image nommée "cover" ou image occupant presque toute la page.
  // Elles ne doivent pas ouvrir la visionneuse plein écran (le toucher sert à tourner la page).
  function isBookCoverImage(el) {
    var hay = [
      el.getAttribute('src') || '',
      el.getAttribute('alt') || '',
      el.getAttribute('id') || '',
      el.getAttribute('class') || ''
    ].join(' ');
    if (/cover/i.test(hay)) return true;
    if (el.closest && el.closest('[id*="cover" i], [class*="cover" i]')) return true;
    var view = el.ownerDocument && el.ownerDocument.defaultView;
    var vw = view ? view.innerWidth : window.innerWidth;
    var vh = view ? view.innerHeight : window.innerHeight;
    var rect = el.getBoundingClientRect();
    return rect.width >= vw * 0.6 && rect.height >= vh * 0.6;
  }

  function findLightboxTarget(rawTarget) {
    if (document.documentElement.classList.contains('book-pre-paginated') || selectModeActive) return null;
    var target = rawTarget && rawTarget.closest ? rawTarget.closest('img, svg') : null;
    if (!target || (target.closest && target.closest('a[href]'))) return null;
    var rect = target.getBoundingClientRect();
    if (rect.width < 48 && rect.height < 48) return null;
    if (isBookCoverImage(target)) return null;
    return target;
  }

  function handleIframeImageClick(e, doc) {
    if (typeof activeLightboxOpener !== 'function') return;
    var sel = doc.getSelection ? doc.getSelection() : null;
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    var target = findLightboxTarget(e.target);
    if (!target) return;
    var fig = target.closest ? target.closest('figure') : null;
    var figCap = fig ? fig.querySelector('figcaption') : null;
    var caption = (target.getAttribute && target.getAttribute('alt')) || (figCap ? figCap.textContent.trim() : '') || '';
    var tag = (target.tagName || '').toLowerCase();
    if (tag === 'img') {
      var src = target.currentSrc || target.getAttribute('src') || '';
      if (!src || !/^(blob:|data:image\/|https?:)/i.test(src) || (target.complete && target.naturalWidth === 0)) return;
      e.preventDefault();
      e.stopPropagation();
      activeLightboxOpener(src, caption, false);
    } else if (tag === 'svg') {
      try {
        var svgStr = new XMLSerializer().serializeToString(target);
        if (!/\bxmlns=/.test(svgStr)) {
          svgStr = svgStr.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        var blobUrl = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }));
        e.preventDefault();
        e.stopPropagation();
        activeLightboxOpener(blobUrl, caption, true);
      } catch (err) {}
    }
  }

  function hookIframe(iframe) {
    if (iframe.dataset.bibiEnhancedHooked) return;
    iframe.dataset.bibiEnhancedHooked = '1';
    var onLoad = function () {
      try {
        // Skip empty initial about:blank before Bibi sets the real blob: document (saves 50% per-chapter work on large books).
        if (!iframe.src || iframe.src === 'about:blank') return;
        var doc = iframe.contentDocument;
        if (!doc || !doc.body) return;
        var resolved = resolveTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
        applyIframeStyles(iframe, resolved);
        if (doc.__bibiEnhancedBound) return;
        doc.__bibiEnhancedBound = true;
        if (!openLoaderDismissed && doc.body.firstChild) {
          hideOpenLoader();
        }
        window.dispatchEvent(new CustomEvent('bibi:before-chapter-display', { detail: { document: doc } }));
        applySavedHighlightsToDoc(doc, getIframeChapterKey(iframe));
        doc.addEventListener('keydown', handleFindShortcut, true);
        doc.addEventListener('keydown', function (e) {
          if (typeof activeShortcutHandler === 'function') activeShortcutHandler(e);
        });
        // Prevent tapping an eligible illustration in a reflowable book from triggering Bibi's edge page flip.
        ['pointerdown', 'pointerup'].forEach(function (evName) {
          doc.addEventListener(evName, function (e) {
            if (findLightboxTarget(e.target)) e.stopPropagation();
          }, true);
        });
        doc.addEventListener('click', function (e) {
          if (typeof activeShortcutDismiss === 'function') activeShortcutDismiss();
          handleIframeImageClick(e, doc);
        }, true);
        if (isProtected()) {
          doc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
          doc.addEventListener('copy', function (e) { e.preventDefault(); });
        } else {
          var guardSelectionEvent = function (e) {
            var sel = doc.getSelection ? doc.getSelection() : null;
            if (selectModeActive || (sel && !sel.isCollapsed && sel.toString().trim().length > 0)) {
              e.stopPropagation();
            }
          };
          ['touchstart', 'touchmove', 'pointerdown', 'pointermove', 'mousedown', 'mousemove'].forEach(function (evName) {
            doc.addEventListener(evName, guardSelectionEvent, true);
          });
        }
        var selTimer = null;
        var scheduleSelCheck = function () {
          clearTimeout(selTimer);
          selTimer = setTimeout(function () { handleSelectionInDoc(doc, iframe); }, 180);
        };
        doc.addEventListener('mouseup', function () { handleSelectionInDoc(doc, iframe); });
        doc.addEventListener('touchend', scheduleSelCheck, { passive: true });
        doc.addEventListener('selectionchange', scheduleSelCheck);
      } catch (e) {}
    };
    iframe.addEventListener('load', onLoad);
    if (iframe.src && iframe.src !== 'about:blank') onLoad();
  }

  var activeSel = null;
  function handleSelectionInDoc(doc, iframe) {
    var pop = document.getElementById('bibi-sel-popover');
    if (!pop) return;
    var sel = doc.getSelection ? doc.getSelection() : null;
    var text = sel ? sel.toString().trim() : '';
    if (!text || text.length < 2) {
      pop.classList.remove('open');
      activeSel = null;
      return;
    }
    window.dispatchEvent(new CustomEvent('bibi:text-selected', { detail: { text: text } }));
    try {
      var rect = sel.getRangeAt(0).getBoundingClientRect();
      var fRect = iframe.getBoundingClientRect();
      var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
      var left = Math.max(10, Math.min(window.innerWidth - 260, fRect.left + rect.left));
      var top = fRect.top + rect.top - 44;
      if (isTouch || top < 52) {
        var below = fRect.top + rect.bottom + 12;
        if (below + 48 < window.innerHeight - 90) top = below;
      }
      top = Math.max(52, Math.min(window.innerHeight - 104, top));
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
      pop.classList.add('open');
      activeSel = {
        doc: doc,
        iframe: iframe,
        chapter: getIframeChapterKey(iframe),
        sel: sel,
        range: sel.getRangeAt(0).cloneRange(),
        text: text
      };
    } catch (e) {
      pop.classList.remove('open');
    }
  }

  function initReaderTools() {
    document.documentElement.lang = getLang();

    var mode = getPref(THEME_KEY, 'bibi_theme', 'auto');
    applyTheme(mode);
    applyBrightness(getTypo().bright);
    if (getPref(CALM_KEY, 'bibi_calm', '0') === '1') {
      document.documentElement.classList.add('bibi-calm');
    }

    if (getBookId() && !document.getElementById('bibi-open-loader')) {
      var loader = document.createElement('div');
      loader.id = 'bibi-open-loader';
      loader.setAttribute('role', 'status');
      loader.setAttribute('aria-live', 'polite');
      var spin = document.createElement('div');
      spin.className = 'bibi-open-spinner';
      spin.setAttribute('aria-hidden', 'true');
      var span = document.createElement('span');
      span.textContent = t('openingBook');
      loader.appendChild(spin);
      loader.appendChild(span);
      document.body.appendChild(loader);
      setTimeout(hideOpenLoader, 6000);
      // Embedded without autostart, Bibi waits for a click on its "open" button, which the loader would cover.
      document.addEventListener('bibi:waits', hideOpenLoader);
    }

    // The book could not be opened (DRM, empty reading order, invalid file…): say why, instead of an endless spinner.
    document.addEventListener('bibi:x_x', function (e) {
      hideOpenLoader();
      var err = e && e.detail;
      var msg = String((err && err.message) || err || '').replace(/^(Error:\s*)+/, '');
      if (!msg || document.getElementById('bibi-open-error')) return;
      showAccessibleDialog({ title: t('bookOpenFailed'), message: msg, showCancel: false, onClose: __BIBI_STATIC__ ? Static.goHome : undefined });
      var last = document.querySelector('.bibi-modal:last-of-type');
      if (last) last.id = 'bibi-open-error';
    });

    var progTimer = null;
    var mainEl = document.getElementById('bibi-main');
    if (mainEl) {
      mainEl.addEventListener('scroll', function () {
        clearTimeout(progTimer);
        progTimer = setTimeout(saveReadingProgress, 500);
      }, { passive: true });
    }
    window.addEventListener('beforeunload', saveReadingProgress);

    var tools = document.createElement('div');
    tools.id = 'bibi-reader-tools';
    tools.setAttribute('role', 'toolbar');
    tools.setAttribute('aria-label', t('notes') + ' / ' + t('search'));
    stopAllBubbling(tools);

    var storeFab = document.createElement('button');
    storeFab.id = 'bibi-store-fab';
    storeFab.className = 'bibi-search-btn';
    storeFab.type = 'button';
    storeFab.textContent = t('storeBtn');
    storeFab.setAttribute('aria-label', t('storeBtn'));
    storeFab.title = t('storeBtn');
    function goToLibrary() {
      saveReadingProgress();
      window.location.href = window.location.pathname;
    }
    storeFab.addEventListener('click', goToLibrary);

    // "Back to the library" goes first in the left of Bibi's menu bar (top left), drawn like Bibi's own buttons.
    // Fallback: the old button in the bottom toolbar when the menu is not available.
    function addLibraryToMenu() {
      var I = window.I, O = window.O;
      if (document.getElementById('bibi-buttongroup_library')) return true;
      if (!I || !I.Menu || !I.Menu.L || typeof I.Menu.L.addButtonGroup !== 'function') return false;
      var label = { default: t('backToLibrary'), en: t('backToLibrary'), ja: t('backToLibrary') };
      if (O && O.Language) label[O.Language] = t('backToLibrary');
      var group = I.Menu.L.addButtonGroup({ Sticky: true, id: 'bibi-buttongroup_library' });
      if (!group) return false;
      var btn = group.addButton({
        Type: 'normal',
        Labels: { default: label },
        Icon: '<span class="bibi-icon bibi-icon-library"></span>',
        Help: true,
        action: goToLibrary
      });
      if (btn) btn.setAttribute('aria-label', t('backToLibrary'));
      I.Menu.L.insertBefore(group, I.Menu.L.firstChild);
      storeFab.style.display = 'none'; // the bottom-toolbar button is only a fallback
      return true;
    }
    if (!addLibraryToMenu()) document.addEventListener('bibi:created-menu', addLibraryToMenu);

    var typoFab = document.createElement('button');
    typoFab.id = 'bibi-typo-fab';
    typoFab.className = 'bibi-reader-icon-btn bibi-typo-icon-btn';
    typoFab.type = 'button';
    typoFab.textContent = 'Aa';
    typoFab.setAttribute('aria-label', t('typoTitle'));
    typoFab.setAttribute('aria-expanded', 'false');
    typoFab.setAttribute('aria-controls', 'bibi-typo-panel');
    typoFab.title = t('typoTitle');

    var typoPanel = document.createElement('div');
    typoPanel.id = 'bibi-typo-panel';
    typoPanel.dir = getLangMeta().dir;
    typoPanel.setAttribute('role', 'region');
    typoPanel.setAttribute('aria-label', t('typoTitle'));
    stopAllBubbling(typoPanel);
    document.body.appendChild(typoPanel);

    function closeTypoPanel(restoreFocus) {
      if (!typoPanel.classList.contains('open')) return;
      typoPanel.classList.remove('open');
      typoFab.setAttribute('aria-expanded', 'false');
      if (restoreFocus) typoFab.focus();
    }

    function applyTypoAndRefresh(needsRelayout) {
      applyTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
      renderTypoPanel();
      if (needsRelayout) scheduleReaderRelayout();
    }

    function renderTypoPanel() {
      var typo = getTypo();
      var cols = getPref(COLS_KEY, 'bibi_cols', '1');
      var curTheme = getPref(THEME_KEY, 'bibi_theme', 'auto');
      typoPanel.textContent = '';

      var header = document.createElement('div');
      header.className = 'bibi-notes-header';
      var heading = document.createElement('span');
      heading.textContent = t('typoTitle');
      var closeTypoBtn = document.createElement('button');
      closeTypoBtn.type = 'button';
      closeTypoBtn.className = 'bibi-hl-btn';
      closeTypoBtn.setAttribute('aria-label', t('close'));
      closeTypoBtn.title = t('close');
      closeTypoBtn.textContent = '✕';
      closeTypoBtn.addEventListener('click', function () { closeTypoPanel(true); });
      header.appendChild(heading);
      header.appendChild(closeTypoBtn);
      typoPanel.appendChild(header);

      // Theme swatches row (Auto, Light, Sepia, Dark, OLED) unified inside Aa panel
      var themeRow = document.createElement('div');
      themeRow.className = 'bibi-typo-row';
      var themeLbl = document.createElement('span');
      themeLbl.className = 'bibi-typo-label';
      themeLbl.textContent = t('typoTheme');
      var themeGrp = document.createElement('div');
      themeGrp.className = 'bibi-typo-group bibi-theme-swatches';
      themeGrp.setAttribute('role', 'group');
      themeGrp.setAttribute('aria-label', t('typoTheme'));
      var themeNames = t('themes') || {};
      THEMES.forEach(function (th) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'bibi-typo-opt bibi-theme-opt';
        b.setAttribute('data-bibi-theme-opt', th);
        b.setAttribute('aria-pressed', curTheme === th ? 'true' : 'false');
        var dot = document.createElement('span');
        dot.className = 'bibi-theme-dot bibi-theme-dot-' + th;
        dot.setAttribute('aria-hidden', 'true');
        var tx = document.createElement('span');
        tx.textContent = themeNames[th] || th;
        b.appendChild(dot);
        b.appendChild(tx);
        b.addEventListener('click', function () {
          setPref(THEME_KEY, 'bibi_theme', th);
          applyTheme(th);
        });
        themeGrp.appendChild(b);
      });
      themeRow.appendChild(themeLbl);
      themeRow.appendChild(themeGrp);
      typoPanel.appendChild(themeRow);

      function addOptionRow(labelText, items, currentVal, onPick) {
        var row = document.createElement('div');
        row.className = 'bibi-typo-row';
        var lbl = document.createElement('span');
        lbl.className = 'bibi-typo-label';
        lbl.textContent = labelText;
        var grp = document.createElement('div');
        grp.className = 'bibi-typo-group';
        grp.setAttribute('role', 'group');
        grp.setAttribute('aria-label', labelText);
        items.forEach(function (it) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'bibi-typo-opt';
          b.textContent = it.label;
          b.setAttribute('aria-pressed', currentVal === it.val ? 'true' : 'false');
          b.addEventListener('click', function () { onPick(it.val); });
          grp.appendChild(b);
        });
        row.appendChild(lbl);
        row.appendChild(grp);
        typoPanel.appendChild(row);
      }

      addOptionRow(t('typoFont'), [
        { val: 'book', label: t('typoFontBook') },
        { val: 'accessible', label: t('typoFontAccessible') },
        { val: 'serif', label: t('typoFontSerif') },
        { val: 'sans', label: t('typoFontSans') }
      ], typo.font, function (val) {
        setTypo({ font: val });
        applyTypoAndRefresh(true);
      });

      // Text size row (A- / 100% / A+)
      var sizeRow = document.createElement('div');
      sizeRow.className = 'bibi-typo-row';
      var sizeLbl = document.createElement('span');
      sizeLbl.className = 'bibi-typo-label';
      sizeLbl.textContent = t('typoSize');
      var sizeGrp = document.createElement('div');
      sizeGrp.className = 'bibi-typo-group';
      sizeGrp.setAttribute('role', 'group');
      sizeGrp.setAttribute('aria-label', t('typoSize'));
      var decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'bibi-typo-opt';
      decBtn.textContent = 'A−';
      decBtn.setAttribute('aria-label', t('typoSizeSmaller'));
      decBtn.disabled = typo.size <= 75;
      decBtn.addEventListener('click', function () { setTypo({ size: typo.size - 10 }); applyTypoAndRefresh(true); });
      var valBtn = document.createElement('button');
      valBtn.type = 'button';
      valBtn.className = 'bibi-typo-opt';
      valBtn.textContent = typo.size + '%';
      valBtn.setAttribute('aria-label', t('typoSizeReset'));
      valBtn.setAttribute('aria-pressed', typo.size === 100 ? 'true' : 'false');
      valBtn.addEventListener('click', function () { setTypo({ size: 100 }); applyTypoAndRefresh(true); });
      var incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'bibi-typo-opt';
      incBtn.textContent = 'A+';
      incBtn.setAttribute('aria-label', t('typoSizeLarger'));
      incBtn.disabled = typo.size >= 175;
      incBtn.addEventListener('click', function () { setTypo({ size: typo.size + 10 }); applyTypoAndRefresh(true); });
      sizeGrp.appendChild(decBtn);
      sizeGrp.appendChild(valBtn);
      sizeGrp.appendChild(incBtn);
      sizeRow.appendChild(sizeLbl);
      sizeRow.appendChild(sizeGrp);
      typoPanel.appendChild(sizeRow);

      addOptionRow(t('typoLine'), [
        { val: 0, label: t('typoDefault') },
        { val: 1.35, label: '1.35' },
        { val: 1.6, label: '1.6' },
        { val: 1.9, label: '1.9' }
      ], typo.line, function (val) {
        setTypo({ line: val });
        applyTypoAndRefresh(true);
      });

      addOptionRow(t('typoMargin'), [
        { val: 0, label: t('typoDefault') },
        { val: 16, label: 'S' },
        { val: 32, label: 'M' },
        { val: 56, label: 'L' }
      ], typo.margin, function (val) {
        setTypo({ margin: val });
        applyTypoAndRefresh(true);
      });

      addOptionRow(t('typoCols'), [
        { val: '1', label: t('cols1') },
        { val: '2', label: t('cols2') }
      ], cols, function (val) {
        setPref(COLS_KEY, 'bibi_cols', val);
        applyTypoAndRefresh(true);
      });

      // Night brightness dimmer slider (50%–100%, applies to both reflowable & manga)
      var brightRow = document.createElement('div');
      brightRow.className = 'bibi-typo-row';
      var brightHead = document.createElement('div');
      brightHead.className = 'bibi-typo-slider-head';
      var brightLbl = document.createElement('label');
      brightLbl.className = 'bibi-typo-label';
      brightLbl.setAttribute('for', 'bibi-bright-range');
      brightLbl.textContent = t('typoBrightness');
      var brightVal = document.createElement('span');
      brightVal.className = 'bibi-typo-val';
      brightVal.textContent = typo.bright + '%';
      brightHead.appendChild(brightLbl);
      brightHead.appendChild(brightVal);
      var brightRange = document.createElement('input');
      brightRange.id = 'bibi-bright-range';
      brightRange.className = 'bibi-typo-range';
      brightRange.type = 'range';
      brightRange.min = '50';
      brightRange.max = '100';
      brightRange.step = '5';
      brightRange.value = String(typo.bright);
      brightRange.setAttribute('aria-label', t('typoBrightness'));
      brightRange.addEventListener('input', function () {
        var v = parseInt(this.value, 10) || 100;
        setTypo({ bright: v });
        applyBrightness(v);
        brightVal.textContent = v + '%';
      });
      brightRow.appendChild(brightHead);
      brightRow.appendChild(brightRange);
      typoPanel.appendChild(brightRow);

      var footer = document.createElement('div');
      footer.className = 'bibi-typo-footer';
      var resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'bibi-hl-btn';
      resetBtn.textContent = t('typoReset');
      resetBtn.addEventListener('click', function () {
        setTypo({ font: 'book', size: 100, line: 0, margin: 0, bright: 100 });
        setPref(COLS_KEY, 'bibi_cols', '1');
        applyBrightness(100);
        applyTypoAndRefresh(true);
      });
      footer.appendChild(resetBtn);
      typoPanel.appendChild(footer);
    }

    var searchFab = document.createElement('button');
    searchFab.id = 'bibi-search-fab';
    searchFab.className = 'bibi-reader-icon-btn';
    searchFab.type = 'button';
    searchFab.innerHTML = svgIconHtml('search');
    searchFab.setAttribute('aria-label', t('search'));
    searchFab.setAttribute('aria-expanded', 'false');
    searchFab.setAttribute('aria-controls', 'bibi-search-bar');
    searchFab.title = t('search');

    // Read aloud: the module (bibi-tts.js) is only downloaded on the first tap.
    var ttsFab = null;
    var openTtsPlayer = null;
    if ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') {
      ttsFab = document.createElement('button');
      ttsFab.id = 'bibi-tts-fab';
      ttsFab.className = 'bibi-reader-icon-btn';
      ttsFab.type = 'button';
      ttsFab.innerHTML = svgIconHtml('audio');
      ttsFab.setAttribute('aria-label', t('readAloud'));
      ttsFab.setAttribute('aria-pressed', 'false');
      ttsFab.title = t('readAloud');
      var ttsLoading = null;
      var loadTts = function () {
        if (window.BibiTTS) return Promise.resolve();
        if (ttsLoading) return ttsLoading;
        ttsLoading = new Promise(function (resolve, reject) {
          var sc = document.createElement('script');
          // The build hash changes whenever bibi-tts.js changes, so a new module is never served from an old cache.
          sc.src = 'resources/scripts/bibi-tts.js?v=' + (typeof __BIBI_TTS_HASH__ !== 'undefined' ? __BIBI_TTS_HASH__ : '1');
          sc.onload = function () { window.BibiTTS ? resolve() : reject(); };
          sc.onerror = function () { ttsLoading = null; reject(); };
          document.head.appendChild(sc);
        });
        return ttsLoading;
      };
      openTtsPlayer = function (resumeSaved, forceMode) {
        if (!resumeSaved && window.BibiTTS && window.BibiTTS.isOpen()) { window.BibiTTS.close(); return; }
        ttsFab.setAttribute('aria-busy', 'true');
        loadTts().then(function () {
          ttsFab.setAttribute('aria-pressed', 'true');
          return window.BibiTTS.open({
            uiLang: getLang(),
            bookId: __BIBI_STATIC__ ? Static.bookKey() : getBookId(),
            resumeSaved: !!resumeSaved,
            forceMode: forceMode || '',
            showDialog: showAccessibleDialog,
            onClose: function () { ttsFab.setAttribute('aria-pressed', 'false'); ttsFab.focus(); }
          });
        }).catch(function () {
          showAccessibleDialog({ title: t('readAloud'), message: t('readAloudUnavailable'), showCancel: false });
        }).then(function () { ttsFab.removeAttribute('aria-busy'); });
      };
      ttsFab.addEventListener('click', function () {
        closeMoreMenu(false);
        openTtsPlayer(false);
      });
    }

    // Overflow menu (⋯): Notes, Offline pin, Download EPUB, Selection mode
    var moreFab = document.createElement('button');
    moreFab.id = 'bibi-more-fab';
    moreFab.className = 'bibi-reader-icon-btn';
    moreFab.type = 'button';
    moreFab.innerHTML = svgIconHtml('more');
    moreFab.setAttribute('aria-label', t('moreOptions'));
    moreFab.setAttribute('aria-expanded', 'false');
    moreFab.setAttribute('aria-controls', 'bibi-more-menu');
    moreFab.title = t('moreOptions');

    var moreMenu = document.createElement('div');
    moreMenu.id = 'bibi-more-menu';
    moreMenu.dir = getLangMeta().dir;
    moreMenu.setAttribute('role', 'menu');
    moreMenu.setAttribute('aria-label', t('moreOptions'));
    stopAllBubbling(moreMenu);

    function closeMoreMenu(restoreFocus) {
      if (!moreMenu.classList.contains('open')) return;
      moreMenu.classList.remove('open');
      moreFab.setAttribute('aria-expanded', 'false');
      if (restoreFocus) moreFab.focus();
    }

    var notesFab = document.createElement('button');
    notesFab.id = 'bibi-notes-fab';
    notesFab.className = 'bibi-more-item';
    notesFab.type = 'button';
    notesFab.setAttribute('role', 'menuitem');
    notesFab.setAttribute('aria-label', t('notes'));
    notesFab.setAttribute('aria-expanded', 'false');
    notesFab.setAttribute('aria-controls', 'bibi-notes-panel');
    function updateNotesMenuItem() {
      var n = loadHighlights().length;
      notesFab.textContent = '📝 ' + t('notes') + (n ? ' (' + n + ')' : '');
    }
    updateNotesMenuItem();
    moreMenu.appendChild(notesFab);

    var currentBookId = getBookId();
    var isCurrentEpub = !!(currentBookId && /\.epub$/i.test(currentBookId));
    var xrayFab = null;
    if (!__BIBI_STATIC__ && isCurrentEpub) {
      xrayFab = document.createElement('button');
      xrayFab.id = 'bibi-xray-fab';
      xrayFab.className = 'bibi-more-item';
      xrayFab.type = 'button';
      xrayFab.setAttribute('role', 'menuitem');
      xrayFab.setAttribute('aria-expanded', 'false');
      xrayFab.setAttribute('aria-controls', 'bibi-xray-panel');
      xrayFab.textContent = '✨ ' + t('xrayMenu');
      moreMenu.appendChild(xrayFab);
    }
    var offlineFab = null;
    if ('caches' in window && isCurrentEpub) {
      offlineFab = document.createElement('button');
      offlineFab.id = 'bibi-offline-fab';
      offlineFab.className = 'bibi-more-item';
      offlineFab.type = 'button';
      offlineFab.setAttribute('role', 'menuitem');
      var readerOfflineState = false;
      var updateReaderOfflineBtn = function (saved) {
        readerOfflineState = !!saved;
        var lbl = readerOfflineState ? t('offlineRemove') : t('offlineSave');
        offlineFab.textContent = (readerOfflineState ? '✓ ' : '⬇ ') + (readerOfflineState ? t('offlineBadge') : t('offlineSave'));
        offlineFab.setAttribute('aria-label', lbl);
        offlineFab.setAttribute('aria-pressed', readerOfflineState ? 'true' : 'false');
        offlineFab.title = lbl;
      };
      updateReaderOfflineBtn(false);
      var currentBookUrl = bookFileUrl(currentBookId);
      caches.open(BOOKS_CACHE_NAME).then(function (cache) {
        return cache.match(currentBookUrl, { ignoreSearch: true });
      }).then(function (hit) {
        updateReaderOfflineBtn(!!hit);
      }).catch(function () {});
      offlineFab.addEventListener('click', function () {
        if (readerOfflineState) {
          caches.open(BOOKS_CACHE_NAME).then(function (cache) {
            return cache.delete(currentBookUrl, { ignoreSearch: true });
          }).then(function () { updateReaderOfflineBtn(false); }).catch(function () {});
          return;
        }
        offlineFab.setAttribute('aria-busy', 'true');
        offlineFab.disabled = true;
        offlineFab.textContent = t('offlineSaving');
        fetch(currentBookUrl).then(function (resp) {
          if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 0));
          var len = parseInt(resp.headers.get('Content-Length') || '0', 10);
          if (len > MAX_PINNED_OFFLINE_BYTES) throw new Error('too large');
          return caches.open(BOOKS_CACHE_NAME).then(function (cache) {
            return cache.put(currentBookUrl, resp);
          });
        }).then(function () {
          updateReaderOfflineBtn(true);
        }).catch(function () {
          updateReaderOfflineBtn(false);
          showAccessibleDialog({ title: t('offlineSave'), message: t('offlineFailed'), showCancel: false });
        }).then(function () {
          offlineFab.removeAttribute('aria-busy');
          offlineFab.disabled = false;
        });
      });
      moreMenu.appendChild(offlineFab);
    }

    if (ENABLE_EPUB_DOWNLOAD && !isProtected() && isCurrentEpub) {
      var dlFab = document.createElement('a');
      dlFab.id = 'bibi-dl-fab';
      dlFab.className = 'bibi-more-item';
      dlFab.setAttribute('role', 'menuitem');
      dlFab.href = bookFileUrl(currentBookId);
      dlFab.setAttribute('download', currentBookId);
      dlFab.textContent = '💾 ' + t('downloadEpub');
      dlFab.setAttribute('aria-label', t('downloadEpub'));
      dlFab.addEventListener('click', function () { closeMoreMenu(false); });
      moreMenu.appendChild(dlFab);
    }

    var selModeFab = document.createElement('button');
    selModeFab.id = 'bibi-sel-mode-fab';
    selModeFab.className = 'bibi-more-item';
    selModeFab.type = 'button';
    selModeFab.setAttribute('role', 'menuitemcheckbox');
    selModeFab.setAttribute('aria-checked', 'false');
    selModeFab.setAttribute('aria-pressed', 'false');
    selModeFab.textContent = '✎ ' + t('selMode');
    selModeFab.addEventListener('click', function () {
      selectModeActive = !selectModeActive;
      selModeFab.classList.toggle('active', selectModeActive);
      selModeFab.setAttribute('aria-checked', selectModeActive ? 'true' : 'false');
      selModeFab.setAttribute('aria-pressed', selectModeActive ? 'true' : 'false');
      moreFab.classList.toggle('active', selectModeActive);
      closeMoreMenu(false);
    });
    moreMenu.appendChild(selModeFab);
    document.body.appendChild(moreMenu);

    tools.appendChild(storeFab);
    tools.appendChild(searchFab);
    tools.appendChild(typoFab);
    if (ttsFab) tools.appendChild(ttsFab);
    tools.appendChild(moreFab);
    document.body.appendChild(tools);
    if (document.documentElement.classList.contains('bibi-calm')) tools.inert = true;

    // The toolbar floats over the bottom of the page: keep the text above it, so no line is hidden behind the buttons.
    var relayouts = 0;
    function reserveToolbarSpace() {
      var main = document.getElementById('bibi-main');
      if (!window.S || !main || !tools.isConnected) return;
      var r = tools.getBoundingClientRect();
      var isCalm = document.documentElement.classList.contains('bibi-calm');
      var need = (isCalm || !r.height) ? 24 : Math.ceil(main.getBoundingClientRect().bottom - r.top + 8);
      need = Math.max(24, Math.min(need, 160));
      S['item-padding-bottom'] = need;
      // Pages already laid out with another margin: lay them out again (at most twice, never in a loop).
      var item = main.querySelector('iframe.item');
      if (item && item.style.paddingBottom && parseFloat(item.style.paddingBottom) !== need && window.L && L.Opened && relayouts < 2) {
        relayouts++;
        window.dispatchEvent(new Event((window.E && E.resize) || 'resize')); // Bibi listens to orientationchange on touch devices
      }
    }
    reserveToolbarSpace();
    document.addEventListener('bibi:opened', function () { setTimeout(reserveToolbarSpace, 0); });
    window.addEventListener('resize', function () { setTimeout(reserveToolbarSpace, 300); });
    updateThemeButtons(mode);

    // Selection popover for highlights/notes
    var pop = document.createElement('div');
    pop.id = 'bibi-sel-popover';
    pop.setAttribute('role', 'toolbar');
    pop.setAttribute('aria-label', t('highlightToolbar'));
    var colorNames = t('colorNames') || {};
    ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'].forEach(function (hex) {
      var cname = colorNames[hex] || hex;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bibi-hl-btn';
      b.setAttribute('data-color', hex);
      b.setAttribute('aria-label', t('highlightColor') + ' ' + cname);
      b.title = cname;
      b.style.background = hex;
      b.style.color = '#111';
      b.textContent = '●';
      pop.appendChild(b);
    });
    var addNoteBtn = document.createElement('button');
    addNoteBtn.type = 'button';
    addNoteBtn.className = 'bibi-hl-btn';
    addNoteBtn.setAttribute('data-color', '#fef08a');
    addNoteBtn.setAttribute('data-note', '1');
    addNoteBtn.textContent = t('addNote');
    pop.appendChild(addNoteBtn);
    if (!isProtected()) {
      var copyQuoteBtn = document.createElement('button');
      copyQuoteBtn.id = 'bibi-copy-quote-btn';
      copyQuoteBtn.type = 'button';
      copyQuoteBtn.className = 'bibi-hl-btn';
      copyQuoteBtn.setAttribute('data-copy', '1');
      copyQuoteBtn.textContent = t('copyQuote');
      copyQuoteBtn.setAttribute('aria-label', t('copyQuote'));
      copyQuoteBtn.title = t('copyQuote');
      pop.appendChild(copyQuoteBtn);
    }
    stopAllBubbling(pop);
    document.body.appendChild(pop);

    // Notes panel
    var notesPanel = document.createElement('div');
    notesPanel.id = 'bibi-notes-panel';
    notesPanel.dir = getLangMeta().dir;
    notesPanel.setAttribute('role', 'region');
    notesPanel.setAttribute('aria-label', t('notes'));
    stopAllBubbling(notesPanel);
    document.body.appendChild(notesPanel);

    function closeNotesPanel(restoreFocus) {
      if (!notesPanel.classList.contains('open')) return;
      notesPanel.classList.remove('open');
      notesFab.setAttribute('aria-expanded', 'false');
      if (restoreFocus && !tools.inert) moreFab.focus();
    }

    // ---- X-Ray & Anti-spoiler Recap panel (non-static EPUBs) ----
    var xrayPanel = null;
    function closeXrayPanel(restoreFocus) {
      if (!xrayPanel || !xrayPanel.classList.contains('open')) return;
      xrayPanel.classList.remove('open');
      if (xrayFab) xrayFab.setAttribute('aria-expanded', 'false');
      if (restoreFocus && !tools.inert) moreFab.focus();
    }
    if (xrayFab) {
      xrayPanel = document.createElement('div');
      xrayPanel.id = 'bibi-xray-panel';
      xrayPanel.dir = getLangMeta().dir;
      xrayPanel.setAttribute('role', 'region');
      xrayPanel.setAttribute('aria-label', t('xrayMenu'));
      stopAllBubbling(xrayPanel);
      document.body.appendChild(xrayPanel);

      var xrayTab = 'recap';
      var xrayEntityFilter = 'all';
      var xraySearchQuery = '';
      var xrayPollTimer = null;
      var xrayStepRunning = false;
      var xrayBooksCache = null;

      function getCurrentChapterIdx() {
        var cp = window.I && I.PageObserver && I.PageObserver.Current && I.PageObserver.Current.Pages && I.PageObserver.Current.Pages[0];
        if (!cp && window.I && I.PageObserver && I.PageObserver.IntersectingPages) cp = I.PageObserver.IntersectingPages[0];
        return (cp && cp.Item && typeof cp.Item.Index === 'number') ? cp.Item.Index : 0;
      }

      function stopXrayPolling() {
        if (xrayPollTimer) { clearTimeout(xrayPollTimer); xrayPollTimer = null; }
        xrayStepRunning = false;
      }

      function loadXrayAndRender() {
        var chIdx = getCurrentChapterIdx();
        fetch('xray.php?action=data&book=' + encodeURIComponent(currentBookId) + '&chapter=' + chIdx, { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .catch(function () { return { ok: false }; })
          .then(function (data) { renderXrayPanel(data, chIdx); });
      }

      function startXrayAnalysis(prevBook) {
        withSharedToken(function (token) {
          postAuthedJson('xray.php?action=generate&book=' + encodeURIComponent(currentBookId), token, {
            book: currentBookId,
            previous_book: prevBook || ''
          }).then(function (res) {
            if (!res || !res.ok) {
              showAccessibleDialog({ title: t('xrayMenu'), message: (res && res.error) || 'Error', showCancel: false });
              return;
            }
            if (res.mode === 'step') {
              xrayStepRunning = true;
              (function runStep() {
                if (!xrayStepRunning) return;
                postAuthedJson('xray.php?action=step&book=' + encodeURIComponent(currentBookId), token, { book: currentBookId })
                  .then(function (sr) {
                    if (!sr || !sr.ok) {
                      xrayStepRunning = false;
                      showAccessibleDialog({ title: t('xrayMenu'), message: (sr && sr.error) || 'Error', showCancel: false });
                      loadXrayAndRender();
                      return;
                    }
                    loadXrayAndRender();
                    if (sr.status === 'processing' && xrayStepRunning) setTimeout(runStep, 150);
                    else xrayStepRunning = false;
                  }).catch(function () { xrayStepRunning = false; loadXrayAndRender(); });
              })();
            } else {
              loadXrayAndRender();
              (function poll() {
                xrayPollTimer = setTimeout(function () {
                  fetch('xray.php?action=status&book=' + encodeURIComponent(currentBookId), { credentials: 'same-origin' })
                    .then(function (r) { return r.json(); })
                    .then(function (st) {
                      loadXrayAndRender();
                      if (st && st.status === 'processing') poll();
                    }).catch(function () {});
                }, 3000);
              })();
            }
          });
        });
      }

      function renderXrayPanel(data, chIdx) {
        xrayPanel.textContent = '';
        var hdr = document.createElement('div');
        hdr.className = 'bibi-xray-hdr';
        var hTitle = document.createElement('strong');
        hTitle.textContent = t('xrayMenu') + ' · ' + t('xrayChapter').replace('{n}', String(chIdx + 1));
        hdr.appendChild(hTitle);
        var hBtns = document.createElement('div');
        hBtns.className = 'bibi-xray-hdr-btns';
        var cfgBtn = document.createElement('button');
        cfgBtn.type = 'button';
        cfgBtn.className = 'bibi-xray-icon-btn';
        cfgBtn.textContent = '⚙';
        cfgBtn.setAttribute('aria-label', t('aiSettings'));
        cfgBtn.title = t('aiSettings');
        cfgBtn.addEventListener('click', function () { showAiSettingsDialog(loadXrayAndRender); });
        var clsBtn = document.createElement('button');
        clsBtn.type = 'button';
        clsBtn.className = 'bibi-xray-icon-btn';
        clsBtn.textContent = '✕';
        clsBtn.setAttribute('aria-label', t('close'));
        clsBtn.addEventListener('click', function () { closeXrayPanel(true); });
        hBtns.appendChild(cfgBtn);
        hBtns.appendChild(clsBtn);
        hdr.appendChild(hBtns);
        xrayPanel.appendChild(hdr);

        var st = (data && data.ok) ? data.status : 'none';
        var done = (data && data.processed_chapters) || 0;
        var total = (data && data.total_chapters) || 0;

        if (st === 'processing' || xrayStepRunning) {
          var progBox = document.createElement('div');
          progBox.className = 'bibi-xray-status';
          var pTxt = document.createElement('div');
          pTxt.textContent = t('xrayAnalyzing').replace('{done}', String(done)).replace('{total}', String(total || '?'));
          progBox.appendChild(pTxt);
          var bar = document.createElement('div');
          bar.className = 'bibi-xray-prog';
          var fill = document.createElement('div');
          fill.className = 'bibi-xray-prog-fill';
          fill.style.width = (total > 0 ? Math.round((done / total) * 100) : 5) + '%';
          bar.appendChild(fill);
          progBox.appendChild(bar);
          if (xrayStepRunning) {
            var stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'bibi-lib-btn';
            stopBtn.textContent = t('xrayStop');
            stopBtn.addEventListener('click', function () { stopXrayPolling(); loadXrayAndRender(); });
            progBox.appendChild(stopBtn);
          }
          xrayPanel.appendChild(progBox);
        }

        if (st === 'none' || st === 'error') {
          var emptyBox = document.createElement('div');
          emptyBox.className = 'bibi-xray-empty';
          var msg = document.createElement('p');
          msg.textContent = (st === 'error' && data.error) ? data.error : t('xrayEmpty');
          emptyBox.appendChild(msg);
          if (data && data.canGenerate) {
            var prevLbl = document.createElement('label');
            prevLbl.className = 'bibi-modal-label';
            prevLbl.textContent = t('xrayPrevBook');
            var prevSel = document.createElement('select');
            prevSel.className = 'bibi-modal-input';
            var noneOpt = document.createElement('option');
            noneOpt.value = '';
            noneOpt.textContent = t('xrayPrevNone');
            prevSel.appendChild(noneOpt);
            var populateBooks = function (list) {
              (list || []).forEach(function (b) {
                if (!b || !b.name || b.name === currentBookId || !/\.epub$/i.test(b.name)) return;
                var o = document.createElement('option');
                o.value = b.name;
                o.textContent = b.title || b.name;
                prevSel.appendChild(o);
              });
            };
            if (xrayBooksCache) populateBooks(xrayBooksCache);
            else fetch('bookshelf.php').then(function (r) { return r.json(); }).then(function (bs) {
              xrayBooksCache = (bs && bs.books) || [];
              populateBooks(xrayBooksCache);
            }).catch(function () {});
            emptyBox.appendChild(prevLbl);
            emptyBox.appendChild(prevSel);

            var goBtn = document.createElement('button');
            goBtn.type = 'button';
            goBtn.className = 'bibi-lib-btn bibi-modal-primary';
            goBtn.textContent = '✨ ' + t('xrayAnalyze');
            goBtn.addEventListener('click', function () { startXrayAnalysis(prevSel.value); });
            emptyBox.appendChild(goBtn);
          } else {
            var hint = document.createElement('p');
            hint.textContent = t('xrayNeedConfig');
            emptyBox.appendChild(hint);
            var openCfgBtn = document.createElement('button');
            openCfgBtn.type = 'button';
            openCfgBtn.className = 'bibi-lib-btn';
            openCfgBtn.textContent = '⚙ ' + t('aiSettings');
            openCfgBtn.addEventListener('click', function () { showAiSettingsDialog(loadXrayAndRender); });
            emptyBox.appendChild(openCfgBtn);
          }
          xrayPanel.appendChild(emptyBox);
          return;
        }

        var tabs = document.createElement('div');
        tabs.className = 'bibi-xray-tabs';
        tabs.setAttribute('role', 'tablist');
        [['recap', t('xrayTabRecap')], ['entities', t('xrayTabEntities')]].forEach(function (tb) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'bibi-xray-tab' + (xrayTab === tb[0] ? ' active' : '');
          b.setAttribute('role', 'tab');
          b.setAttribute('aria-selected', xrayTab === tb[0] ? 'true' : 'false');
          b.textContent = tb[1];
          b.addEventListener('click', function () { xrayTab = tb[0]; renderXrayPanel(data, chIdx); });
          tabs.appendChild(b);
        });
        xrayPanel.appendChild(tabs);

        var body = document.createElement('div');
        body.className = 'bibi-xray-body';

        if (xrayTab === 'recap') {
          var sums = (data && data.summaries) || [];
          if (data && data.fluid_recap) {
            var fBox = document.createElement('div');
            fBox.className = 'bibi-xray-fluid';
            fBox.textContent = data.fluid_recap;
            body.appendChild(fBox);
          } else if (data && data.canGenerate && sums.length > 0) {
            var fBtn = document.createElement('button');
            fBtn.type = 'button';
            fBtn.className = 'bibi-lib-btn bibi-xray-fluid-btn';
            fBtn.textContent = '✨ ' + t('xrayFluidRecap');
            fBtn.addEventListener('click', function () {
              fBtn.disabled = true;
              withSharedToken(function (token) {
                postAuthedJson('xray.php?action=recap&book=' + encodeURIComponent(currentBookId) + '&chapter=' + chIdx, token, {
                  book: currentBookId, chapter: chIdx
                }).then(function (r) {
                  if (r && r.ok) loadXrayAndRender();
                  else { fBtn.disabled = false; showAccessibleDialog({ title: t('xrayFluidRecap'), message: (r && r.error) || 'Error', showCancel: false }); }
                }).catch(function () { fBtn.disabled = false; });
              });
            });
            body.appendChild(fBtn);
          }
          if (!sums.length) {
            var np = document.createElement('p');
            np.className = 'bibi-xray-muted';
            np.textContent = t('xrayNoPrev');
            body.appendChild(np);
          } else {
            sums.forEach(function (s) {
              var card = document.createElement('div');
              card.className = 'bibi-xray-card';
              var ct = document.createElement('div');
              ct.className = 'bibi-xray-card-title';
              ct.textContent = s.title;
              var cp = document.createElement('div');
              cp.className = 'bibi-xray-card-text';
              cp.textContent = s.summary;
              card.appendChild(ct);
              card.appendChild(cp);
              body.appendChild(card);
            });
          }
        } else {
          var fRow = document.createElement('div');
          fRow.className = 'bibi-xray-filters';
          [
            ['all', t('xrayFilterAll')],
            ['character', t('xrayFilterChar')],
            ['place', t('xrayFilterPlace')],
            ['theme', t('xrayFilterTheme')]
          ].forEach(function (fl) {
            var fb = document.createElement('button');
            fb.type = 'button';
            fb.className = 'bibi-xray-pill' + (xrayEntityFilter === fl[0] ? ' active' : '');
            fb.setAttribute('aria-pressed', xrayEntityFilter === fl[0] ? 'true' : 'false');
            fb.textContent = fl[1];
            fb.addEventListener('click', function () { xrayEntityFilter = fl[0]; renderXrayPanel(data, chIdx); });
            fRow.appendChild(fb);
          });
          body.appendChild(fRow);

          var qInp = document.createElement('input');
          qInp.type = 'search';
          qInp.className = 'bibi-modal-input bibi-xray-search';
          qInp.placeholder = t('xraySearchPh');
          qInp.value = xraySearchQuery;
          qInp.addEventListener('input', function () { xraySearchQuery = qInp.value; renderXrayEntitiesList(listEl, data); });
          body.appendChild(qInp);

          var listEl = document.createElement('div');
          renderXrayEntitiesList(listEl, data);
          body.appendChild(listEl);
        }
        xrayPanel.appendChild(body);
      }

      function renderXrayEntitiesList(container, data) {
        container.textContent = '';
        var q = (xraySearchQuery || '').trim().toLowerCase();
        var list = ((data && data.entities) || []).filter(function (e) {
          if (xrayEntityFilter !== 'all' && e.type !== xrayEntityFilter) return false;
          if (q && (e.name || '').toLowerCase().indexOf(q) === -1) return false;
          return true;
        });
        if (!list.length) {
          var ne = document.createElement('p');
          ne.className = 'bibi-xray-muted';
          ne.textContent = t('xrayNoEntities');
          container.appendChild(ne);
          return;
        }
        list.forEach(function (e) {
          var card = document.createElement('div');
          card.className = 'bibi-xray-card';
          var head = document.createElement('div');
          head.className = 'bibi-xray-card-title';
          head.textContent = e.name;
          var badge = document.createElement('span');
          badge.className = 'bibi-xray-type';
          badge.textContent = e.type === 'character' ? t('xrayFilterChar') : (e.type === 'place' ? t('xrayFilterPlace') : t('xrayFilterTheme'));
          head.appendChild(badge);
          card.appendChild(head);
          (e.notes || []).forEach(function (n) {
            var row = document.createElement('div');
            row.className = 'bibi-xray-note';
            var chLbl = document.createElement('span');
            chLbl.className = 'bibi-xray-note-ch';
            chLbl.textContent = (n.chapter_title || '') + ' : ';
            row.appendChild(chLbl);
            row.appendChild(document.createTextNode(n.note || ''));
            card.appendChild(row);
          });
          container.appendChild(card);
        });
      }

      xrayFab.addEventListener('click', function () {
        closeMoreMenu(false);
        var open = !xrayPanel.classList.contains('open');
        if (open) {
          closeNotesPanel(false);
          if (typeof closeSearchPanel === 'function') closeSearchPanel(false);
          xrayPanel.classList.add('open');
          xrayFab.setAttribute('aria-expanded', 'true');
          loadXrayAndRender();
        } else {
          closeXrayPanel(false);
        }
      });
    }

    function exportHighlights(format) {
      var list = loadHighlights();
      if (!list.length) return;
      var bookId = __BIBI_STATIC__ ? Static.bookKey() : getBookId();
      var title = (document.title || bookId || 'bibi-notes').trim();
      var slug = bookId.replace(/\.epub$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-|-$/g, '') || 'bibi-notes';
      var colors = t('colorNames') || {};
      var now = new Date();
      var content, mime, ext;
      if (format === 'json') {
        var payload = {
          book: title,
          bookId: bookId,
          exportedAt: now.toISOString(),
          highlights: list.map(function (item) {
            var ts = /^hl-(\d+)/.exec(item.id || '');
            return {
              id: item.id,
              chapter: item.chapter || null,
              color: item.color || '#fef08a',
              colorName: colors[item.color] || item.color || '#fef08a',
              text: item.text || '',
              note: item.note || '',
              createdAt: ts ? new Date(Number(ts[1])).toISOString() : null
            };
          })
        };
        content = JSON.stringify(payload, null, 2);
        mime = 'application/json;charset=utf-8';
        ext = 'json';
      } else {
        var lines = [
          '# ' + t('notes') + ' — ' + title,
          '_' + t('exportedOn') + ' ' + now.toLocaleString() + '_',
          ''
        ];
        list.forEach(function (item, idx) {
          var cname = colors[item.color] || item.color || '';
          var header = '## ' + (idx + 1) + (cname ? ' [' + cname + ']' : '');
          lines.push(header);
          lines.push('> ' + String(item.text || '').replace(/\r?\n+/g, '\n> '));
          if (item.note) {
            lines.push('');
            lines.push('**' + t('noteLabel') + '** ' + item.note);
          }
          lines.push('');
          lines.push('---');
          lines.push('');
        });
        content = lines.join('\n');
        mime = 'text/markdown;charset=utf-8';
        ext = 'md';
      }
      var blob = new Blob([content], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = slug + '-notes.' + ext;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    function renderNotes() {
      var list = loadHighlights();
      notesPanel.textContent = '';

      var header = document.createElement('div');
      header.className = 'bibi-notes-header';
      var countEl = document.createElement('span');
      countEl.textContent = t('notes') + ' (' + list.length + ')';
      var btns = document.createElement('div');
      btns.className = 'bibi-notes-export-btns';
      if (list.length) {
        var btnMd = document.createElement('button');
        btnMd.type = 'button';
        btnMd.className = 'bibi-hl-btn';
        btnMd.textContent = t('exportMd');
        btnMd.addEventListener('click', function () { exportHighlights('md'); });
        var btnJson = document.createElement('button');
        btnJson.type = 'button';
        btnJson.className = 'bibi-hl-btn';
        btnJson.textContent = t('exportJson');
        btnJson.addEventListener('click', function () { exportHighlights('json'); });
        btns.appendChild(btnMd);
        btns.appendChild(btnJson);
      }
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'bibi-hl-btn';
      closeBtn.setAttribute('aria-label', t('close'));
      closeBtn.title = t('close');
      closeBtn.textContent = '✕';
      closeBtn.addEventListener('click', function () { closeNotesPanel(true); });
      btns.appendChild(closeBtn);
      header.appendChild(countEl);
      header.appendChild(btns);
      notesPanel.appendChild(header);

      if (!list.length) {
        var emptyEl = document.createElement('p');
        emptyEl.className = 'bibi-notes-empty';
        emptyEl.textContent = t('noNotes');
        notesPanel.appendChild(emptyEl);
        return;
      }

      list.forEach(function (item) {
        var row = document.createElement('div');
        row.className = 'bibi-note-item';
        row.style.borderLeftColor = item.color || '#fef08a';

        var quoteBtn = document.createElement('button');
        quoteBtn.type = 'button';
        quoteBtn.className = 'bibi-note-quote';
        quoteBtn.textContent = '« ' + item.text.slice(0, 120) + ' »';
        quoteBtn.addEventListener('click', function () {
          var iframes = document.querySelectorAll('iframe');
          for (var i = 0; i < iframes.length; i++) {
            try {
              var el = iframes[i].contentDocument.querySelector('[data-bibi-hl-id="' + item.id + '"]');
              if (el) { revealElementInReader(iframes[i], el); break; }
            } catch (e) {}
          }
        });
        row.appendChild(quoteBtn);

        if (item.note) {
          var noteText = document.createElement('div');
          noteText.className = 'bibi-note-text';
          noteText.textContent = item.note;
          row.appendChild(noteText);
        }

        var actions = document.createElement('div');
        actions.className = 'bibi-note-actions';
        actions.appendChild(document.createElement('span'));
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'bibi-hl-btn';
        delBtn.textContent = t('del');
        delBtn.setAttribute('aria-label', t('delHighlight') + ' : ' + item.text.slice(0, 40));
        delBtn.addEventListener('click', function () {
          var updated = loadHighlights().filter(function (x) { return x.id !== item.id; });
          saveHighlights(updated);
          var iframes = document.querySelectorAll('iframe');
          for (var i = 0; i < iframes.length; i++) {
            try {
              var d = iframes[i].contentDocument;
              var ms = d.querySelectorAll('[data-bibi-hl-id="' + item.id + '"]');
              for (var j = 0; j < ms.length; j++) {
                ms[j].parentNode.replaceChild(d.createTextNode(ms[j].textContent), ms[j]);
              }
            } catch (err) {}
          }
          renderNotes();
        });
        actions.appendChild(delBtn);
        row.appendChild(actions);
        notesPanel.appendChild(row);
      });
    }

    var searchController = initBookSearch(searchFab, function () {
      closeMoreMenu(false);
      closeNotesPanel(false);
      closeTypoPanel(false);
    });
    activeSearchController = searchController;

    function toggleNotesPanel() {
      var willOpen = !notesPanel.classList.contains('open');
      if (willOpen) {
        closeMoreMenu(false);
        if (searchController) searchController.close(false);
        closeTypoPanel(false);
      }
      notesPanel.classList.toggle('open', willOpen);
      notesFab.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) renderNotes();
    }

    moreFab.addEventListener('click', function () {
      var willOpen = !moreMenu.classList.contains('open');
      if (willOpen) {
        if (searchController) searchController.close(false);
        closeTypoPanel(false);
        closeNotesPanel(false);
        updateNotesMenuItem();
      }
      moreMenu.classList.toggle('open', willOpen);
      moreFab.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    typoFab.addEventListener('click', function () {
      var willOpen = !typoPanel.classList.contains('open');
      if (willOpen) {
        closeMoreMenu(false);
        if (searchController) searchController.close(false);
        closeNotesPanel(false);
        renderTypoPanel();
      }
      typoPanel.classList.toggle('open', willOpen);
      typoFab.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    notesFab.addEventListener('click', toggleNotesPanel);

    // Center-tap / C shortcut toggles all reader chrome (Bibi top/bottom bars + 4-icon dock + reading time)
    function setCalmMode(on, save) {
      var isCalm = !!on;
      document.documentElement.classList.toggle('bibi-calm', isCalm);
      tools.inert = isCalm;
      if (isCalm) {
        closeMoreMenu(false);
        closeTypoPanel(false);
        closeNotesPanel(false);
        if (searchController) searchController.close(false);
      }
      if (save) setPref(CALM_KEY, 'bibi_calm', isCalm ? '1' : '0');
      setTimeout(reserveToolbarSpace, 50);
    }
    function toggleCalmMode() {
      if (window.I && I.Utilities && typeof I.Utilities.toggleGracefuly === 'function') {
        var wasActive = I.Utilities.UIState === 'active';
        I.Utilities.toggleGracefuly();
        setCalmMode(wasActive, true);
      } else {
        setCalmMode(!document.documentElement.classList.contains('bibi-calm'), true);
      }
    }
    document.addEventListener('bibi:tapped-center', function () {
      setTimeout(function () {
        if (document.documentElement.classList.contains('bibi-lib-open')) return;
        var utilOpen = !!(window.I && I.Utilities && I.Utilities.UIState === 'active');
        setCalmMode(!utilOpen, true);
      }, 0);
    });
    document.addEventListener('bibi:opened-menu', function () {
      if (document.documentElement.classList.contains('bibi-calm')) setCalmMode(false, false);
    });

    function commitHighlight(selSnapshot, color, note) {
      var id = 'hl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      var list = loadHighlights();
      list.push({
        id: id,
        chapter: selSnapshot.chapter || '',
        text: selSnapshot.text.slice(0, 300),
        color: color,
        note: note || ''
      });
      saveHighlights(list);
      wrapRangeTextNodes(selSnapshot.doc, selSnapshot.range, id, color);
      try { selSnapshot.sel.removeAllRanges(); } catch (err) {}
      pop.classList.remove('open');
      if (notesPanel.classList.contains('open')) renderNotes();
    }

    pop.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); });
    pop.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
    pop.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn || !activeSel) return;
      var snap = activeSel;
      if (btn.getAttribute('data-copy')) {
        var bTitle = (window.B && B.Title) ? String(B.Title).trim() : (document.title || '').replace(/\s*\|\s*houss\.in\s*$/i, '').trim();
        var bAuthor = (window.B && B.Creator) ? String(B.Creator).trim() : '';
        var citation = '« ' + snap.text + ' »' + (bTitle ? ' — ' + bTitle + (bAuthor ? ', ' + bAuthor : '') : '');
        copyTextToClipboard(citation).then(function () {
          btn.textContent = '✓ ' + t('copiedQuote');
          setTimeout(function () {
            btn.textContent = t('copyQuote');
            pop.classList.remove('open');
            try { snap.sel.removeAllRanges(); } catch (err) {}
            activeSel = null;
          }, 900);
        }).catch(function () {});
        return;
      }
      var color = btn.getAttribute('data-color') || '#fef08a';
      if (btn.getAttribute('data-note')) {
        pop.classList.remove('open');
        showAccessibleDialog({
          title: t('addNote'),
          message: t('notePrompt'),
          input: true,
          multiline: true,
          onClose: function (val) {
            if (val !== null) commitHighlight(snap, color, val.trim());
          }
        });
      } else {
        commitHighlight(snap, color, '');
      }
    });

    // ---- Feature 2: Fullscreen illustration / SVG lightbox (reflowable books) ---------------
    var lbEl = null;
    var lbOpener = null;
    var lbRevokeUrl = '';
    var lbScale = 1;
    var lbBaseW = 0;

    function closeImageLightbox() {
      if (!lbEl) return;
      document.removeEventListener('keydown', onLightboxKey, true);
      if (lbEl.parentNode) lbEl.parentNode.removeChild(lbEl);
      lbEl = null;
      if (lbRevokeUrl) {
        try { URL.revokeObjectURL(lbRevokeUrl); } catch (e) {}
        lbRevokeUrl = '';
      }
      if (lbOpener && typeof lbOpener.focus === 'function') {
        try { lbOpener.focus(); } catch (e) {}
      }
      lbOpener = null;
    }
    function setLightboxZoom(nextScale) {
      if (!lbEl) return;
      lbScale = Math.max(1, Math.min(4, Math.round(nextScale * 4) / 4));
      var img = lbEl.querySelector('.bibi-lb-img');
      var resetBtn = lbEl.querySelector('.bibi-lb-reset');
      var outBtn = lbEl.querySelector('.bibi-lb-out');
      var inBtn = lbEl.querySelector('.bibi-lb-in');
      if (resetBtn) resetBtn.textContent = Math.round(lbScale * 100) + '%';
      if (outBtn) outBtn.disabled = lbScale <= 1;
      if (inBtn) inBtn.disabled = lbScale >= 4;
      if (!img) return;
      if (lbScale === 1) {
        img.style.width = '';
        img.style.maxWidth = '100%';
        img.style.maxHeight = '100%';
        img.classList.remove('zoomed');
      } else {
        var base = lbBaseW || img.getBoundingClientRect().width || Math.min(window.innerWidth * 0.85, img.naturalWidth || 600);
        lbBaseW = base;
        img.style.maxWidth = 'none';
        img.style.maxHeight = 'none';
        img.style.width = Math.round(base * lbScale) + 'px';
        img.classList.add('zoomed');
      }
    }
    function onLightboxKey(e) {
      if (!lbEl) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeImageLightbox(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setLightboxZoom(lbScale + 0.5); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setLightboxZoom(lbScale - 0.5); }
      else if (e.key === '0') { e.preventDefault(); setLightboxZoom(1); }
      else if (e.key === 'Tab') {
        var focusables = lbEl.querySelectorAll('button:not([disabled])');
        if (focusables.length) {
          var first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
    }
    function openImageLightbox(src, caption, revokeAfter) {
      closeImageLightbox();
      lbOpener = document.activeElement;
      lbRevokeUrl = revokeAfter ? src : '';
      lbScale = 1;
      lbBaseW = 0;

      var lb = document.createElement('div');
      lb.id = 'bibi-img-lightbox';
      lb.className = 'open';
      lb.dir = getLangMeta().dir;
      lb.setAttribute('role', 'dialog');
      lb.setAttribute('aria-modal', 'true');
      lb.setAttribute('aria-label', t('imgLightbox'));
      stopAllBubbling(lb);

      var bar = document.createElement('div');
      bar.className = 'bibi-lb-bar';
      var outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'bibi-lb-btn bibi-lb-out';
      outBtn.textContent = '−';
      outBtn.disabled = true;
      outBtn.setAttribute('aria-label', t('imgZoomOut'));
      outBtn.title = t('imgZoomOut');
      outBtn.addEventListener('click', function () { setLightboxZoom(lbScale - 0.5); });

      var resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'bibi-lb-btn bibi-lb-reset';
      resetBtn.textContent = '100%';
      resetBtn.setAttribute('aria-label', t('imgZoomReset'));
      resetBtn.title = t('imgZoomReset');
      resetBtn.addEventListener('click', function () { setLightboxZoom(1); });

      var inBtn = document.createElement('button');
      inBtn.type = 'button';
      inBtn.className = 'bibi-lb-btn bibi-lb-in';
      inBtn.textContent = '+';
      inBtn.setAttribute('aria-label', t('imgZoomIn'));
      inBtn.title = t('imgZoomIn');
      inBtn.addEventListener('click', function () { setLightboxZoom(lbScale + 0.5); });

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'bibi-lb-btn bibi-lb-close';
      closeBtn.textContent = '✕';
      closeBtn.setAttribute('aria-label', t('close'));
      closeBtn.title = t('close');
      closeBtn.addEventListener('click', closeImageLightbox);

      bar.appendChild(outBtn);
      bar.appendChild(resetBtn);
      bar.appendChild(inBtn);
      bar.appendChild(closeBtn);
      lb.appendChild(bar);

      var stage = document.createElement('div');
      stage.className = 'bibi-lb-stage';
      var img = document.createElement('img');
      img.className = 'bibi-lb-img';
      img.src = src;
      img.alt = caption || t('imgLightbox');
      img.addEventListener('load', function () {
        if (lbScale === 1) lbBaseW = img.getBoundingClientRect().width || img.naturalWidth || 0;
      });
      img.addEventListener('click', function (e) {
        e.stopPropagation();
        setLightboxZoom(lbScale === 1 ? 2 : 1);
      });
      stage.appendChild(img);
      stage.addEventListener('click', function (e) {
        if (e.target === stage) closeImageLightbox();
      });
      stage.addEventListener('wheel', function (e) {
        e.preventDefault();
        setLightboxZoom(lbScale + (e.deltaY < 0 ? 0.25 : -0.25));
      }, { passive: false });
      lb.appendChild(stage);

      if (caption) {
        var capEl = document.createElement('div');
        capEl.className = 'bibi-lb-caption';
        capEl.textContent = caption;
        lb.appendChild(capEl);
      }

      document.body.appendChild(lb);
      lbEl = lb;
      document.addEventListener('keydown', onLightboxKey, true);
      closeBtn.focus();
    }
    activeLightboxOpener = openImageLightbox;

    // ---- Feature 3: Remaining reading time indicator (chapter & book, reflowable) -----------
    var readTimeEl = document.createElement('div');
    readTimeEl.id = 'bibi-read-time';
    readTimeEl.className = 'hidden';
    readTimeEl.dir = getLangMeta().dir;
    readTimeEl.setAttribute('role', 'status');
    readTimeEl.setAttribute('aria-live', 'off');
    stopAllBubbling(readTimeEl);
    document.body.appendChild(readTimeEl);

    var WORDS_PER_MIN = 220;
    var itemWordCounts = [];
    var totalBookWords = 0;
    var rtUpdateTimer = null;

    function countWords(text) {
      if (!text) return 0;
      var cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
      var stripped = text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').trim();
      var words = stripped ? stripped.split(/\s+/).length : 0;
      return words + Math.round(cjk / 2);
    }
    function formatReadMins(mins) {
      var m = Math.max(1, Math.round(mins));
      if (m < 60) return t('readTimeMin').replace('{m}', String(m));
      var h = Math.floor(m / 60);
      var rem = m % 60;
      return t('readTimeHourMin').replace('{h}', String(h)).replace('{m}', String(rem));
    }
    function updateReadTimeDisplay() {
      if (document.documentElement.classList.contains('book-pre-paginated') || document.documentElement.classList.contains('bibi-lib-open')) {
        readTimeEl.classList.add('hidden');
        return;
      }
      if (!window.R || !R.Items || !R.Items.length || totalBookWords < 40) {
        readTimeEl.classList.add('hidden');
        return;
      }
      var curPage = window.I && I.PageObserver && I.PageObserver.Current && I.PageObserver.Current.Pages && I.PageObserver.Current.Pages[0];
      if (!curPage && window.I && I.PageObserver && I.PageObserver.IntersectingPages) curPage = I.PageObserver.IntersectingPages[0];
      var curIdx = (curPage && curPage.Item && typeof curPage.Item.Index === 'number') ? curPage.Item.Index : 0;
      var curItem = R.Items[curIdx];
      if (itemWordCounts[curIdx] === undefined && curItem && curItem.contentDocument && curItem.contentDocument.body) {
        var cw = countWords(curItem.contentDocument.body.textContent || '');
        itemWordCounts[curIdx] = cw;
        totalBookWords += cw;
      }
      var pagesInItem = Math.max(1, (curItem && curItem.Pages && curItem.Pages.length) ? curItem.Pages.length : 1);
      var pageIdx = (curPage && typeof curPage.IndexInItem === 'number') ? curPage.IndexInItem : 0;
      var fracLeft = Math.max(0.05, 1 - pageIdx / pagesInItem);
      var remChapWords = Math.round((itemWordCounts[curIdx] || 0) * fracLeft);
      var remBookWords = remChapWords;
      for (var k = curIdx + 1; k < R.Items.length; k++) remBookWords += (itemWordCounts[k] || 0);
      var chapStr = formatReadMins(remChapWords / WORDS_PER_MIN);
      var bookStr = formatReadMins(remBookWords / WORDS_PER_MIN);
      if (R.Items.length <= 1 || remBookWords <= remChapWords) {
        readTimeEl.textContent = bookStr;
        readTimeEl.title = t('readTimeBook') + ' : ' + bookStr;
      } else {
        readTimeEl.textContent = chapStr + ' · ' + t('readTimeBook') + ' ' + bookStr;
        readTimeEl.title = t('readTimeChapter') + ' : ' + chapStr + ' · ' + t('readTimeBook') + ' : ' + bookStr;
      }
      readTimeEl.classList.remove('hidden');
    }
    function scheduleReadTimeUpdate() {
      clearTimeout(rtUpdateTimer);
      rtUpdateTimer = setTimeout(updateReadTimeDisplay, 180);
    }
    function indexBookWordCounts() {
      if (document.documentElement.classList.contains('book-pre-paginated')) {
        readTimeEl.classList.add('hidden');
        return;
      }
      if (!window.R || !R.Items || !R.Items.length) return;
      itemWordCounts = [];
      totalBookWords = 0;
      var idx = 0;
      var total = R.Items.length;
      (function scanBatch() {
        var end = Math.min(total, idx + 12);
        for (; idx < end; idx++) {
          try {
            var doc = R.Items[idx] && R.Items[idx].contentDocument;
            if (doc && doc.body) {
              var w = countWords(doc.body.textContent || '');
              itemWordCounts[idx] = w;
              totalBookWords += w;
            }
          } catch (e) {}
        }
        if (idx < total) setTimeout(scanBatch, 25);
        else updateReadTimeDisplay();
      })();
    }

    // ---- Feature 10: Keyboard shortcuts + unassigned key toggles shortcuts help -------------
    var shortcutsEl = document.createElement('div');
    shortcutsEl.id = 'bibi-shortcuts-help';
    shortcutsEl.dir = getLangMeta().dir;
    shortcutsEl.setAttribute('role', 'dialog');
    shortcutsEl.setAttribute('aria-label', t('shortcutsTitle'));
    stopAllBubbling(shortcutsEl);

    var scHead = document.createElement('div');
    scHead.className = 'bibi-notes-header';
    var scTitle = document.createElement('span');
    scTitle.textContent = t('shortcutsTitle');
    var scClose = document.createElement('button');
    scClose.type = 'button';
    scClose.className = 'bibi-hl-btn';
    scClose.setAttribute('aria-label', t('close'));
    scClose.title = t('close');
    scClose.textContent = '✕';
    scClose.addEventListener('click', function () { shortcutsEl.classList.remove('open'); });
    scHead.appendChild(scTitle);
    scHead.appendChild(scClose);
    shortcutsEl.appendChild(scHead);

    var scList = document.createElement('div');
    scList.className = 'bibi-sc-list';
    var scRows = [
      { key: 'T', label: t('scToc') },
      { key: 'N', label: t('scNotes') },
      { key: 'A', label: t('scTypo') },
      { key: 'C', label: t('scCalm') },
      { key: 'D', label: t('scTheme') },
      { key: 'F', label: t('scSearch') }
    ];
    if (ttsFab) scRows.push({ key: 'V', label: t('scTts') });
    scRows.push({ key: '?', label: t('scHelp') });
    scRows.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'bibi-sc-row';
      var kbd = document.createElement('kbd');
      kbd.textContent = r.key;
      var desc = document.createElement('span');
      desc.textContent = r.label;
      row.appendChild(kbd);
      row.appendChild(desc);
      scList.appendChild(row);
    });
    shortcutsEl.appendChild(scList);

    var scHint = document.createElement('div');
    scHint.className = 'bibi-sc-hint';
    scHint.textContent = t('shortcutsHint');
    shortcutsEl.appendChild(scHint);
    document.body.appendChild(shortcutsEl);

    function closeShortcutsHelp() {
      shortcutsEl.classList.remove('open');
    }
    function toggleShortcutsHelp() {
      shortcutsEl.classList.toggle('open');
    }
    activeShortcutDismiss = closeShortcutsHelp;

    function isEditableEl(el) {
      if (!el || el.nodeType !== 1) return false;
      if (/^(INPUT|TEXTAREA|SELECT|OPTION)$/.test(el.tagName)) return true;
      if (el.isContentEditable) return true;
      if (el.closest && el.closest('[contenteditable="true"], .bibi-modal-backdrop, #bibi-search-bar')) return true;
      return false;
    }
    function handleReaderShortcut(e) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.documentElement.classList.contains('bibi-lib-open')) return;
      if (lbEl || document.querySelector('.bibi-modal-backdrop, .bibi-sheet-backdrop, #bibi-tts-panel.tts-mode-full:not([hidden])')) return;
      if (isEditableEl(e.target) || isEditableEl(document.activeElement)) return;
      if (searchController && searchController.isOpen()) return;
      var k = e.key || '';
      if (k === 'Escape') {
        if (shortcutsEl.classList.contains('open')) {
          e.preventDefault();
          closeShortcutsHelp();
        }
        return;
      }
      // Only handle single printable characters (ignores arrows, Space, PageUp/Down, Home/End, Tab, Enter, F-keys, modifiers)
      if (k.length !== 1 || k === ' ') return;
      var lower = k.toLowerCase();
      if (lower === '?') {
        e.preventDefault();
        toggleShortcutsHelp();
        return;
      }
      var handled = true;
      if (lower === 'f') {
        e.preventDefault();
        e.stopPropagation();
        closeShortcutsHelp();
        setCalmMode(false, false);
        if (searchController) searchController.open('f');
        return;
      } else if (lower === 't') {
        closeShortcutsHelp();
        if (window.I && I.Panel && typeof I.Panel.toggle === 'function') I.Panel.toggle();
      } else if (lower === 'n') {
        closeShortcutsHelp();
        setCalmMode(false, false);
        toggleNotesPanel();
      } else if (lower === 'a') {
        closeShortcutsHelp();
        setCalmMode(false, false);
        typoFab.click();
      } else if (lower === 'c') {
        closeShortcutsHelp();
        toggleCalmMode();
      } else if (lower === 'd') {
        closeShortcutsHelp();
        cycleTheme();
      } else if (lower === 'v' && ttsFab) {
        closeShortcutsHelp();
        setCalmMode(false, false);
        ttsFab.click();
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        // Any unassigned printable key shows the shortcut sheet, and a second one hides it.
        e.preventDefault();
        toggleShortcutsHelp();
      }
    }
    activeShortcutHandler = handleReaderShortcut;
    activeShortcutDismiss = function () {
      closeShortcutsHelp();
      closeMoreMenu(false);
    };
    document.addEventListener('keydown', handleReaderShortcut);
    document.addEventListener('click', function (e) {
      if (shortcutsEl.classList.contains('open') && !shortcutsEl.contains(e.target)) {
        closeShortcutsHelp();
      }
      if (moreMenu.classList.contains('open') && !moreMenu.contains(e.target) && !moreFab.contains(e.target)) {
        closeMoreMenu(false);
      }
    });

    document.addEventListener('keydown', handleFindShortcut, true);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (shortcutsEl.classList.contains('open')) {
        closeShortcutsHelp();
      } else if (moreMenu.classList.contains('open')) {
        closeMoreMenu(true);
      } else if (pop.classList.contains('open')) {
        pop.classList.remove('open');
        activeSel = null;
      } else if (typoPanel.classList.contains('open')) {
        closeTypoPanel(true);
      } else if (notesPanel.classList.contains('open')) {
        closeNotesPanel(true);
      } else if (searchController && searchController.isOpen()) {
        searchController.close(true);
      }
    });

    // Re-apply iframe styles once Bibi finishes classifying the book (reflowable vs pre-paginated)
    var ttsUrlMode = new URLSearchParams(window.location.search).get('tts') || '';
    var autoOpenTts = ttsUrlMode === '1' || ttsUrlMode === 'full';
    document.addEventListener('bibi:opened', function () {
      applyTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
      setTimeout(indexBookWordCounts, 350);
      if (autoOpenTts && typeof openTtsPlayer === 'function') {
        autoOpenTts = false;
        var launchMode = ttsUrlMode === 'full' ? 'full' : '';
        try {
          var cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('tts');
          window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } catch (e) {}
        setTimeout(function () { openTtsPlayer(true, launchMode); }, 300);
      }
    });
    document.addEventListener('bibi:all-items-loaded', function () {
      setTimeout(indexBookWordCounts, 120);
    });
    document.addEventListener('bibi:scrolled', scheduleReadTimeUpdate);
    document.addEventListener('bibi:flipped', scheduleReadTimeUpdate);
    document.addEventListener('bibi:changed-intersection', scheduleReadTimeUpdate);

    var initialFrames = document.querySelectorAll('iframe');
    for (var f = 0; f < initialFrames.length; f++) hookIframe(initialFrames[f]);

    // Single lightweight MutationObserver (replaces two separate body-wide observers)
    var framesTimer = null;
    var obs = new MutationObserver(function (mutations) {
      var sawIframe = false;
      for (var m = 0; m < mutations.length; m++) {
        var added = mutations[m].addedNodes;
        for (var a = 0; a < added.length; a++) {
          var node = added[a];
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'IFRAME') {
            hookIframe(node);
            sawIframe = true;
          } else if (node.querySelectorAll && node.childElementCount) {
            var nested = node.querySelectorAll('iframe');
            for (var n = 0; n < nested.length; n++) { hookIframe(nested[n]); sawIframe = true; }
          }
        }
      }
      if (sawIframe || !document.getElementById('bibi-catcher')) {
        clearTimeout(framesTimer);
        framesTimer = setTimeout(function () {
          titleBookFrames();
          var skip = document.getElementById('bibi-skip-link');
          if (skip && document.body.firstElementChild !== skip) document.body.insertBefore(skip, document.body.firstChild);
        }, 120);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });

    // Public JS API
    window.BibiPlus = {
      nextPage: function () {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      },
      prevPage: function () {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      },
      setTheme: function (m) {
        setPref(THEME_KEY, 'bibi_theme', m);
        applyTheme(m);
      },
      addButton: function (label, onClick) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'bibi-search-btn';
        b.textContent = label;
        b.addEventListener('click', onClick);
        tools.insertBefore(b, tools.firstChild);
        return b;
      }
    };
  }

  function initBookSearch(searchFab, onBeforeOpen) {
    var bar = document.createElement('div');
    bar.id = 'bibi-search-bar';
    bar.dir = getLangMeta().dir;
    bar.setAttribute('role', 'search');
    bar.setAttribute('aria-label', t('search'));

    var input = document.createElement('input');
    input.id = 'bibi-search-input';
    input.type = 'search';
    input.setAttribute('aria-label', t('searchInBook'));
    input.placeholder = t('searchInBook');

    var countEl = document.createElement('span');
    countEl.id = 'bibi-search-count';
    countEl.setAttribute('aria-live', 'polite');
    countEl.textContent = '0/0';

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'bibi-search-btn';
    prevBtn.id = 'bibi-search-prev';
    prevBtn.setAttribute('aria-label', t('searchPrev'));
    prevBtn.title = t('searchPrev');
    prevBtn.textContent = '↑';

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'bibi-search-btn';
    nextBtn.id = 'bibi-search-next';
    nextBtn.setAttribute('aria-label', t('searchNext'));
    nextBtn.title = t('searchNext');
    nextBtn.textContent = '↓';

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bibi-search-btn';
    closeBtn.id = 'bibi-search-close';
    closeBtn.setAttribute('aria-label', t('close'));
    closeBtn.title = t('close');
    closeBtn.textContent = '✕';

    bar.appendChild(input);
    bar.appendChild(countEl);
    bar.appendChild(prevBtn);
    bar.appendChild(nextBtn);
    bar.appendChild(closeBtn);
    stopAllBubbling(bar);
    document.body.appendChild(bar);

    var hits = [];
    var idx = -1;

    function clearHits() {
      var iframes = document.querySelectorAll('iframe');
      for (var i = 0; i < iframes.length; i++) {
        try {
          var doc = iframes[i].contentDocument;
          if (!doc) continue;
          var marks = doc.querySelectorAll('mark.bibi-search-hit');
          for (var j = 0; j < marks.length; j++) {
            var m = marks[j];
            m.parentNode.replaceChild(doc.createTextNode(m.textContent), m);
          }
          if (doc.body) doc.body.normalize();
        } catch (e) {}
      }
      hits = [];
      idx = -1;
      countEl.textContent = '0/0';
    }

    var searchRunSeq = 0;
    function runSearch() {
      var seq = ++searchRunSeq;
      clearHits();
      var q = (input.value || '').trim().toLowerCase();
      if (!q) return;
      if (window.L && typeof L.hasDeferredItems === 'function' && L.hasDeferredItems() && typeof L.hydrateAllNow === 'function') {
        countEl.textContent = '…';
        L.hydrateAllNow().then(function () {
          if (seq === searchRunSeq) runSearchScan(q);
        }).catch(function () {
          if (seq === searchRunSeq) runSearchScan(q);
        });
        return;
      }
      runSearchScan(q);
    }

    function runSearchScan(q) {
      var iframes = document.querySelectorAll('iframe');
      for (var i = 0; i < iframes.length; i++) {
        try {
          var doc = iframes[i].contentDocument;
          if (!doc || !doc.body) continue;
          var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null, false);
          var nodes = [];
          var n;
          while ((n = walker.nextNode())) {
            if (n.nodeValue && n.nodeValue.toLowerCase().indexOf(q) !== -1) nodes.push(n);
          }
          for (var k = 0; k < nodes.length; k++) {
            var tn = nodes[k];
            var val = tn.nodeValue;
            var pos = val.toLowerCase().indexOf(q);
            if (pos === -1) continue;
            var frag = doc.createDocumentFragment();
            var cur = 0;
            while (pos !== -1) {
              if (pos > cur) frag.appendChild(doc.createTextNode(val.slice(cur, pos)));
              var mark = doc.createElement('mark');
              mark.className = 'bibi-search-hit';
              mark.style.cssText = 'background:#fde047;color:#111;padding:0 2px;border-radius:2px;';
              mark.textContent = val.slice(pos, pos + q.length);
              frag.appendChild(mark);
              hits.push({ el: mark, iframe: iframes[i] });
              cur = pos + q.length;
              pos = val.toLowerCase().indexOf(q, cur);
            }
            if (cur < val.length) frag.appendChild(doc.createTextNode(val.slice(cur)));
            tn.parentNode.replaceChild(frag, tn);
          }
        } catch (e) {}
      }
      if (hits.length) jump(0);
      else countEl.textContent = '0/0';
    }

    function jump(newIdx) {
      if (!hits.length) return;
      if (idx >= 0 && hits[idx]) hits[idx].el.style.outline = '';
      idx = (newIdx + hits.length) % hits.length;
      var hit = hits[idx];
      hit.el.style.outline = '2px solid #8b3a2b';
      revealElementInReader(hit.iframe, hit.el);
      countEl.textContent = (idx + 1) + '/' + hits.length;
    }

    function closeSearch(restoreFocus) {
      if (!bar.classList.contains('open')) return;
      bar.classList.remove('open');
      searchFab.setAttribute('aria-expanded', 'false');
      clearHits();
      if (restoreFocus) searchFab.focus();
    }

    var ignoreNextChar = '';
    var ignoreNextUntil = 0;
    function openSearch(fromKey) {
      if (typeof onBeforeOpen === 'function') onBeforeOpen();
      bar.classList.add('open');
      searchFab.setAttribute('aria-expanded', 'true');
      if (typeof fromKey === 'string' && fromKey.length === 1) {
        ignoreNextChar = fromKey.toLowerCase();
        ignoreNextUntil = Date.now() + 150;
      } else {
        ignoreNextChar = '';
      }
      input.focus();
      input.select();
    }

    input.addEventListener('beforeinput', function (e) {
      if (ignoreNextChar && Date.now() < ignoreNextUntil && String(e.data || '').toLowerCase() === ignoreNextChar) {
        e.preventDefault();
        ignoreNextChar = '';
      }
    });
    input.addEventListener('input', function () {
      if (ignoreNextChar && Date.now() < ignoreNextUntil && input.value.toLowerCase() === ignoreNextChar) {
        input.value = '';
        ignoreNextChar = '';
      }
    });

    searchFab.addEventListener('click', function () {
      var willOpen = !bar.classList.contains('open');
      if (willOpen) openSearch();
      else closeSearch(false);
    });
    closeBtn.addEventListener('click', function () { closeSearch(true); });
    nextBtn.addEventListener('click', function () { jump(idx + 1); });
    prevBtn.addEventListener('click', function () { jump(idx - 1); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (hits.length && input.dataset.lastQ === input.value) jump(e.shiftKey ? idx - 1 : idx + 1);
        else { input.dataset.lastQ = input.value; runSearch(); }
      }
    });

    return {
      isOpen: function () { return bar.classList.contains('open'); },
      open: openSearch,
      close: closeSearch
    };
  }

  function formatBytes(b) {
    if (b > 1048576) return (b / 1048576).toFixed(1) + ' ' + t('unitMB');
    if (b > 1024) return Math.round(b / 1024) + ' ' + t('unitKB');
    return b + ' ' + t('unitB');
  }

  function spineColor(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return SPINES[h % SPINES.length];
  }

  function displayTitle(b) {
    if (b.title && !/^[0-9a-f]{20,}$/i.test(b.title.trim())) return b.title.trim();
    return b.name.replace(/\.epub$/i, '').replace(/[_-]/g, ' ');
  }

  function displayAuthor(b) {
    if (!b.author || /^unknown$/i.test(b.author.trim())) return '';
    return b.author.trim();
  }

  function isSafeCoverPath(cover) {
    return typeof cover === 'string' && /^covers\/[a-f0-9]+\.(?:jpe?g|png|webp)$/i.test(cover);
  }

  function initLibrary() {
    var bookParam = getBookId();
    if (bookParam) {
      setPref(LAST_BOOK_KEY, 'bibi_last_book', bookParam);
      recordRecentBook(bookParam);
      return;
    }

    // Handle PWA home-screen shortcut URLs (?resume=1, ?resume=audio, ?filter=..., ?action=add)
    var urlParams = new URLSearchParams(window.location.search);
    var resumeParam = urlParams.get('resume');
    if (resumeParam === 'audio') {
      var lastAudio = readJsonStorage(LAST_AUDIO_KEY);
      var audioBook = (lastAudio && typeof lastAudio.book === 'string' && lastAudio.book)
        ? lastAudio.book
        : getPref(LAST_BOOK_KEY, 'bibi_last_book', '');
      if (audioBook) {
        window.location.replace('?book=' + encodeURIComponent(audioBook) + '&tts=full');
        return;
      }
      try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
    } else if (resumeParam === '1') {
      var lastBookUrl = getPref(LAST_BOOK_KEY, 'bibi_last_book', '');
      if (lastBookUrl) {
        window.location.replace('?book=' + encodeURIComponent(lastBookUrl));
        return;
      }
      try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
    }
    var requestedFilter = urlParams.get('filter') || '';
    var requestedAction = urlParams.get('action') || '';

    document.documentElement.classList.add('bibi-lib-open');
    var hiddenH1s = [];
    var existingH1 = document.querySelectorAll('h1');
    for (var h = 0; h < existingH1.length; h++) {
      if (existingH1[h].getAttribute('aria-hidden') !== 'true') {
        existingH1[h].setAttribute('aria-hidden', 'true');
        hiddenH1s.push(existingH1[h]);
      }
    }

    var fab = document.getElementById('bibi-reader-tools');
    if (fab) fab.style.display = 'none';

    // The reader behind the library is out of reach (Tab, screen readers) while the library is open:
    // otherwise the focus could go to hidden controls behind it. Re-checked when Bibi finishes
    // creating its own elements asynchronously (#bibi-veil, #bibi-menu, #bibi-catcher, #bibi-main…).
    var inerted = [];
    function setBackgroundInert(on) {
      if (on) {
        for (var k = 0; k < document.body.children.length; k++) {
          var el = document.body.children[k];
          if (el.id === 'bibi-library-overlay' || el.id === 'bibi-install-banner' || el.classList.contains('bibi-modal-backdrop') || el.classList.contains('bibi-sheet-backdrop') || el.tagName === 'SCRIPT') continue;
          if (!el.inert) { el.inert = true; inerted.push(el); }
        }
      } else {
        inerted.forEach(function (el) { el.inert = false; });
        inerted = [];
      }
    }
    var onBibiReadyWhileLibOpen = function () {
      if (document.documentElement.classList.contains('bibi-lib-open')) setBackgroundInert(true);
    };
    document.addEventListener('bibi:initialized', onBibiReadyWhileLibOpen);
    document.addEventListener('bibi:readied', onBibiReadyWhileLibOpen);
    document.addEventListener('bibi:created-menu', onBibiReadyWhileLibOpen);

    function closeLibraryOverlay() {
      document.removeEventListener('bibi:initialized', onBibiReadyWhileLibOpen);
      document.removeEventListener('bibi:readied', onBibiReadyWhileLibOpen);
      document.removeEventListener('bibi:created-menu', onBibiReadyWhileLibOpen);
      window.removeEventListener('scroll', onLibScroll);
      document.removeEventListener('click', onLangOutsideClick);
      document.removeEventListener('keydown', onLangKeyDown);
      setBackgroundInert(false);
      document.documentElement.classList.remove('bibi-lib-open');
      for (var i = 0; i < hiddenH1s.length; i++) {
        hiddenH1s[i].removeAttribute('aria-hidden');
      }
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      activeLibToast = null;
      if (fab) fab.style.display = '';
    }

    var overlay = document.createElement('div');
    overlay.id = 'bibi-library-overlay';
    overlay.dir = getLangMeta().dir;
    overlay.innerHTML =
      '<div class="bibi-lib-wrap">' +
        '<header class="bibi-lib-head" role="banner">' +
          '<div class="bibi-lib-brand">' +
            '<h1 class="bibi-lib-title"></h1>' +
            '<div id="bibi-lib-status" class="bibi-lib-sub" aria-live="polite"></div>' +
          '</div>' +
          '<nav class="bibi-lib-controls">' +
            '<button id="bibi-lib-search-toggle" class="bibi-lib-btn bibi-icon-btn" type="button" aria-expanded="false" aria-controls="bibi-lib-search-wrap"></button>' +
            '<button id="bibi-lib-filter-toggle" class="bibi-lib-btn bibi-icon-btn" type="button" aria-expanded="false" aria-controls="bibi-lib-filters"></button>' +
            '<button id="bibi-lib-sort" class="bibi-lib-btn bibi-icon-btn" type="button"></button>' +
            '<button id="bibi-lib-theme-btn" class="bibi-lib-btn bibi-icon-btn" type="button"></button>' +
            '<span id="bibi-lib-lang-wrap" class="bibi-lib-lang-wrap">' +
              '<button id="bibi-lib-lang-btn" class="bibi-lib-btn bibi-icon-btn bibi-flag-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="bibi-lib-lang-menu"></button>' +
              '<div id="bibi-lib-lang-menu" class="bibi-lang-popover" role="menu" hidden></div>' +
            '</span>' +
            '<button id="bibi-backup-btn" class="bibi-lib-btn bibi-icon-btn" type="button"></button>' +
            '<input id="bibi-backup-file" type="file" accept=".json,application/json" style="display:none" tabindex="-1" aria-hidden="true" />' +
            '<button id="bibi-install-btn" class="bibi-lib-btn bibi-icon-btn" type="button" style="display:none"></button>' +
            '<button id="bibi-kobo-help-btn" class="bibi-lib-btn bibi-icon-btn" type="button" style="display:none">K</button>' +
            '<button id="bibi-ai-cfg-btn" class="bibi-lib-btn bibi-icon-btn" type="button" style="display:none">✦</button>' +
            '<button id="bibi-local-btn" class="bibi-lib-btn bibi-icon-btn bibi-icon-btn-accent" type="button"></button>' +
            '<input id="bibi-local-epub" type="file" accept=".epub,application/epub+zip" multiple style="display:none" tabindex="-1" aria-hidden="true" />' +
          '</nav>' +
        '</header>' +
        '<div id="bibi-lib-search-wrap" class="bibi-lib-search-wrap" hidden>' +
          '<input id="bibi-lib-search" class="bibi-lib-search" type="search" />' +
          '<button id="bibi-lib-search-close" class="bibi-lib-btn bibi-icon-btn" type="button">✕</button>' +
        '</div>' +
        '<div id="bibi-lib-filters" class="bibi-lib-filters" role="group" hidden></div>' +
        '<main role="main">' +
          '<div id="bibi-lib-resume-slot"></div>' +
          '<div id="bibi-lib-grid" class="bibi-lib-grid"></div>' +
          '<div id="bibi-offline-bar" class="bibi-offline-bar"></div>' +
        '</main>' +
      '</div>' +
      '<div id="bibi-lib-dropzone" class="bibi-lib-dropzone" aria-hidden="true"><div class="bibi-lib-dropzone-box"></div></div>' +
      '<div id="bibi-lib-toast" class="bibi-lib-toast" role="status" aria-live="polite" aria-atomic="true" hidden></div>';
    document.body.appendChild(overlay);
    setBackgroundInert(true);

    // Track library scroll globally so touch-scrolling across a cover can never trigger long-press.
    var lastLibScrollTs = 0;
    var lastTouchTs = 0;
    var activeLpCancel = null;
    function onLibScroll() {
      lastLibScrollTs = Date.now();
      if (activeLpCancel) activeLpCancel();
    }
    overlay.addEventListener('scroll', onLibScroll, { passive: true });
    window.addEventListener('scroll', onLibScroll, { passive: true });

    overlay.querySelector('.bibi-lib-title').textContent = t('libTitle');
    overlay.querySelector('#bibi-lib-status').textContent = t('loading');
    overlay.querySelector('.bibi-lib-controls').setAttribute('aria-label', t('libTitle'));

    var toastEl = document.getElementById('bibi-lib-toast');
    var toastTimer = null;
    var toastClearTimer = null;
    function showLibToast(msg) {
      if (!toastEl || !msg) return;
      clearTimeout(toastTimer);
      clearTimeout(toastClearTimer);
      toastEl.hidden = false;
      toastEl.textContent = msg;
      void toastEl.offsetWidth;
      toastEl.classList.add('visible');
      toastTimer = setTimeout(function () {
        toastEl.classList.remove('visible');
        toastClearTimer = setTimeout(function () {
          toastEl.textContent = '';
          toastEl.hidden = true;
        }, 220);
      }, 1600);
    }
    activeLibToast = showLibToast;

    var searchToggleBtn = document.getElementById('bibi-lib-search-toggle');
    var searchWrap = document.getElementById('bibi-lib-search-wrap');
    var searchInput = document.getElementById('bibi-lib-search');
    var searchCloseBtn = document.getElementById('bibi-lib-search-close');
    searchToggleBtn.innerHTML = svgIconHtml('search');
    searchToggleBtn.setAttribute('aria-label', t('search'));
    searchToggleBtn.title = t('search');
    searchInput.placeholder = t('searchPlaceholder');
    searchInput.setAttribute('aria-label', t('searchPlaceholder'));
    searchCloseBtn.setAttribute('aria-label', t('close'));
    searchCloseBtn.title = t('close');

    function setSearchOpen(open) {
      if (!searchWrap) return;
      searchWrap.hidden = !open;
      searchWrap.classList.toggle('open', open);
      searchToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        searchInput.focus();
        searchInput.select();
      }
    }
    searchToggleBtn.addEventListener('click', function () {
      setSearchOpen(!searchWrap.classList.contains('open'));
    });
    searchCloseBtn.addEventListener('click', function () {
      if (searchInput.value) {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input'));
      }
      setSearchOpen(false);
      searchToggleBtn.focus();
    });
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (searchInput.value) {
          searchInput.value = '';
          searchInput.dispatchEvent(new Event('input'));
        }
        setSearchOpen(false);
        searchToggleBtn.focus();
      }
    });

    var filterToggleBtn = document.getElementById('bibi-lib-filter-toggle');
    filterToggleBtn.innerHTML = svgIconHtml('filter');
    filterToggleBtn.setAttribute('aria-label', t('filterLabel'));
    filterToggleBtn.title = t('filterLabel');

    var sortBtnEl = document.getElementById('bibi-lib-sort');
    sortBtnEl.innerHTML = svgIconHtml('sort');
    sortBtnEl.setAttribute('aria-label', t('sortName'));
    sortBtnEl.title = t('sortName');

    var langWrap = document.getElementById('bibi-lib-lang-wrap');
    var langBtn = document.getElementById('bibi-lib-lang-btn');
    var langMenu = document.getElementById('bibi-lib-lang-menu');
    var currentLang = getLang();
    var langFullTitle = t('langLabel') + ' : ' + getLangMeta(currentLang).name;
    langBtn.innerHTML = flagIconHtml(currentLang);
    langBtn.setAttribute('aria-label', langFullTitle);
    langBtn.title = langFullTitle;
    langMenu.setAttribute('aria-label', t('langLabel'));
    getLanguages().forEach(function (entry) {
      var itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'bibi-lang-flag-opt' + (entry.code === currentLang ? ' active' : '');
      itemBtn.setAttribute('role', 'menuitemradio');
      itemBtn.setAttribute('aria-checked', entry.code === currentLang ? 'true' : 'false');
      itemBtn.setAttribute('aria-label', entry.name);
      itemBtn.title = entry.name;
      itemBtn.innerHTML = flagIconHtml(entry.code);
      itemBtn.addEventListener('click', function () {
        closeLangMenu(false);
        if (entry.code !== currentLang && I18N[entry.code]) {
          setPref(LANG_KEY, 'bibi_lang', entry.code);
          window.location.reload();
        }
      });
      langMenu.appendChild(itemBtn);
    });
    function closeLangMenu(restoreFocus) {
      if (!langMenu || langMenu.hidden) return;
      langMenu.hidden = true;
      langBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) langBtn.focus();
    }
    function openLangMenu() {
      langMenu.hidden = false;
      langBtn.setAttribute('aria-expanded', 'true');
      // Keep the compact flag grid within viewport bounds on narrow mobile screens
      langMenu.style.left = '';
      langMenu.style.right = '0';
      var r = langMenu.getBoundingClientRect();
      if (r.left < 8) {
        langMenu.style.right = 'auto';
        langMenu.style.left = '0';
        var r2 = langMenu.getBoundingClientRect();
        if (r2.right > window.innerWidth - 8) {
          langMenu.style.left = Math.max(-r2.left + 8, window.innerWidth - 8 - r2.right) + 'px';
        }
      }
      var activeOpt = langMenu.querySelector('.active') || langMenu.querySelector('button');
      if (activeOpt) activeOpt.focus();
    }
    langBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (langMenu.hidden) openLangMenu();
      else closeLangMenu(false);
    });
    function onLangOutsideClick(ev) {
      if (!langMenu.hidden && !langWrap.contains(ev.target)) closeLangMenu(false);
    }
    function onLangKeyDown(ev) {
      if (ev.key === 'Escape' && !langMenu.hidden) {
        ev.preventDefault();
        closeLangMenu(true);
      }
    }
    document.addEventListener('click', onLangOutsideClick);
    document.addEventListener('keydown', onLangKeyDown);

    var installBtn = document.getElementById('bibi-install-btn');
    installBtn.innerHTML = svgIconHtml('install');
    installBtn.setAttribute('aria-label', t('installApp'));
    installBtn.title = t('installApp');

    var koboHelpBtn = document.getElementById('bibi-kobo-help-btn');
    function showKoboHelpDialog() {
      var base = (location.origin || '') + (location.pathname || '/bibi/').replace(/[^/]*$/, '') + 'kobo/<TOKEN>';
      showAccessibleDialog({
        title: t('koboHelpTitle'),
        message: t('koboHelpBody').replace(/\{url\}/g, base).replace(/\{origin\}/g, location.origin || ''),
        showCancel: false
      });
    }
    if (koboHelpBtn) {
      koboHelpBtn.setAttribute('aria-label', t('koboHelp'));
      koboHelpBtn.title = t('koboHelp');
      koboHelpBtn.addEventListener('click', showKoboHelpDialog);
    }

    var aiCfgBtn = document.getElementById('bibi-ai-cfg-btn');
    if (aiCfgBtn) {
      aiCfgBtn.setAttribute('aria-label', t('aiSettings'));
      aiCfgBtn.title = t('aiSettings');
      aiCfgBtn.addEventListener('click', function () { showAiSettingsDialog(); });
    }

    var localBtn = document.getElementById('bibi-local-btn');
    localBtn.innerHTML = svgIconHtml('add');
    localBtn.setAttribute('aria-label', t('addBook'));
    localBtn.title = t('addBook');
    var fileInput = document.getElementById('bibi-local-epub');
    localBtn.addEventListener('click', function () { fileInput.click(); });
    if (requestedAction === 'add') {
      setTimeout(function () { try { localBtn.focus(); } catch (e) {} }, 150);
    }

    // ---- Profile backup & restore (progress, highlights, notes, preferences — never tokens) ---
    function isBackupSafeKey(k) {
      if (typeof k !== 'string' || !k || k.length > 260) return false;
      if (k === UPLOAD_TOKEN_SESSION_KEY || k === 'bibi-cookies-migrated') return false;
      if (__BIBI_STATIC__ && k.indexOf('BibiBiscuits:') === 0) return true; // bookmarks and last page read
      return k.indexOf('bibi-') === 0 || k.indexOf('Bibi|') === 0 || k.indexOf('/bibi.js') !== -1;
    }
    function exportProfileBackup() {
      var store = {};
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!isBackupSafeKey(k)) continue;
          var v = localStorage.getItem(k);
          if (typeof v === 'string') store[k] = v;
        }
      } catch (e) {}
      var payload = {
        format: 'bibi-profile',
        version: 1,
        exportedAt: new Date().toISOString(),
        storage: store
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'bibi-profile-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
    function importProfileBackup(file) {
      if (!file || file.size > 5 * 1024 * 1024) {
        showAccessibleDialog({ title: t('backupTitle'), message: t('backupInvalid'), showCancel: false });
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || ''));
          if (!data || data.format !== 'bibi-profile' || data.version !== 1 || !data.storage || typeof data.storage !== 'object' || Array.isArray(data.storage)) {
            throw new Error('invalid');
          }
          var keys = Object.keys(data.storage);
          if (keys.length > 500) throw new Error('too many keys');
          var restored = 0;
          var prefCookieMap = {
            'bibi-theme': 'bibi_theme',
            'bibi-lang': 'bibi_lang',
            'bibi-font': 'bibi_font',
            'bibi-cols': 'bibi_cols',
            'bibi-calm': 'bibi_calm',
            'bibi-last-book': 'bibi_last_book'
          };
          for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            var v = data.storage[k];
            if (!isBackupSafeKey(k) || typeof v !== 'string' || v.length > 500000) continue;
            localStorage.setItem(k, v);
            if (prefCookieMap[k]) setCookie(prefCookieMap[k], v, 365);
            restored++;
          }
          typoCache = null;
          highlightsCache = null;
          showAccessibleDialog({
            title: t('backupTitle'),
            message: t('backupImported').replace('{n}', String(restored)),
            showCancel: false,
            onClose: function () { window.location.reload(); }
          });
        } catch (err) {
          showAccessibleDialog({ title: t('backupTitle'), message: t('backupInvalid'), showCancel: false });
        }
      };
      reader.onerror = function () {
        showAccessibleDialog({ title: t('backupTitle'), message: t('backupInvalid'), showCancel: false });
      };
      reader.readAsText(file);
    }
    var backupBtn = document.getElementById('bibi-backup-btn');
    var backupInput = document.getElementById('bibi-backup-file');
    backupBtn.innerHTML = svgIconHtml('backup');
    backupBtn.setAttribute('aria-label', t('backupBtn') + ' — ' + t('backupTitle'));
    backupBtn.title = t('backupTitle');
    backupBtn.addEventListener('click', function () {
      showAccessibleDialog({
        title: t('backupTitle'),
        message: t('backupPrompt'),
        okLabel: t('backupExport'),
        secondaryLabel: t('backupImport'),
        onClose: function (choice) {
          if (choice === true) exportProfileBackup();
          else if (choice === 'secondary') backupInput.click();
        }
      });
    });
    backupInput.addEventListener('change', function () {
      if (!this.files || !this.files[0]) return;
      var f = this.files[0];
      this.value = '';
      importProfileBackup(f);
    });

    document.getElementById('bibi-lib-theme-btn').addEventListener('click', cycleTheme);
    updateThemeButtons(getPref(THEME_KEY, 'bibi_theme', 'auto'));

    // ---- App install: toolbar button + mobile pop-up ----------------------------------------
    // Chrome/Edge (Android): the beforeinstallprompt event is kept so the install can be offered
    // from our own pop-up and button. iOS has no such event: the pop-up explains Share > Home Screen.
    var deferredPrompt = null;
    var INSTALL_DISMISS_KEY = 'bibi-install-dismissed';
    var INSTALL_SNOOZE_DAYS = 30;
    var isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    document.documentElement.classList.toggle('bibi-standalone', isStandalone);
    var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isMobile = isIos || /android|mobi/i.test(navigator.userAgent || '') ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var installBanner = null;

    function installSnoozed() {
      var ts = 0;
      try { ts = parseInt(localStorage.getItem(INSTALL_DISMISS_KEY) || '0', 10) || 0; } catch (e) {}
      return ts && (Date.now() - ts) < INSTALL_SNOOZE_DAYS * 86400000;
    }
    function hideInstallBanner(snooze) {
      if (snooze) { try { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); } catch (e) {} }
      if (installBanner && installBanner.parentNode) installBanner.parentNode.removeChild(installBanner);
      installBanner = null;
    }
    function runInstall() {
      if (deferredPrompt) {
        var p = deferredPrompt;
        deferredPrompt = null;
        p.prompt();
        p.userChoice.then(function (choice) {
          installBtn.style.display = 'none';
          hideInstallBanner(!choice || choice.outcome !== 'accepted');
        }).catch(function () {});
      } else if (isIos) {
        hideInstallBanner(true);
        showAccessibleDialog({
          title: t('installIosTitle'),
          message: t('installIosHint'),
          showCancel: false
        });
      }
    }
    function showInstallBanner() {
      if (installBanner || !isMobile || isStandalone || installSnoozed()) return;
      if (!deferredPrompt && !isIos) return;
      installBanner = document.createElement('div');
      installBanner.id = 'bibi-install-banner';
      installBanner.setAttribute('role', 'dialog');
      installBanner.setAttribute('aria-labelledby', 'bibi-install-banner-title');
      installBanner.dir = getLangMeta().dir;
      installBanner.innerHTML =
        '<img class="bibi-install-icon" src="resources/icons/icon-192.png" alt="" width="48" height="48">' +
        '<div class="bibi-install-text">' +
          '<strong id="bibi-install-banner-title"></strong>' +
          '<span></span>' +
        '</div>' +
        '<div class="bibi-install-actions">' +
          '<button type="button" class="bibi-lib-btn bibi-install-later"></button>' +
          '<button type="button" class="bibi-lib-btn bibi-install-go"></button>' +
        '</div>';
      installBanner.querySelector('strong').textContent = t('installBannerTitle');
      installBanner.querySelector('.bibi-install-text span').textContent = isIos && !deferredPrompt ? t('installBannerIos') : t('installBannerText');
      installBanner.querySelector('.bibi-install-later').textContent = t('installLater');
      installBanner.querySelector('.bibi-install-go').textContent = t('installApp');
      installBanner.querySelector('.bibi-install-later').addEventListener('click', function () { hideInstallBanner(true); });
      installBanner.querySelector('.bibi-install-go').addEventListener('click', runInstall);
      stopAllBubbling(installBanner);
      document.body.appendChild(installBanner);
    }

    if (installBtn && !isStandalone) {
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.style.display = '';
        setTimeout(showInstallBanner, 2500);
      });
      window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        installBtn.style.display = 'none';
        hideInstallBanner(false);
      });
      if (isIos) {
        installBtn.style.display = '';
        setTimeout(showInstallBanner, 2500);
      }
      installBtn.addEventListener('click', runInstall);
    }

    var csrfToken = '';
    var serverUploadEnabled = false;
    var koboEnabled = false;
    function canAddToLibrary() {
      var online = (typeof navigator.onLine === 'boolean') ? navigator.onLine : true;
      return serverUploadEnabled && online;
    }

    // Keep in step with BIBI_MAX_UPLOAD_BYTES (sanitize-epub.php) and .user.ini / .htaccess.
    var MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
    function isTooLargeForUpload(file) {
      if (file.size <= MAX_UPLOAD_BYTES) return false;
      var status = document.getElementById('bibi-lib-status');
      if (status) status.textContent = t('importTooLarge');
      return true;
    }

    /**
     * Sends a request to sanitize-epub.php or manage-book.php with the upload token and the CSRF token,
     * and resolves with the server's JSON answer ({ ok: false, error } when there is none).
     * The CSRF token (and its session cookie) is only asked for now: simply browsing the library sets no cookie.
     * A good upload token is kept for this tab's session; a refused one is forgotten; an expired CSRF
     * token is asked for again on the next try instead of resending the dead one.
     */
    function postWithTokens(url, token, body, contentType) {
      return (csrfToken ? Promise.resolve() : fetch('bookshelf.php?csrf=1', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && typeof d.csrfToken === 'string') csrfToken = d.csrfToken; })
        .catch(function () {})
      ).then(function () {
        var headers = { 'X-Bibi-Token': token, 'X-CSRF-Token': csrfToken };
        if (contentType) headers['Content-Type'] = contentType;
        return fetch(url, { method: 'POST', credentials: 'same-origin', headers: headers, body: body });
      }).then(function (r) {
        return r.json().catch(function () { return { ok: false, error: (r.ok ? 'Unexpected server answer' : 'Server error') + ' (HTTP ' + r.status + ')' }; });
      }).then(function (res) {
        if (res && res.ok) {
          try { sessionStorage.setItem(UPLOAD_TOKEN_SESSION_KEY, token); } catch (e) {}
        } else {
          if (res && res.error === 'Unauthorized') {
            try { sessionStorage.removeItem(UPLOAD_TOKEN_SESSION_KEY); } catch (e) {}
          }
          if (res && res.error === 'Invalid CSRF token') csrfToken = '';
        }
        return res;
      });
    }

    /** Calls send(token) with the upload token kept for this tab, or the one the reader types in. */
    function withUploadToken(send) {
      var savedToken = '';
      try { savedToken = sessionStorage.getItem(UPLOAD_TOKEN_SESSION_KEY) || ''; } catch (e) {}
      if (savedToken) {
        send(savedToken);
        return;
      }
      showAccessibleDialog({
        title: t('importTokenTitle'),
        message: t('importTokenPrompt'),
        input: true,
        inputType: 'password',
        onClose: function (val) {
          if (val && val.trim()) send(val.trim());
        }
      });
    }

    function uploadSanitizedEpub(file, token) {
      if (isTooLargeForUpload(file)) return;
      var status = document.getElementById('bibi-lib-status');
      if (status) status.textContent = t('importingClean');
      var fd = new FormData();
      fd.append('epub', file);
      postWithTokens('sanitize-epub.php', token, fd)
        .then(function (res) {
          if (res && res.ok && res.book) {
            var saved = res.originalSize > 0 ? Math.round((1 - res.compressedSize / res.originalSize) * 100) : 0;
            if (status) status.textContent = t('importedOk') + ' (' + res.book + (saved > 0 ? ', -' + saved + '%' : '') + ')';
            var openBook = function () { window.location.href = '?book=' + encodeURIComponent(res.book); };
            var removed = Array.isArray(res.removedFiles) ? res.removedFiles : [];
            if (!removed.length) { openBook(); return; }
            // Part of the book is gone: say which files before opening it, never in silence.
            var names = removed.slice(0, 8).map(function (f) { return String(f).split('/').pop(); }).join(', ');
            showAccessibleDialog({
              title: t('importedIncompleteTitle'),
              message: t('importedIncomplete') + ' ' + names + (removed.length > 8 ? '… (' + removed.length + ')' : ''),
              showCancel: false,
              onClose: openBook
            });
          } else {
            if (status) status.textContent = t('importFailed') + ' ' + ((res && res.error) || 'Error');
          }
        })
        .catch(function (err) {
          if (status) status.textContent = t('importFailed') + ' ' + (err && err.message ? err.message : 'Network error');
        });
    }

    function addToLibrary(file) {
      withUploadToken(function (token) { uploadSanitizedEpub(file, token); });
    }

    function uploadBatchToLibrary(files, token) {
      var status = document.getElementById('bibi-lib-status');
      var total = files.length;
      var okCount = 0;
      var failed = [];
      var idx = 0;
      function next() {
        if (idx >= total) {
          var summary = t('batchSummary').replace('{ok}', String(okCount)).replace('{total}', String(total));
          if (status) status.textContent = summary;
          if (failed.length) {
            showAccessibleDialog({
              title: summary,
              message: failed.slice(0, 8).join('\n') + (failed.length > 8 ? '\n… (+' + (failed.length - 8) + ')' : ''),
              showCancel: false,
              onClose: function () { if (okCount > 0) window.location.reload(); }
            });
          } else if (okCount > 0) {
            showLibToast(summary);
            setTimeout(function () { window.location.reload(); }, 600);
          }
          return;
        }
        var f = files[idx++];
        if (f.size > MAX_UPLOAD_BYTES) {
          failed.push(f.name + ' (> 10 Mo)');
          next();
          return;
        }
        if (status) status.textContent = t('importingClean') + ' (' + idx + '/' + total + ') ' + f.name;
        var fd = new FormData();
        fd.append('epub', f);
        postWithTokens('sanitize-epub.php', token, fd)
          .then(function (res) {
            if (res && res.ok && res.book) {
              okCount++;
              next();
            } else {
              var err = (res && res.error) || 'Error';
              failed.push(f.name + ' : ' + err);
              if (err === 'Unauthorized') {
                // Stop batch immediately on bad token so we don't trip the rate limit
                idx = total;
              }
              next();
            }
          })
          .catch(function (err) {
            failed.push(f.name + ' : ' + ((err && err.message) || 'Network error'));
            next();
          });
      }
      next();
    }

    function handlePickedFiles(fileList) {
      if (!fileList || !fileList.length) return;
      var files = [];
      for (var i = 0; i < fileList.length; i++) {
        if (fileList[i]) files.push(fileList[i]);
      }
      if (!files.length) return;
      if (__BIBI_STATIC__) { Static.openFile(files[0]); return; }
      var epubs = files.filter(function (f) { return /\.epub$/i.test(f.name); });
      if (!epubs.length) {
        showLibToast(t('dropNotEpub'));
        return;
      }
      if (!canAddToLibrary()) { readWithoutAdding(epubs[0]); return; }
      if (epubs.length === 1) {
        var file = epubs[0];
        var tooLarge = file.size > MAX_UPLOAD_BYTES;
        showAccessibleDialog({
          title: t('addBookTitle'),
          message: t(tooLarge ? 'tooLargeReadOnly' : 'addBookPrompt').replace('{name}', file.name),
          okLabel: tooLarge ? t('readWithoutAdding') : t('addToLibrary'),
          secondaryLabel: tooLarge ? '' : t('readWithoutAdding'),
          onClose: function (choice) {
            if (choice === 'secondary' || (choice === true && tooLarge)) readWithoutAdding(file);
            else if (choice === true) addToLibrary(file);
          }
        });
        return;
      }
      showAccessibleDialog({
        title: t('batchAddTitle').replace('{n}', String(epubs.length)),
        message: t('batchAddPrompt').replace('{n}', String(epubs.length)),
        okLabel: t('addToLibrary'),
        onClose: function (confirmed) {
          if (confirmed !== true) return;
          withUploadToken(function (token) { uploadBatchToLibrary(epubs, token); });
        }
      });
    }

    // "Ajouter un livre" (+ button and drag & drop of one or multiple .epub files)
    fileInput.addEventListener('change', function () {
      if (!this.files || !this.files.length) return;
      var picked = Array.prototype.slice.call(this.files);
      this.value = '';
      handlePickedFiles(picked);
    });

    var dropzoneEl = document.getElementById('bibi-lib-dropzone');
    var dropzoneBox = dropzoneEl ? dropzoneEl.querySelector('.bibi-lib-dropzone-box') : null;
    if (dropzoneBox) dropzoneBox.textContent = t('dropEpubHint');
    var dragDepth = 0;
    function hasDraggedFiles(e) {
      var dt = e && e.dataTransfer;
      if (!dt || !dt.types) return false;
      for (var i = 0; i < dt.types.length; i++) {
        if (dt.types[i] === 'Files') return true;
      }
      return false;
    }
    overlay.addEventListener('dragenter', function (e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      if (dropzoneEl) dropzoneEl.classList.add('active');
    });
    overlay.addEventListener('dragover', function (e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    overlay.addEventListener('dragleave', function (e) {
      if (dragDepth <= 0) return;
      dragDepth--;
      if (dragDepth === 0 && dropzoneEl) dropzoneEl.classList.remove('active');
    });
    overlay.addEventListener('drop', function (e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      if (dropzoneEl) dropzoneEl.classList.remove('active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handlePickedFiles(e.dataTransfer.files);
      }
    });

    function readWithoutAdding(file) {
      closeLibraryOverlay();
      // Hand the file to Bibi's own "waiting for a book" step (as its drop zone does), so that the whole chain runs:
      // load, lay out, open. Calling Bibi.loadBook() directly only loaded the book and left the veil up for good.
      // Bibi opens that slot once it is ready; a file picked during start-up waits for it.
      var tries = 0;
      (function handOver() {
        var B = window.Bibi;
        if (B && B.getBookData && typeof B.getBookData.resolve === 'function') {
          B.getBookData.resolve({ BookData: file });
        } else if (B && B.Status === 'Opened') {
          window.location.href = window.location.pathname; // a book is already open: start again from a blank reader
        } else if (++tries < 150) {
          setTimeout(handOver, 100);
        }
      })();
    }

    if (__BIBI_STATIC__) {
      Static.initHome({ overlay: overlay, fileInput: fileInput, t: t, open: readWithoutAdding });
      return;
    }

    fetch('bookshelf.php')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (data && typeof data.csrfToken === 'string') csrfToken = data.csrfToken;
        serverUploadEnabled = !!(data && data.uploadEnabled === true);
        koboEnabled = !!(data && data.koboEnabled === true);
        if (koboHelpBtn) koboHelpBtn.style.display = koboEnabled ? '' : 'none';
        if (aiCfgBtn) aiCfgBtn.style.display = serverUploadEnabled ? '' : 'none';

        var books = (data && data.books) || [];
        var status = document.getElementById('bibi-lib-status');
        var grid = document.getElementById('bibi-lib-grid');
        var filtersEl = document.getElementById('bibi-lib-filters');
        var sortMode = 'name';
        var validFilters = { all: 1, reading: 1, unread: 1, done: 1, offline: 1 };
        var statusFilter = validFilters[requestedFilter] ? requestedFilter : 'all';

        // ---- Feature 6 & 8: explicit offline cache status, usage & clear (bibi-books-v1) ----
        var offlineSet = {};
        var offlineStats = { count: 0, bytes: 0 };
        var offlineBarEl = document.getElementById('bibi-offline-bar');
        function extractBookNameFromUrl(urlStr) {
          try {
            var p = new URL(urlStr).pathname;
            var seg = p.split('/').pop() || '';
            return decodeURIComponent(seg);
          } catch (e) { return ''; }
        }
        function renderOfflineBar() {
          if (!offlineBarEl) return;
          offlineBarEl.textContent = '';
          if (!('caches' in window) || offlineStats.count <= 0) {
            offlineBarEl.classList.remove('visible');
            return;
          }
          var txt = document.createElement('span');
          txt.textContent = t('offlineUsage')
            .replace('{n}', String(offlineStats.count))
            .replace('{size}', formatBytes(offlineStats.bytes));
          var clearBtn = document.createElement('button');
          clearBtn.id = 'bibi-offline-clear-btn';
          clearBtn.type = 'button';
          clearBtn.className = 'bibi-lib-btn';
          clearBtn.textContent = t('offlineClear');
          clearBtn.addEventListener('click', function () {
            showAccessibleDialog({
              title: t('offlineClear'),
              message: t('offlineClearConfirm'),
              okLabel: t('offlineClear'),
              onClose: function (confirmed) {
                if (confirmed !== true) return;
                caches.delete(BOOKS_CACHE_NAME).then(function () {
                  offlineSet = {};
                  offlineStats = { count: 0, bytes: 0 };
                  renderOfflineBar();
                  renderFilters();
                  render();
                  if (status) status.textContent = t('offlineCleared');
                }).catch(function () {});
              }
            });
          });
          offlineBarEl.appendChild(txt);
          offlineBarEl.appendChild(clearBtn);
          offlineBarEl.classList.add('visible');
        }
        function refreshOfflineSet() {
          if (!('caches' in window)) return Promise.resolve();
          var sizeMap = {};
          for (var s = 0; s < books.length; s++) {
            if (books[s].name && books[s].size > 0) sizeMap[books[s].name] = books[s].size;
          }
          return caches.open(BOOKS_CACHE_NAME).then(function (cache) {
            return cache.keys().then(function (reqs) {
              var next = {};
              var tasks = [];
              var totalBytes = 0;
              var count = 0;
              for (var i = 0; i < reqs.length; i++) {
                (function (req) {
                  var n = extractBookNameFromUrl(req.url);
                  if (!n) return;
                  next[n] = true;
                  count++;
                  if (sizeMap[n]) {
                    totalBytes += sizeMap[n];
                  } else {
                    tasks.push(cache.match(req).then(function (resp) {
                      if (!resp) return;
                      var cl = parseInt(resp.headers.get('Content-Length') || '0', 10);
                      if (cl > 0) { totalBytes += cl; return; }
                      return resp.blob().then(function (bl) { totalBytes += bl.size; }).catch(function () {});
                    }).catch(function () {}));
                  }
                })(reqs[i]);
              }
              return Promise.all(tasks).then(function () {
                offlineSet = next;
                offlineStats = { count: count, bytes: totalBytes };
                renderOfflineBar();
                renderFilters();
              });
            });
          }).catch(function () {});
        }
        function toggleBookOffline(book, btn) {
          if (!('caches' in window) || !book || !book.name) return;
          var url = bookFileUrl(book.name);
          if (offlineSet[book.name]) {
            caches.open(BOOKS_CACHE_NAME).then(function (cache) {
              return cache.delete(url, { ignoreSearch: true });
            }).then(function () {
              return refreshOfflineSet();
            }).then(render).catch(function () {});
            return;
          }
          if (book.size > MAX_PINNED_OFFLINE_BYTES) {
            showAccessibleDialog({ title: t('offlineSave'), message: t('offlineFailed'), showCancel: false });
            return;
          }
          if (btn) {
            btn.setAttribute('aria-busy', 'true');
            btn.disabled = true;
            btn.title = t('offlineSaving');
          }
          if (status) status.textContent = t('offlineSaving') + ' ' + displayTitle(book);
          fetch(url).then(function (resp) {
            if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 0));
            return caches.open(BOOKS_CACHE_NAME).then(function (cache) {
              return cache.put(url, resp);
            });
          }).then(function () {
            return refreshOfflineSet();
          }).then(function () {
            render();
            if (status) status.textContent = t('offlineSaved') + ' : ' + displayTitle(book);
          }).catch(function () {
            if (btn) {
              btn.removeAttribute('aria-busy');
              btn.disabled = false;
              btn.title = t('offlineSave');
            }
            showAccessibleDialog({ title: t('offlineSave'), message: t('offlineFailed'), showCancel: false });
          });
        }

        // ---- Feature 1: library management (edit title/author & delete via manage-book.php) -
        function runManageAction(payload, onDone) {
          withUploadToken(function (token) {
            postWithTokens('manage-book.php', token, JSON.stringify(payload), 'application/json; charset=utf-8')
              .then(function (res) {
                if (res && res.ok) {
                  onDone(res);
                } else {
                  showAccessibleDialog({
                    title: t('manageBook'),
                    message: t('manageFailed') + ' ' + ((res && res.error) || 'Error'),
                    showCancel: false
                  });
                }
              }).catch(function (err) {
                showAccessibleDialog({
                  title: t('manageBook'),
                  message: t('manageFailed') + ' ' + ((err && err.message) || 'Network error'),
                  showCancel: false
                });
              });
          });
        }

        function showManageBookDialog(book) {
          var opener = document.activeElement;
          var backdrop = document.createElement('div');
          backdrop.className = 'bibi-modal-backdrop';
          stopAllBubbling(backdrop);

          var dialog = document.createElement('div');
          dialog.className = 'bibi-modal';
          dialog.dir = getLangMeta().dir;
          dialog.setAttribute('role', 'dialog');
          dialog.setAttribute('aria-modal', 'true');
          dialog.setAttribute('aria-labelledby', 'bibi-manage-title');

          var heading = document.createElement('h2');
          heading.id = 'bibi-manage-title';
          heading.className = 'bibi-modal-title';
          heading.textContent = t('manageBook');
          dialog.appendChild(heading);

          var sub = document.createElement('p');
          sub.className = 'bibi-modal-msg';
          sub.textContent = book.name;
          dialog.appendChild(sub);

          var titleLbl = document.createElement('label');
          titleLbl.className = 'bibi-modal-label';
          titleLbl.setAttribute('for', 'bibi-manage-input-title');
          titleLbl.textContent = t('editTitleLabel');
          var titleInput = document.createElement('input');
          titleInput.id = 'bibi-manage-input-title';
          titleInput.className = 'bibi-modal-input';
          titleInput.type = 'text';
          titleInput.maxLength = 300;
          titleInput.value = displayTitle(book);
          dialog.appendChild(titleLbl);
          dialog.appendChild(titleInput);

          var authorLbl = document.createElement('label');
          authorLbl.className = 'bibi-modal-label';
          authorLbl.setAttribute('for', 'bibi-manage-input-author');
          authorLbl.textContent = t('editAuthorLabel');
          var authorInput = document.createElement('input');
          authorInput.id = 'bibi-manage-input-author';
          authorInput.className = 'bibi-modal-input';
          authorInput.type = 'text';
          authorInput.maxLength = 200;
          authorInput.value = displayAuthor(book);
          dialog.appendChild(authorLbl);
          dialog.appendChild(authorInput);

          var actions = document.createElement('div');
          actions.className = 'bibi-modal-actions';

          var unbindManageViewport = null;
          function closeManage() {
            document.removeEventListener('keydown', onManageKey, true);
            if (unbindManageViewport) { unbindManageViewport(); unbindManageViewport = null; }
            if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
            if (opener && typeof opener.focus === 'function') {
              try { opener.focus(); } catch (e) {}
            }
          }

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'bibi-lib-btn bibi-modal-danger';
          delBtn.textContent = t('deleteBook');
          delBtn.addEventListener('click', function () {
            closeManage();
            showAccessibleDialog({
              title: t('deleteConfirmTitle'),
              message: t('deleteConfirmMsg').replace('{name}', displayTitle(book)),
              okLabel: t('deleteBook'),
              onClose: function (confirmed) {
                if (confirmed !== true) return;
                runManageAction({ action: 'delete', book: book.name }, function () {
                  books = books.filter(function (x) { return x.name !== book.name; });
                  if (offlineSet[book.name] && 'caches' in window) {
                    caches.open(BOOKS_CACHE_NAME).then(function (c) {
                      return c.delete(bookFileUrl(book.name), { ignoreSearch: true });
                    }).then(refreshOfflineSet).catch(function () {});
                    delete offlineSet[book.name];
                  }
                  renderResumeBanner();
                  renderFilters();
                  render();
                });
              }
            });
          });

          var cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'bibi-lib-btn';
          cancelBtn.textContent = t('cancel');
          cancelBtn.addEventListener('click', closeManage);

          var saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'bibi-lib-btn bibi-modal-primary';
          saveBtn.textContent = t('saveChanges');
          saveBtn.addEventListener('click', function () {
            var nextTitle = titleInput.value.trim();
            var nextAuthor = authorInput.value.trim();
            closeManage();
            runManageAction({ action: 'update_meta', book: book.name, title: nextTitle, author: nextAuthor }, function (res) {
              if (nextTitle === '' && nextAuthor === '') {
                window.location.reload();
                return;
              }
              book.title = res.title || book.title;
              book.author = res.author !== undefined ? res.author : book.author;
              renderResumeBanner();
              render();
            });
          });

          actions.appendChild(delBtn);
          actions.appendChild(cancelBtn);
          actions.appendChild(saveBtn);
          dialog.appendChild(actions);
          backdrop.appendChild(dialog);
          document.body.appendChild(backdrop);
          unbindManageViewport = bindModalViewport(backdrop, dialog);

          function onManageKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); closeManage(); }
            else if (e.key === 'Tab') {
              var focusables = dialog.querySelectorAll('button, input');
              if (focusables.length) {
                var first = focusables[0], last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
              }
            }
          }
          document.addEventListener('keydown', onManageKey, true);
          backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeManage(); });
          titleInput.focus();
          titleInput.select();
        }

        var lastProgressCookie = getCookie('bibi_progress_last') || '';
        function getBookProgressObj(bookName) {
          try {
            var pRaw = '';
            try { pRaw = localStorage.getItem('bibi-progress:' + bookName) || ''; } catch (e) {}
            if (!pRaw && lastProgressCookie) {
              var bar = lastProgressCookie.indexOf('|');
              if (bar > 0 && lastProgressCookie.slice(0, bar) === bookSlug(bookName)) pRaw = lastProgressCookie.slice(bar + 1);
            }
            if (pRaw) {
              var pObj = JSON.parse(pRaw);
              if (pObj && typeof pObj.pct === 'number') {
                return { pct: Math.min(100, Math.max(0, Math.round(pObj.pct))), ts: typeof pObj.ts === 'number' ? pObj.ts : 0 };
              }
            }
          } catch (e) {}
          return { pct: 0, ts: 0 };
        }
        function getBookProgress(bookName) {
          return getBookProgressObj(bookName).pct;
        }
        function bookReadingStatus(pct) {
          if (pct >= 98) return 'done';
          if (pct > 0) return 'reading';
          return 'unread';
        }

        function buildRecentList() {
          var byName = {};
          for (var i = 0; i < books.length; i++) byName[books[i].name] = books[i];
          // Last time each book was opened or read (ms); the newest comes first.
          var tsByName = {};
          function note(name, ts) {
            if (!name || !byName[name]) return;
            if (!(name in tsByName) || ts > tsByName[name]) tsByName[name] = ts;
          }
          var recentRaw = readJsonStorage(RECENT_BOOKS_KEY);
          if (Array.isArray(recentRaw)) {
            for (var r = 0; r < recentRaw.length; r++) {
              var entry = recentRaw[r];
              if (typeof entry === 'string') note(entry, 0);
              else if (entry && typeof entry.name === 'string') note(entry.name, typeof entry.ts === 'number' ? entry.ts : 0);
            }
          }
          var lastBook = getPref(LAST_BOOK_KEY, 'bibi_last_book', '');
          if (lastBook && !(lastBook in tsByName)) note(lastBook, 0);
          for (var j = 0; j < books.length; j++) {
            var b = books[j];
            var po = getBookProgressObj(b.name);
            if (po.pct > 0) note(b.name, po.ts || b.mtime * 1000);
          }
          var out = [];
          for (var name in tsByName) {
            if (Object.prototype.hasOwnProperty.call(tsByName, name)) out.push({ book: byName[name], ts: tsByName[name] });
          }
          out.sort(function (a, b) { return b.ts - a.ts; });
          return out.slice(0, 10);
        }

        function renderResumeBanner() {
          var slot = document.getElementById('bibi-lib-resume-slot');
          if (!slot) return;
          slot.textContent = '';

          var slides = [];

          // Each slide carries the time it was last opened or listened; slides are shown newest first.
          var slideTs = [];

          // Shared pieces: progress bar (always shown, even at 0%) and arrow.
          function buildProgressRow(pct) {
            var row = document.createElement('div');
            row.className = 'bibi-resume-prog-row';
            var bar = document.createElement('div');
            bar.className = 'bibi-resume-bar';
            bar.setAttribute('aria-hidden', 'true');
            var fill = document.createElement('div');
            fill.className = 'bibi-resume-bar-fill';
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            var label = document.createElement('span');
            label.className = 'bibi-resume-pct';
            label.textContent = pct + '%';
            row.appendChild(bar);
            row.appendChild(label);
            return row;
          }
          function buildArrow() {
            var arrow = document.createElement('span');
            arrow.className = 'bibi-resume-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            arrow.textContent = '→';
            return arrow;
          }

          // Audio playback resume slide (exact sentence memory)
          var savedAudio = ('speechSynthesis' in window) ? readJsonStorage(LAST_AUDIO_KEY) : null;
          var audioBookName = '';
          if (savedAudio && typeof savedAudio.book === 'string') {
            var matchedAudio = books.filter(function (b) { return b.name === savedAudio.book; })[0];
            if (matchedAudio) {
              audioBookName = matchedAudio.name;
              var aw = document.createElement('a');
              aw.id = 'bibi-audio-widget';
              aw.className = 'bibi-resume-slide bibi-audio-widget';
              aw.href = '?book=' + encodeURIComponent(matchedAudio.name) + '&tts=full';
              aw.setAttribute('aria-label', t('resumeAudio') + ' — ' + displayTitle(matchedAudio));
              var aPct = (typeof savedAudio.pct === 'number' && savedAudio.pct > 0) ? savedAudio.pct : getBookProgress(matchedAudio.name);
              var aBody = document.createElement('div');
              aBody.className = 'bibi-resume-body';
              var aTitle = document.createElement('strong');
              aTitle.className = 'bibi-resume-title';
              aTitle.textContent = '🔊 ' + displayTitle(matchedAudio);
              aBody.appendChild(aTitle);
              aBody.appendChild(buildProgressRow(aPct));
              aw.appendChild(aBody);
              aw.appendChild(buildArrow());
              slides.push(aw);
              slideTs.push(typeof savedAudio.ts === 'number' ? savedAudio.ts : 0);
            }
          }

          // Swipeable reading slides (text-only: book title + progress, no cover thumbnail)
          var recents = buildRecentList();
          recents.forEach(function (rec) {
            var matched = rec.book;
            if (audioBookName && matched.name === audioBookName) return;
            var pct = getBookProgress(matched.name);
            var ti = displayTitle(matched);
            var card = document.createElement('a');
            card.className = 'bibi-resume-slide bibi-lib-resume';
            card.href = '?book=' + encodeURIComponent(matched.name);
            card.setAttribute('aria-label', t('resumeBtn') + ' — ' + ti + ' (' + pct + '%)');
            var body = document.createElement('div');
            body.className = 'bibi-resume-body';
            var titleStrong = document.createElement('strong');
            titleStrong.className = 'bibi-resume-title';
            titleStrong.textContent = ti;
            body.appendChild(titleStrong);
            body.appendChild(buildProgressRow(pct));
            card.appendChild(body);
            card.appendChild(buildArrow());
            slides.push(card);
            slideTs.push(rec.ts);
          });

          // Newest first (ties keep their original order).
          var slideOrder = slides.map(function (_, idx) { return idx; }).sort(function (x, y) {
            return (slideTs[y] - slideTs[x]) || (x - y);
          });
          slides = slideOrder.map(function (idx) { return slides[idx]; });

          if (!slides.length) return;

          var carousel = document.createElement('div');
          carousel.className = 'bibi-resume-carousel' + (slides.length > 1 ? ' multi' : '');
          carousel.setAttribute('role', 'region');
          carousel.setAttribute('aria-label', t('resume'));

          var track = document.createElement('div');
          track.className = 'bibi-resume-track';
          slides.forEach(function (s) { track.appendChild(s); });
          carousel.appendChild(track);

          if (slides.length > 1) {
            var dots = document.createElement('div');
            dots.className = 'bibi-resume-dots';
            dots.setAttribute('aria-hidden', 'true');
            var dotEls = [];
            for (var dIdx = 0; dIdx < slides.length; dIdx++) {
              var dot = document.createElement('span');
              dot.className = 'bibi-resume-dot' + (dIdx === 0 ? ' active' : '');
              dots.appendChild(dot);
              dotEls.push(dot);
            }

            var prevArrow = document.createElement('button');
            prevArrow.type = 'button';
            prevArrow.className = 'bibi-resume-nav bibi-resume-prev';
            prevArrow.textContent = '‹';
            prevArrow.setAttribute('aria-label', t('recentPrev'));
            prevArrow.title = t('recentPrev');

            var nextArrow = document.createElement('button');
            nextArrow.type = 'button';
            nextArrow.className = 'bibi-resume-nav bibi-resume-next';
            nextArrow.textContent = '›';
            nextArrow.setAttribute('aria-label', t('recentNext'));
            nextArrow.title = t('recentNext');

            var scrollStep = function (dir) {
              var slideW = (slides[0] && slides[0].offsetWidth) ? (slides[0].offsetWidth + 10) : track.clientWidth;
              track.scrollBy({ left: dir * slideW, behavior: 'smooth' });
            };
            prevArrow.addEventListener('click', function () { scrollStep(-1); });
            nextArrow.addEventListener('click', function () { scrollStep(1); });

            var dotTimer = null;
            track.addEventListener('scroll', function () {
              clearTimeout(dotTimer);
              dotTimer = setTimeout(function () {
                var slideW = (slides[0] && slides[0].offsetWidth) ? (slides[0].offsetWidth + 10) : Math.max(1, track.clientWidth);
                var idx = Math.max(0, Math.min(dotEls.length - 1, Math.round(Math.abs(track.scrollLeft) / slideW)));
                for (var di = 0; di < dotEls.length; di++) dotEls[di].classList.toggle('active', di === idx);
              }, 60);
            }, { passive: true });

            carousel.appendChild(prevArrow);
            carousel.appendChild(nextArrow);
            carousel.appendChild(dots);
          }

          slot.appendChild(carousel);
        }
        renderResumeBanner();

        var filtersOpen = !!(validFilters[requestedFilter] && requestedFilter !== 'all');
        function syncFilterVisibility() {
          if (!filtersEl || !filterToggleBtn) return;
          filtersEl.hidden = !filtersOpen;
          filtersEl.classList.toggle('open', filtersOpen);
          filterToggleBtn.setAttribute('aria-expanded', filtersOpen ? 'true' : 'false');
          filterToggleBtn.classList.toggle('active', statusFilter !== 'all');
          filterToggleBtn.setAttribute('aria-pressed', statusFilter !== 'all' ? 'true' : 'false');
        }
        filterToggleBtn.addEventListener('click', function () {
          filtersOpen = !filtersOpen;
          syncFilterVisibility();
        });

        function renderFilters() {
          if (!filtersEl) return;
          filtersEl.setAttribute('aria-label', t('filterLabel'));
          var counts = { all: books.length, reading: 0, unread: 0, done: 0, offline: 0 };
          for (var i = 0; i < books.length; i++) {
            counts[bookReadingStatus(getBookProgress(books[i].name))]++;
            if (offlineSet[books[i].name]) counts.offline++;
          }
          filtersEl.textContent = '';
          var items = [
            { id: 'all', label: t('filterAll') },
            { id: 'reading', label: t('filterReading') },
            { id: 'unread', label: t('filterUnread') },
            { id: 'done', label: t('filterDone') }
          ];
          if ('caches' in window) {
            items.push({ id: 'offline', label: t('filterOffline') });
          }
          items.forEach(function (f) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bibi-lib-filter-btn';
            btn.setAttribute('data-filter', f.id);
            btn.setAttribute('aria-pressed', statusFilter === f.id ? 'true' : 'false');
            btn.textContent = f.label + ' (' + counts[f.id] + ')';
            btn.addEventListener('click', function () {
              statusFilter = f.id;
              renderFilters();
              render();
            });
            filtersEl.appendChild(btn);
          });
          syncFilterVisibility();
        }
        renderFilters();

        function setManualProgress(bookName, pctVal) {
          try {
            if (pctVal === null) {
              localStorage.removeItem('bibi-progress:' + bookName);
              if (lastProgressCookie && lastProgressCookie.indexOf(bookSlug(bookName) + '|') === 0) {
                lastProgressCookie = '';
                setCookie('bibi_progress_last', '', 0);
              }
            } else {
              localStorage.setItem('bibi-progress:' + bookName, JSON.stringify({ pct: pctVal, ts: Date.now() }));
            }
          } catch (e) {}
          renderResumeBanner();
          renderFilters();
          render();
        }

        // ---- Book context menu / action sheet (long-press, right-click, or ⋮ button) ----
        var activeSheetClose = null;
        function openBookActionSheet(book, triggerEl, coords) {
          if (typeof activeSheetClose === 'function') activeSheetClose(false);
          var opener = triggerEl || document.activeElement;
          var ti = displayTitle(book);
          var a = displayAuthor(book);
          var pct = getBookProgress(book.name);
          var isOffline = !!offlineSet[book.name];
          var isEpubFile = book.size > 0 && /\.epub$/i.test(book.name);
          var allowDl = ENABLE_EPUB_DOWNLOAD && !isProtected();
          var canManage = canAddToLibrary();
          var hasAudioPos = !!readJsonStorage(AUDIO_POS_PREFIX + book.name);

          var backdrop = document.createElement('div');
          backdrop.className = 'bibi-sheet-backdrop';
          stopAllBubbling(backdrop);

          var sheet = document.createElement('div');
          sheet.id = 'bibi-book-sheet';
          sheet.className = 'bibi-book-sheet';
          sheet.dir = getLangMeta().dir;
          sheet.setAttribute('role', 'dialog');
          sheet.setAttribute('aria-modal', 'true');
          sheet.setAttribute('aria-labelledby', 'bibi-sheet-title');

          var head = document.createElement('div');
          head.className = 'bibi-sheet-head';
          var titleEl = document.createElement('div');
          titleEl.id = 'bibi-sheet-title';
          titleEl.className = 'bibi-sheet-title';
          titleEl.textContent = ti;
          head.appendChild(titleEl);
          var subParts = [];
          if (a) subParts.push(a);
          if (book.size > 0) subParts.push(formatBytes(book.size));
          if (pct > 0) subParts.push(pct >= 98 ? '✓' : pct + '%');
          if (isOffline) subParts.push('✓ ' + t('offlineBadge'));
          if (book.kobo) subParts.push('K · ' + t('koboBadge'));
          if (subParts.length) {
            var subEl = document.createElement('div');
            subEl.className = 'bibi-sheet-sub';
            subEl.textContent = subParts.join(' · ');
            head.appendChild(subEl);
          }
          sheet.appendChild(head);

          var listEl = document.createElement('div');
          listEl.className = 'bibi-sheet-list';
          listEl.setAttribute('role', 'menu');

          function closeSheet(restoreFocus) {
            document.removeEventListener('keydown', onSheetKey, true);
            if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
            activeSheetClose = null;
            if (restoreFocus !== false && opener && typeof opener.focus === 'function') {
              try { opener.focus(); } catch (e) {}
            }
          }
          activeSheetClose = closeSheet;

          function addAction(icon, label, opts) {
            opts = opts || {};
            var el = document.createElement(opts.href ? 'a' : 'button');
            el.className = 'bibi-sheet-item' + (opts.cls ? ' ' + opts.cls : '');
            el.setAttribute('role', 'menuitem');
            if (opts.href) {
              el.href = opts.href;
              if (opts.download) el.setAttribute('download', opts.download);
              el.addEventListener('click', function () { closeSheet(false); });
            } else {
              el.type = 'button';
              el.addEventListener('click', function () {
                closeSheet(opts.restoreFocus !== false);
                if (typeof opts.onClick === 'function') opts.onClick();
              });
            }
            var ic = document.createElement('span');
            ic.className = 'bibi-sheet-icon';
            ic.setAttribute('aria-hidden', 'true');
            ic.textContent = icon;
            var tx = document.createElement('span');
            tx.textContent = label;
            el.appendChild(ic);
            el.appendChild(tx);
            listEl.appendChild(el);
            return el;
          }

          addAction('📖', t('openBook'), { href: '?book=' + encodeURIComponent(book.name) });

          if ('speechSynthesis' in window) {
            addAction('🔊', hasAudioPos ? t('resumeAudio') : t('listenBook'), {
              href: '?book=' + encodeURIComponent(book.name) + '&tts=full'
            });
          }

          if (isEpubFile && 'caches' in window) {
            var offLabel = isOffline
              ? t('offlineRemove')
              : t('offlineSave') + (book.size > 0 ? ' (' + formatBytes(book.size) + ')' : '');
            addAction(isOffline ? '✕' : '⬇', offLabel, {
              cls: isOffline ? '' : 'bibi-sheet-accent',
              onClick: function () { toggleBookOffline(book, null); }
            });
          }

          if (isEpubFile && allowDl) {
            addAction('💾', t('downloadEpub'), {
              href: bookFileUrl(book.name),
              download: book.name
            });
          }

          if (pct < 98) {
            addAction('✓', t('markRead'), {
              onClick: function () { setManualProgress(book.name, 100); }
            });
          }
          if (pct > 0) {
            addAction('↺', t('resetProgress'), {
              onClick: function () { setManualProgress(book.name, null); }
            });
          }

          if (isEpubFile && canManage && koboEnabled) {
            var isKobo = !!book.kobo;
            addAction(isKobo ? '✕' : '📲', isKobo ? t('koboRemove') : t('koboSend'), {
              cls: isKobo ? '' : 'bibi-sheet-accent',
              onClick: function () {
                runManageAction({ action: isKobo ? 'kobo_remove' : 'kobo_add', book: book.name }, function (res) {
                  book.kobo = !!(res && res.kobo);
                  showLibToast(book.kobo ? t('koboAdded') : t('koboRemoved'));
                  render();
                });
              }
            });
            addAction('?', t('koboHelp'), {
              restoreFocus: false,
              onClick: showKoboHelpDialog
            });
          }

          if (isEpubFile && canManage) {
            addAction('✨', t('xrayAnalyze'), {
              restoreFocus: false,
              onClick: function () {
                withUploadToken(function (token) {
                  postAuthedJson('xray.php?action=generate&book=' + encodeURIComponent(book.name), token, { book: book.name })
                    .then(function (res) {
                      if (!res || !res.ok) {
                        showAccessibleDialog({ title: t('xrayMenu'), message: (res && res.error) || 'Error', showCancel: false });
                        return;
                      }
                      if (res.mode === 'step') {
                        var runStep = function () {
                          postAuthedJson('xray.php?action=step&book=' + encodeURIComponent(book.name), token, { book: book.name })
                            .then(function (sr) {
                              if (!sr || !sr.ok) { showLibToast((sr && sr.error) || 'Error'); return; }
                              if (status) status.textContent = t('xrayAnalyzing').replace('{done}', String(sr.processed_chapters)).replace('{total}', String(sr.total_chapters));
                              if (sr.status === 'processing') setTimeout(runStep, 150);
                              else showLibToast(t('xrayMenu') + ' : OK');
                            }).catch(function () {});
                        };
                        runStep();
                      } else {
                        showLibToast(t('xrayAnalyzing').replace('{done}', String(res.processed_chapters || 0)).replace('{total}', String(res.total_chapters || '?')));
                      }
                    });
                });
              }
            });
            addAction('✎', t('manageBook'), {
              restoreFocus: false,
              onClick: function () { showManageBookDialog(book); }
            });
          }

          sheet.appendChild(listEl);

          var cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'bibi-sheet-cancel';
          cancelBtn.textContent = t('cancel');
          cancelBtn.addEventListener('click', function () { closeSheet(true); });
          sheet.appendChild(cancelBtn);

          // Desktop pointer anchor vs mobile bottom-sheet
          if (coords && window.innerWidth > 640) {
            backdrop.classList.add('anchored');
            sheet.style.left = '0px';
            sheet.style.top = '0px';
            backdrop.appendChild(sheet);
            document.body.appendChild(backdrop);
            var rect = sheet.getBoundingClientRect();
            var x = Math.max(12, Math.min(window.innerWidth - rect.width - 12, coords.x));
            var y = Math.max(12, Math.min(window.innerHeight - rect.height - 12, coords.y));
            sheet.style.left = Math.round(x) + 'px';
            sheet.style.top = Math.round(y) + 'px';
          } else {
            backdrop.appendChild(sheet);
            document.body.appendChild(backdrop);
          }

          function onSheetKey(e) {
            if (e.key === 'Escape') {
              e.preventDefault();
              closeSheet(true);
            } else if (e.key === 'Tab') {
              var focusables = sheet.querySelectorAll('a[href], button');
              if (focusables.length) {
                var first = focusables[0], last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
              }
            }
          }
          document.addEventListener('keydown', onSheetKey, true);
          backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeSheet(true); });
          var firstItem = listEl.querySelector('[role="menuitem"]');
          if (firstItem) firstItem.focus();
        }

        function render() {
          var q = (searchInput.value || '').toLowerCase();
          var list = books.filter(function (b) {
            if (statusFilter === 'offline') {
              if (!offlineSet[b.name]) return false;
            } else if (statusFilter !== 'all' && bookReadingStatus(getBookProgress(b.name)) !== statusFilter) {
              return false;
            }
            var ti = displayTitle(b).toLowerCase();
            var a = displayAuthor(b).toLowerCase();
            return b.name.toLowerCase().indexOf(q) !== -1 || ti.indexOf(q) !== -1 || a.indexOf(q) !== -1;
          });
          list.sort(function (a, b) {
            if (sortMode === 'date') return b.mtime - a.mtime;
            return displayTitle(a).localeCompare(displayTitle(b), getLang(), { numeric: true, sensitivity: 'base' });
          });
          status.textContent = list.length + ' ' + (list.length > 1 ? t('bookMany') : t('bookOne'));
          grid.textContent = '';
          list.forEach(function (b) {
            var ti = displayTitle(b);
            var a = displayAuthor(b);
            var pct = getBookProgress(b.name);
            var isOffline = !!offlineSet[b.name];

            var card = document.createElement('div');
            card.className = 'bibi-lib-card';
            card.style.backgroundColor = spineColor(b.name);

            var link = document.createElement('a');
            link.className = 'bibi-lib-card-link';
            link.href = '?book=' + encodeURIComponent(b.name);
            link.title = ti + (a ? ' — ' + a : '') + (pct > 0 ? ' (' + pct + '%)' : '') + (b.kobo ? ' · ' + t('koboBadge') : '');

            if (isSafeCoverPath(b.cover)) {
              var img = document.createElement('img');
              img.className = 'bibi-lib-cover';
              img.loading = 'lazy';
              img.alt = '';
              img.src = b.cover;
              link.appendChild(img);
            } else {
              var fb = document.createElement('div');
              fb.className = 'bibi-lib-cover-fallback';
              fb.textContent = ti;
              link.appendChild(fb);
            }

            var info = document.createElement('div');
            info.className = 'bibi-lib-overlay-info';
            var titleEl = document.createElement('div');
            titleEl.className = 'bibi-lib-book-title';
            titleEl.textContent = ti;
            info.appendChild(titleEl);
            if (a) {
              var authorEl = document.createElement('div');
              authorEl.className = 'bibi-lib-book-author';
              authorEl.textContent = a;
              info.appendChild(authorEl);
            }
            link.appendChild(info);
            card.appendChild(link);

            if (isOffline) {
              var offBadge = document.createElement('span');
              offBadge.className = 'bibi-offline-badge';
              offBadge.setAttribute('role', 'img');
              offBadge.textContent = '✓';
              offBadge.setAttribute('aria-label', t('offlineBadge'));
              offBadge.title = t('offlineBadge');
              card.appendChild(offBadge);
            }

            if (b.kobo) {
              var koboBadge = document.createElement('span');
              koboBadge.className = 'bibi-kobo-badge';
              koboBadge.setAttribute('role', 'img');
              koboBadge.textContent = 'K';
              koboBadge.setAttribute('aria-label', t('koboBadge'));
              koboBadge.title = t('koboBadge');
              card.appendChild(koboBadge);
            }

            if (!isStandalone) {
              var menuBtn = document.createElement('button');
              menuBtn.type = 'button';
              menuBtn.className = 'bibi-card-action-btn bibi-card-menu-btn';
              menuBtn.textContent = '⋮';
              menuBtn.setAttribute('aria-haspopup', 'dialog');
              menuBtn.setAttribute('aria-label', t('bookActions') + ' — ' + ti);
              menuBtn.title = t('bookActions');
              menuBtn.addEventListener('click', function (ev) {
                ev.stopPropagation();
                var r = menuBtn.getBoundingClientRect();
                openBookActionSheet(b, menuBtn, { x: r.right - 260, y: r.bottom + 6 });
              });
              card.appendChild(menuBtn);
            }

            // Replace browser default context menu on book cards (desktop right-click & scroll-safe mobile long-press)
            var lpTimer = null;
            var lpStart = null;
            var lpScrollTop = 0;
            var lpScrollLeft = 0;
            var lpMoved = false;
            var lpUntil = 0;
            var cancelLp = function () {
              if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
              lpMoved = true;
              if (activeLpCancel === cancelLp) activeLpCancel = null;
            };
            card.addEventListener('contextmenu', function (ev) {
              if (ev.shiftKey) return;
              ev.preventDefault();
              // On touch screens, never let the browser's synthetic contextmenu open the sheet
              // (scroll-safe touchstart/lpTimer owns touch long-press exclusively).
              if (ev.pointerType === 'touch' || (Date.now() - lastTouchTs) < 1200) return;
              openBookActionSheet(b, link, ev.clientX || ev.clientY ? { x: ev.clientX, y: ev.clientY } : null);
            });
            link.addEventListener('touchstart', function (ev) {
              lastTouchTs = Date.now();
              if (!ev.touches || ev.touches.length !== 1) { cancelLp(); return; }
              // Do not arm long-press while or right after scrolling (e.g. tapping to stop momentum scroll).
              if (Date.now() - lastLibScrollTs < 300) { cancelLp(); return; }
              if (activeLpCancel && activeLpCancel !== cancelLp) activeLpCancel();
              lpStart = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
              lpScrollTop = overlay.scrollTop;
              lpScrollLeft = overlay.scrollLeft;
              lpMoved = false;
              clearTimeout(lpTimer);
              activeLpCancel = cancelLp;
              lpTimer = setTimeout(function () {
                lpTimer = null;
                if (activeLpCancel === cancelLp) activeLpCancel = null;
                if (lpMoved) return;
                if (Math.abs(overlay.scrollTop - lpScrollTop) > 2 || Math.abs(overlay.scrollLeft - lpScrollLeft) > 2) return;
                if (Date.now() - lastLibScrollTs < 350) return;
                if (document.querySelector('.bibi-sheet-backdrop')) return;
                lpUntil = Date.now() + 800;
                if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
                openBookActionSheet(b, link, null);
              }, 600);
            }, { passive: true });
            link.addEventListener('touchmove', function (ev) {
              lastTouchTs = Date.now();
              if (!lpTimer || !lpStart || !ev.touches || ev.touches.length !== 1) { cancelLp(); return; }
              var dx = ev.touches[0].clientX - lpStart.x;
              var dy = ev.touches[0].clientY - lpStart.y;
              if (dx * dx + dy * dy > 36 || Math.abs(overlay.scrollTop - lpScrollTop) > 2 || Math.abs(overlay.scrollLeft - lpScrollLeft) > 2) {
                cancelLp();
              }
            }, { passive: true });
            link.addEventListener('touchend', function () {
              lastTouchTs = Date.now();
              cancelLp();
            }, { passive: true });
            link.addEventListener('touchcancel', function () {
              lastTouchTs = Date.now();
              cancelLp();
            }, { passive: true });
            link.addEventListener('click', function (ev) {
              if (Date.now() < lpUntil) {
                ev.preventDefault();
                ev.stopPropagation();
              }
            });

            if (pct > 0) {
              var barWrap = document.createElement('div');
              barWrap.className = 'bibi-card-progress';
              barWrap.setAttribute('aria-hidden', 'true');
              var barFill = document.createElement('div');
              barFill.className = 'bibi-card-progress-fill';
              barFill.style.width = pct + '%';
              barWrap.appendChild(barFill);
              card.appendChild(barWrap);
            }
            grid.appendChild(card);
          });
        }

        sortBtnEl.addEventListener('click', function () {
          sortMode = sortMode === 'name' ? 'date' : 'name';
          var lbl = sortMode === 'name' ? t('sortName') : t('sortDate');
          sortBtnEl.setAttribute('aria-label', lbl);
          sortBtnEl.title = lbl;
          sortBtnEl.classList.toggle('active', sortMode === 'date');
          showLibToast(lbl);
          render();
        });
        searchInput.addEventListener('input', function () {
          searchToggleBtn.classList.toggle('active', !!searchInput.value.trim());
          render();
        });
        render();
        refreshOfflineSet().then(render);
      })
      .catch(function () {
        document.getElementById('bibi-lib-status').textContent = t('unavailable');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    addSkipLink();
    initReaderTools();
    initLibrary();
    titleBookFrames();
    document.addEventListener('bibi:created-menu', translateBibiMenus);
    document.addEventListener('bibi:opened', function () {
      translateBibiMenus();
      titleBookFrames();
    });
    setTimeout(translateBibiMenus, 600);
    setTimeout(translateBibiMenus, 1800);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
