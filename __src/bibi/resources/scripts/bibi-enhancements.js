import I18N from '../locales/translations.json';

(function () {
  var THEME_KEY = 'bibi-theme';
  var LANG_KEY = 'bibi-lang';
  var COLS_KEY = 'bibi-cols';
  var FONT_KEY = 'bibi-font';
  var CALM_KEY = 'bibi-calm';
  var LAST_BOOK_KEY = 'bibi-last-book';
  var UPLOAD_TOKEN_SESSION_KEY = 'bibi-upload-token';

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
  var THEMES = ['auto', 'light', 'sepia', 'dark'];
  var SPINES = ['#7b3426', '#284f44', '#314b6e', '#6e4e24', '#504066', '#3d483a'];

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

  function resolveTheme(mode) {
    if (mode === 'auto' || !mode) {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return mode;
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

    function close(result) {
      document.removeEventListener('keydown', onKeyDown, true);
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

  function applyIframeStyles(iframe, resolved) {
    try {
      var doc = iframe.contentDocument;
      if (!doc || !doc.head) return;
      var id = 'bibi-injected-theme';
      var st = doc.getElementById(id);
      if (!st) {
        st = doc.createElement('style');
        st.id = id;
        doc.head.appendChild(st);
      }
      var baseFix = 'img{max-width:100% !important;height:auto !important;object-fit:contain;} math{font-family:math,"STIX Two Math","Cambria Math",serif;} msub,msup,msubsup{font-size:inherit;vertical-align:baseline;} ';
      if (isProtected()) {
        baseFix += 'html,body,*{user-select:none !important;-webkit-user-select:none !important;} ';
      } else {
        baseFix += 'html,body,p,span,div,h1,h2,h3,h4,h5,h6,li,blockquote,em,strong,a{user-select:text !important;-webkit-user-select:text !important;-webkit-touch-callout:default !important;} ';
      }
      if (getPref(COLS_KEY, 'bibi_cols', '1') === '2' && window.innerWidth >= 900) {
        baseFix += 'body{column-count:2;column-gap:2.5em;} ';
      }
      if (getPref(FONT_KEY, 'bibi_font', 'book') === 'accessible') {
        if (!doc.getElementById('bibi-atkinson-font')) {
          var fl = doc.createElement('link');
          fl.id = 'bibi-atkinson-font';
          fl.rel = 'stylesheet';
          fl.href = new URL('resources/fonts/atkinson-hyperlegible.css', window.location.href).href;
          doc.head.appendChild(fl);
        }
        baseFix += 'body,p,li,blockquote,dd,dt,td,th,a,h1,h2,h3,h4,h5,h6{font-family:"Atkinson Hyperlegible","Verdana","Tahoma",sans-serif !important;line-height:1.65 !important;letter-spacing:0.02em !important;word-spacing:0.06em !important;} code,pre,kbd,samp{font-family:ui-monospace,SFMono-Regular,Consolas,monospace !important;letter-spacing:normal !important;word-spacing:normal !important;} ';
      }
      if (resolved === 'dark') {
        st.textContent = baseFix + 'html,body{background:#161513 !important;color:#e6dfd3 !important;} a{color:#c97b63 !important;} img,svg{opacity:0.92;}';
      } else if (resolved === 'sepia') {
        st.textContent = baseFix + 'html,body{background:#efe5cf !important;color:#382a1a !important;} a{color:#7c4a15 !important;}';
      } else {
        st.textContent = baseFix;
      }
    } catch (e) {}
  }

  function updateThemeButtons(mode) {
    var dict = I18N[getLang()] || I18N.fr;
    var label = dict.themePrefix + (dict.themes[mode] || dict.themes.auto);
    var fab = document.getElementById('bibi-theme-fab');
    if (fab) { fab.textContent = label; fab.setAttribute('aria-label', label); fab.title = label; }
    var libBtn = document.getElementById('bibi-lib-theme-btn');
    if (libBtn) { libBtn.textContent = label; libBtn.setAttribute('aria-label', label); libBtn.title = label; }
  }

  function cycleTheme() {
    var cur = getPref(THEME_KEY, 'bibi_theme', 'auto');
    var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    setPref(THEME_KEY, 'bibi_theme', next);
    applyTheme(next);
  }

  function applyTheme(mode) {
    var resolved = resolveTheme(mode);
    document.documentElement.setAttribute('data-bibi-theme', resolved);
    updateThemeButtons(mode);
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) applyIframeStyles(iframes[i], resolved);
  }

  function getIframeChapterKey(iframe) {
    if (!iframe) return '';
    if (iframe.dataset && iframe.dataset.bibiChapterKey) return iframe.dataset.bibiChapterKey;
    var key = iframe.getAttribute('name') || iframe.id || '';
    if (!key) {
      var all = document.querySelectorAll('iframe');
      for (var i = 0; i < all.length; i++) {
        if (all[i] === iframe) { key = 'frame-' + i; break; }
      }
    }
    if (iframe.dataset) iframe.dataset.bibiChapterKey = key;
    return key;
  }

  function hlStorageKey() { return 'bibi-highlights:' + getBookId(); }
  function loadHighlights() {
    try { return JSON.parse(localStorage.getItem(hlStorageKey()) || '[]'); } catch (e) { return []; }
  }
  function saveHighlights(list) {
    try { localStorage.setItem(hlStorageKey(), JSON.stringify(list)); } catch (e) {}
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

  function hookIframe(iframe) {
    if (iframe.dataset.bibiEnhancedHooked) return;
    iframe.dataset.bibiEnhancedHooked = '1';
    var onLoad = function () {
      var resolved = resolveTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
      applyIframeStyles(iframe, resolved);
      try {
        var doc = iframe.contentDocument;
        if (!doc) return;
        if (doc.body && doc.body.textContent && doc.body.textContent.trim().length > 0) {
          hideOpenLoader();
        }
        window.dispatchEvent(new CustomEvent('bibi:before-chapter-display', { detail: { document: doc } }));
        applySavedHighlightsToDoc(doc, getIframeChapterKey(iframe));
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
    onLoad();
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
      var left = Math.max(10, Math.min(window.innerWidth - 230, fRect.left + rect.left));
      var top = fRect.top + rect.top - 44;
      if (isTouch || top < 12) {
        var below = fRect.top + rect.bottom + 12;
        if (below + 48 < window.innerHeight - 90) top = below;
      }
      top = Math.max(10, Math.min(window.innerHeight - 104, top));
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
    }

    // The book could not be opened (DRM, empty reading order, invalid file…): say why, instead of an endless spinner.
    document.addEventListener('bibi:x_x', function (e) {
      hideOpenLoader();
      var err = e && e.detail;
      var msg = String((err && err.message) || err || '').replace(/^(Error:\s*)+/, '');
      if (!msg || document.getElementById('bibi-open-error')) return;
      showAccessibleDialog({ title: t('bookOpenFailed'), message: msg, showCancel: false });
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

    var selModeFab = document.createElement('button');
    selModeFab.id = 'bibi-sel-mode-fab';
    selModeFab.className = 'bibi-search-btn';
    selModeFab.type = 'button';
    selModeFab.textContent = t('selMode');
    selModeFab.setAttribute('aria-label', t('selMode'));
    selModeFab.setAttribute('aria-pressed', 'false');
    selModeFab.title = t('selMode');
    selModeFab.addEventListener('click', function () {
      selectModeActive = !selectModeActive;
      selModeFab.classList.toggle('active', selectModeActive);
      selModeFab.setAttribute('aria-pressed', selectModeActive ? 'true' : 'false');
    });

    var fontFab = document.createElement('button');
    fontFab.id = 'bibi-font-fab';
    fontFab.className = 'bibi-search-btn';
    fontFab.type = 'button';
    var updateFontLabel = function () {
      var isAcc = getPref(FONT_KEY, 'bibi_font', 'book') === 'accessible';
      var lbl = isAcc ? t('fontAccessible') : t('fontBook');
      fontFab.textContent = lbl;
      fontFab.setAttribute('aria-label', lbl);
      fontFab.setAttribute('aria-pressed', isAcc ? 'true' : 'false');
      fontFab.title = lbl;
    };
    updateFontLabel();
    fontFab.addEventListener('click', function () {
      var next = getPref(FONT_KEY, 'bibi_font', 'book') === 'accessible' ? 'book' : 'accessible';
      setPref(FONT_KEY, 'bibi_font', next);
      updateFontLabel();
      applyTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
    });

    var calmFab = document.createElement('button');
    calmFab.id = 'bibi-calm-fab';
    calmFab.className = 'bibi-search-btn';
    calmFab.type = 'button';
    var updateCalmLabel = function () {
      var isCalm = document.documentElement.classList.contains('bibi-calm');
      var lbl = isCalm ? t('calmOff') : t('calmOn');
      calmFab.textContent = lbl;
      calmFab.setAttribute('aria-label', lbl);
      calmFab.setAttribute('aria-pressed', isCalm ? 'true' : 'false');
      calmFab.title = lbl;
    };
    updateCalmLabel();
    calmFab.addEventListener('click', function () {
      var isCalm = document.documentElement.classList.toggle('bibi-calm');
      setTimeout(reserveToolbarSpace, 50);
      setPref(CALM_KEY, 'bibi_calm', isCalm ? '1' : '0');
      updateCalmLabel();
    });

    var searchFab = document.createElement('button');
    searchFab.id = 'bibi-search-fab';
    searchFab.type = 'button';
    searchFab.textContent = t('search');
    searchFab.setAttribute('aria-label', t('search'));
    searchFab.setAttribute('aria-expanded', 'false');
    searchFab.setAttribute('aria-controls', 'bibi-search-bar');
    searchFab.title = t('search');

    var notesFab = document.createElement('button');
    notesFab.id = 'bibi-notes-fab';
    notesFab.className = 'bibi-search-btn';
    notesFab.type = 'button';
    notesFab.textContent = t('notes');
    notesFab.setAttribute('aria-label', t('notes'));
    notesFab.setAttribute('aria-expanded', 'false');
    notesFab.setAttribute('aria-controls', 'bibi-notes-panel');
    notesFab.title = t('notes');

    var colsFab = document.createElement('button');
    colsFab.id = 'bibi-cols-fab';
    colsFab.className = 'bibi-search-btn';
    colsFab.type = 'button';
    var is2Col = getPref(COLS_KEY, 'bibi_cols', '1') === '2';
    colsFab.textContent = is2Col ? t('cols2') : t('cols1');
    colsFab.setAttribute('aria-label', colsFab.textContent);
    colsFab.setAttribute('aria-pressed', is2Col ? 'true' : 'false');
    colsFab.title = colsFab.textContent;
    colsFab.addEventListener('click', function () {
      var next = getPref(COLS_KEY, 'bibi_cols', '1') === '2' ? '1' : '2';
      setPref(COLS_KEY, 'bibi_cols', next);
      var lbl = next === '2' ? t('cols2') : t('cols1');
      colsFab.textContent = lbl;
      colsFab.setAttribute('aria-label', lbl);
      colsFab.setAttribute('aria-pressed', next === '2' ? 'true' : 'false');
      colsFab.title = lbl;
      applyTheme(getPref(THEME_KEY, 'bibi_theme', 'auto'));
    });

    var fab = document.createElement('button');
    fab.id = 'bibi-theme-fab';
    fab.type = 'button';
    fab.addEventListener('click', cycleTheme);

    // Read aloud: the module (bibi-tts.js) is only downloaded on the first tap.
    var ttsFab = null;
    if ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') {
      ttsFab = document.createElement('button');
      ttsFab.id = 'bibi-tts-fab';
      ttsFab.className = 'bibi-search-btn';
      ttsFab.type = 'button';
      ttsFab.textContent = '🔊 ' + t('readAloud');
      ttsFab.setAttribute('aria-label', t('readAloud'));
      ttsFab.setAttribute('aria-pressed', 'false');
      ttsFab.title = t('readAloud');
      var ttsLoading = null;
      var loadTts = function () {
        if (window.BibiTTS) return Promise.resolve();
        if (ttsLoading) return ttsLoading;
        ttsLoading = new Promise(function (resolve, reject) {
          var sc = document.createElement('script');
          // The build hash changes on every build, so a new module is never served from an old cache.
          sc.src = 'resources/scripts/bibi-tts.js?v=' + (typeof __webpack_hash__ !== 'undefined' ? __webpack_hash__ : '1');
          sc.onload = function () { window.BibiTTS ? resolve() : reject(); };
          sc.onerror = function () { ttsLoading = null; reject(); };
          document.head.appendChild(sc);
        });
        return ttsLoading;
      };
      ttsFab.addEventListener('click', function () {
        if (window.BibiTTS && window.BibiTTS.isOpen()) { window.BibiTTS.close(); return; }
        ttsFab.setAttribute('aria-busy', 'true');
        loadTts().then(function () {
          ttsFab.setAttribute('aria-pressed', 'true');
          return window.BibiTTS.open({
            uiLang: getLang(),
            showDialog: showAccessibleDialog,
            onClose: function () { ttsFab.setAttribute('aria-pressed', 'false'); ttsFab.focus(); }
          });
        }).catch(function () {
          showAccessibleDialog({ title: t('readAloud'), message: t('readAloudUnavailable'), showCancel: false });
        }).then(function () { ttsFab.removeAttribute('aria-busy'); });
      });
    }

    tools.appendChild(storeFab);
    if (ttsFab) tools.appendChild(ttsFab);
    tools.appendChild(searchFab);
    tools.appendChild(notesFab);
    tools.appendChild(selModeFab);
    tools.appendChild(fontFab);
    tools.appendChild(colsFab);
    tools.appendChild(fab);
    tools.appendChild(calmFab);
    document.body.appendChild(tools);

    // The toolbar floats over the bottom of the page: keep the text above it, so no line is hidden behind the buttons.
    var relayouts = 0;
    function reserveToolbarSpace() {
      var main = document.getElementById('bibi-main');
      if (!window.S || !main || !tools.isConnected) return;
      var r = tools.getBoundingClientRect();
      var need = !r.height ? 24 : Math.ceil(main.getBoundingClientRect().bottom - r.top + 8);
      need = Math.max(24, Math.min(need, 220));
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
      if (restoreFocus) notesFab.focus();
    }

    function exportHighlights(format) {
      var list = loadHighlights();
      if (!list.length) return;
      var bookId = getBookId();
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

    var searchController = initBookSearch(searchFab, function () { closeNotesPanel(false); });

    notesFab.addEventListener('click', function () {
      var willOpen = !notesPanel.classList.contains('open');
      if (willOpen && searchController) searchController.close(false);
      notesPanel.classList.toggle('open', willOpen);
      notesFab.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) renderNotes();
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

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (pop.classList.contains('open')) {
        pop.classList.remove('open');
        activeSel = null;
      } else if (notesPanel.classList.contains('open')) {
        closeNotesPanel(true);
      } else if (searchController && searchController.isOpen()) {
        searchController.close(true);
      }
    });

    var initialFrames = document.querySelectorAll('iframe');
    for (var f = 0; f < initialFrames.length; f++) hookIframe(initialFrames[f]);

    var obs = new MutationObserver(function (mutations) {
      for (var m = 0; m < mutations.length; m++) {
        var added = mutations[m].addedNodes;
        for (var a = 0; a < added.length; a++) {
          var node = added[a];
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'IFRAME') {
            hookIframe(node);
          } else if (node.querySelectorAll) {
            var nested = node.querySelectorAll('iframe');
            for (var n = 0; n < nested.length; n++) hookIframe(nested[n]);
          }
        }
      }
    });
    var obsTarget = document.getElementById('bibi-main') || document.body;
    obs.observe(obsTarget, { childList: true, subtree: true });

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

    function runSearch() {
      clearHits();
      var q = (input.value || '').trim().toLowerCase();
      if (!q) return;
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

    searchFab.addEventListener('click', function () {
      var willOpen = !bar.classList.contains('open');
      if (willOpen && typeof onBeforeOpen === 'function') onBeforeOpen();
      bar.classList.toggle('open', willOpen);
      searchFab.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) input.focus();
      else clearHits();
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
      return;
    }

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
          if (el.id === 'bibi-library-overlay' || el.id === 'bibi-install-banner' || el.classList.contains('bibi-modal-backdrop') || el.tagName === 'SCRIPT') continue;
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
      setBackgroundInert(false);
      document.documentElement.classList.remove('bibi-lib-open');
      for (var i = 0; i < hiddenH1s.length; i++) {
        hiddenH1s[i].removeAttribute('aria-hidden');
      }
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (fab) fab.style.display = '';
    }

    var overlay = document.createElement('div');
    overlay.id = 'bibi-library-overlay';
    overlay.dir = getLangMeta().dir;
    overlay.innerHTML =
      '<div class="bibi-lib-wrap">' +
        '<header class="bibi-lib-head" role="banner">' +
          '<div>' +
            '<h1 class="bibi-lib-title"></h1>' +
            '<div id="bibi-lib-status" class="bibi-lib-sub" aria-live="polite"></div>' +
          '</div>' +
          '<nav class="bibi-lib-controls">' +
            '<input id="bibi-lib-search" class="bibi-lib-search" type="search" />' +
            '<button id="bibi-lib-sort" class="bibi-lib-btn" type="button"></button>' +
            '<button id="bibi-lib-theme-btn" class="bibi-lib-btn" type="button"></button>' +
            '<select id="bibi-lib-lang-select" class="bibi-lib-btn"></select>' +
            '<button id="bibi-install-btn" class="bibi-lib-btn" type="button" style="display:none"></button>' +
            '<button id="bibi-local-btn" class="bibi-lib-btn" type="button"></button>' +
            '<input id="bibi-local-epub" type="file" accept=".epub,application/epub+zip" style="display:none" tabindex="-1" aria-hidden="true" />' +
          '</nav>' +
        '</header>' +
        '<main role="main">' +
          '<div id="bibi-lib-resume-slot"></div>' +
          '<div id="bibi-lib-grid" class="bibi-lib-grid"></div>' +
        '</main>' +
      '</div>';
    document.body.appendChild(overlay);
    setBackgroundInert(true);

    overlay.querySelector('.bibi-lib-title').textContent = t('libTitle');
    overlay.querySelector('#bibi-lib-status').textContent = t('loading');
    overlay.querySelector('.bibi-lib-controls').setAttribute('aria-label', t('libTitle'));

    var searchInput = document.getElementById('bibi-lib-search');
    searchInput.placeholder = t('searchPlaceholder');
    searchInput.setAttribute('aria-label', t('searchPlaceholder'));

    var sortBtnEl = document.getElementById('bibi-lib-sort');
    sortBtnEl.textContent = t('sortName');
    sortBtnEl.setAttribute('aria-label', t('sortName'));

    var langSelect = document.getElementById('bibi-lib-lang-select');
    langSelect.setAttribute('aria-label', t('langLabel'));
    langSelect.title = t('langLabel');
    var currentLang = getLang();
    getLanguages().forEach(function (entry) {
      var opt = document.createElement('option');
      opt.value = entry.code;
      opt.textContent = entry.name;
      if (entry.code === currentLang) opt.selected = true;
      langSelect.appendChild(opt);
    });

    var installBtn = document.getElementById('bibi-install-btn');
    installBtn.textContent = t('installApp');
    installBtn.setAttribute('aria-label', t('installApp'));

    var localBtn = document.getElementById('bibi-local-btn');
    localBtn.textContent = t('addBook');
    var fileInput = document.getElementById('bibi-local-epub');
    localBtn.addEventListener('click', function () { fileInput.click(); });

    document.getElementById('bibi-lib-theme-btn').addEventListener('click', cycleTheme);
    updateThemeButtons(getPref(THEME_KEY, 'bibi_theme', 'auto'));

    langSelect.addEventListener('change', function () {
      var next = this.value;
      if (I18N[next]) {
        setPref(LANG_KEY, 'bibi_lang', next);
        window.location.reload();
      }
    });

    // ---- App install: toolbar button + mobile pop-up ----------------------------------------
    // Chrome/Edge (Android): the beforeinstallprompt event is kept so the install can be offered
    // from our own pop-up and button. iOS has no such event: the pop-up explains Share > Home Screen.
    var deferredPrompt = null;
    var INSTALL_DISMISS_KEY = 'bibi-install-dismissed';
    var INSTALL_SNOOZE_DAYS = 30;
    var isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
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

    function uploadSanitizedEpub(file, token) {
      if (isTooLargeForUpload(file)) return;
      var status = document.getElementById('bibi-lib-status');
      if (status) status.textContent = t('importingClean');
      var fd = new FormData();
      fd.append('epub', file);
      // The CSRF token (and its session cookie) is only asked for now, when importing:
      // simply browsing the library sets no cookie.
      (csrfToken ? Promise.resolve() : fetch('bookshelf.php?csrf=1', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && typeof d.csrfToken === 'string') csrfToken = d.csrfToken; })
        .catch(function () {})
      ).then(function () { return fetch('sanitize-epub.php', {
        method: 'POST',
        headers: {
          'X-Bibi-Token': token,
          'X-CSRF-Token': csrfToken
        },
        body: fd
      }); })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false, error: (r.ok ? 'Unexpected server answer' : 'Server error') + ' (HTTP ' + r.status + ')' }; });
        })
        .then(function (res) {
          if (res && res.ok && res.book) {
            try { sessionStorage.setItem(UPLOAD_TOKEN_SESSION_KEY, token); } catch (e) {}
            var saved = res.originalSize > 0 ? Math.round((1 - res.compressedSize / res.originalSize) * 100) : 0;
            if (status) status.textContent = t('importedOk') + ' (' + res.book + (saved > 0 ? ', -' + saved + '%' : '') + ')';
            window.location.href = '?book=' + encodeURIComponent(res.book);
          } else {
            if (res && res.error === 'Unauthorized') {
              try { sessionStorage.removeItem(UPLOAD_TOKEN_SESSION_KEY); } catch (e) {}
            }
            // Session expired: ask for a new CSRF token on the next try instead of resending the dead one.
            if (res && res.error === 'Invalid CSRF token') csrfToken = '';
            if (status) status.textContent = t('importFailed') + ' ' + ((res && res.error) || 'Error');
          }
        })
        .catch(function (err) {
          if (status) status.textContent = t('importFailed') + ' ' + (err && err.message ? err.message : 'Network error');
        });
    }

    function addToLibrary(file) {
      var savedToken = '';
      try { savedToken = sessionStorage.getItem(UPLOAD_TOKEN_SESSION_KEY) || ''; } catch (e) {}
      if (savedToken) {
        uploadSanitizedEpub(file, savedToken);
      } else {
        showAccessibleDialog({
          title: t('importTokenTitle'),
          message: t('importTokenPrompt'),
          input: true,
          inputType: 'password',
          onClose: function (val) {
            if (val && val.trim()) uploadSanitizedEpub(file, val.trim());
          }
        });
      }
    }

    // "Ajouter un livre": add it to the online library (cleaned by sanitize-epub.php, token needed) or
    // just read it on this device. Without server import (offline, no token configured) it opens directly.
    fileInput.addEventListener('change', function () {
      if (!this.files || !this.files[0]) return;
      var file = this.files[0];
      this.value = '';
      if (!canAddToLibrary()) { readWithoutAdding(file); return; }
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

    fetch('bookshelf.php')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (data && typeof data.csrfToken === 'string') csrfToken = data.csrfToken;
        serverUploadEnabled = !!(data && data.uploadEnabled === true);

        var books = (data && data.books) || [];
        var status = document.getElementById('bibi-lib-status');
        var grid = document.getElementById('bibi-lib-grid');
        var sortMode = 'name';

        var lastBook = getPref(LAST_BOOK_KEY, 'bibi_last_book', '');
        if (lastBook && books.some(function (b) { return b.name === lastBook; })) {
          var slot = document.getElementById('bibi-lib-resume-slot');
          var matched = books.filter(function (b) { return b.name === lastBook; })[0];
          var resumeWrap = document.createElement('div');
          resumeWrap.className = 'bibi-lib-resume';
          var resumeSpan = document.createElement('span');
          resumeSpan.appendChild(document.createTextNode(t('resume') + ' '));
          var resumeStrong = document.createElement('strong');
          var progSuffix = '';
          try {
            var pRaw = '';
            try { pRaw = localStorage.getItem('bibi-progress:' + lastBook) || ''; } catch (e) {}
            if (!pRaw) {
              var ck = getCookie('bibi_progress_last') || '';
              var bar = ck.indexOf('|');
              if (bar > 0 && ck.slice(0, bar) === bookSlug(lastBook)) pRaw = ck.slice(bar + 1);
            }
            if (pRaw) {
              var pObj = JSON.parse(pRaw);
              if (pObj && pObj.pct > 0) progSuffix = ' (' + pObj.pct + '%)';
            }
          } catch (e) {}
          resumeStrong.textContent = displayTitle(matched) + progSuffix;
          resumeSpan.appendChild(resumeStrong);
          var resumeLink = document.createElement('a');
          resumeLink.className = 'bibi-lib-btn';
          resumeLink.href = '?book=' + encodeURIComponent(lastBook);
          resumeLink.textContent = t('resumeBtn');
          resumeWrap.appendChild(resumeSpan);
          resumeWrap.appendChild(resumeLink);
          slot.textContent = '';
          slot.appendChild(resumeWrap);
        }

        function render() {
          var q = (searchInput.value || '').toLowerCase();
          var list = books.filter(function (b) {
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
            var card = document.createElement('a');
            card.className = 'bibi-lib-card';
            card.href = '?book=' + encodeURIComponent(b.name);
            card.title = ti + (a ? ' — ' + a : '');
            card.style.backgroundColor = spineColor(b.name);
            var d = new Date(b.mtime * 1000).toLocaleDateString(getLangMeta().locale);

            if (isSafeCoverPath(b.cover)) {
              var img = document.createElement('img');
              img.className = 'bibi-lib-cover';
              img.loading = 'lazy';
              img.alt = '';
              img.src = b.cover;
              card.appendChild(img);
            } else {
              var fb = document.createElement('div');
              fb.className = 'bibi-lib-cover-fallback';
              fb.textContent = ti;
              card.appendChild(fb);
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
            var metaEl = document.createElement('div');
            metaEl.className = 'bibi-lib-book-meta';
            metaEl.textContent = (b.size > 0 ? formatBytes(b.size) + ' · ' : '') + d;
            info.appendChild(metaEl);
            card.appendChild(info);
            grid.appendChild(card);
          });
        }

        sortBtnEl.addEventListener('click', function () {
          sortMode = sortMode === 'name' ? 'date' : 'name';
          var lbl = sortMode === 'name' ? t('sortName') : t('sortDate');
          sortBtnEl.textContent = lbl;
          sortBtnEl.setAttribute('aria-label', lbl);
          render();
        });
        searchInput.addEventListener('input', render);
        render();
      })
      .catch(function () {
        document.getElementById('bibi-lib-status').textContent = t('unavailable');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    addSkipLink();
    if (window.MutationObserver) {
      var framesTimer = null;
      new MutationObserver(function () {
        clearTimeout(framesTimer);
        framesTimer = setTimeout(function () {
          titleBookFrames();
          // Bibi prepends its own elements to <body>: keep the skip link first in tab order.
          var skip = document.getElementById('bibi-skip-link');
          if (skip && document.body.firstElementChild !== skip) document.body.insertBefore(skip, document.body.firstChild);
        }, 100);
      }).observe(document.body, { childList: true, subtree: true });
    }
    initReaderTools();
    initLibrary();
    document.addEventListener('bibi:created-menu', translateBibiMenus);
    document.addEventListener('bibi:opened', translateBibiMenus);
    setTimeout(translateBibiMenus, 600);
    setTimeout(translateBibiMenus, 1800);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
