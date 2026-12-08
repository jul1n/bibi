(function () {
  var THEME_KEY = 'bibi-theme';
  var LANG_KEY = 'bibi-lang';
  var COLS_KEY = 'bibi-cols';
  var FONT_KEY = 'bibi-font';
  var CALM_KEY = 'bibi-calm';
  var LAST_BOOK_KEY = 'bibi-last-book';

  function setCookie(name, val, days) {
    try {
      var maxAge = (days || 365) * 86400;
      var sec = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = name + '=' + encodeURIComponent(val) + '; path=/; max-age=' + maxAge + '; SameSite=Lax' + sec;
    } catch (e) {}
  }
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

  var I18N = {
    fr: {
      libTitle: 'Bibliothèque',
      loading: 'Chargement du catalogue…',
      searchPlaceholder: 'Filtrer par titre ou auteur…',
      sortName: 'Tri : A–Z',
      sortDate: 'Tri : Récents',
      openLocal: 'Ouvrir un .epub',
      resume: 'Dernière lecture :',
      resumeBtn: 'Reprendre →',
      bookOne: 'ouvrage disponible',
      bookMany: 'ouvrages disponibles',
      unavailable: 'Catalogue indisponible. Ouvrez un fichier .epub local ou utilisez ?book=nom.epub.',
      themePrefix: 'Thème : ',
      themes: { auto: 'Auto', light: 'Clair', sepia: 'Sépia', dark: 'Sombre' },
      search: 'Rechercher',
      searchInBook: 'Rechercher dans le livre…',
      notes: 'Notes',
      noNotes: 'Aucun surlignage pour ce livre.',
      highlight: 'Surligner',
      addNote: '+ Note',
      notePrompt: 'Ajouter une note (optionnel) :',
      del: 'Supprimer',
      cols1: '1 col',
      cols2: '2 col',
      exportMd: 'Exporter .md',
      exportJson: 'Exporter .json',
      exportedOn: 'Exporté le',
      noteLabel: 'Note :',
      colorNames: { '#fef08a': 'Jaune', '#bbf7d0': 'Vert', '#bfdbfe': 'Bleu', '#fbcfe8': 'Rose' },
      storeBtn: '← Store',
      fontBook: 'Police : Livre',
      fontAccessible: 'Police : Lisible',
      calmOn: 'Vue calme',
      calmOff: 'Options',
      selMode: '🖍️ Sélection',
      openingBook: 'Ouverture du livre…',
      importClean: 'Importer (.epub)',
      importingClean: 'Nettoyage & compression…',
      importedOk: 'Livre nettoyé et importé',
      installApp: '📲 Installer',
      installIosHint: 'Sur iPhone/iPad : appuyez sur Partager puis « Sur l’écran d’accueil ».'
    },
    en: {
      libTitle: 'Library',
      loading: 'Loading catalog…',
      searchPlaceholder: 'Filter by title or author…',
      sortName: 'Sort: A–Z',
      sortDate: 'Sort: Recent',
      openLocal: 'Open local .epub',
      resume: 'Last read:',
      resumeBtn: 'Resume →',
      bookOne: 'book available',
      bookMany: 'books available',
      unavailable: 'Catalog unavailable. Open a local .epub or use ?book=file.epub.',
      themePrefix: 'Theme: ',
      themes: { auto: 'Auto', light: 'Light', sepia: 'Sepia', dark: 'Dark' },
      search: 'Search',
      searchInBook: 'Search inside book…',
      notes: 'Notes',
      noNotes: 'No highlights for this book yet.',
      highlight: 'Highlight',
      addNote: '+ Note',
      notePrompt: 'Add a note (optional):',
      del: 'Delete',
      cols1: '1 col',
      cols2: '2 cols',
      exportMd: 'Export .md',
      exportJson: 'Export .json',
      exportedOn: 'Exported on',
      noteLabel: 'Note:',
      colorNames: { '#fef08a': 'Yellow', '#bbf7d0': 'Green', '#bfdbfe': 'Blue', '#fbcfe8': 'Pink' },
      storeBtn: '← Library',
      fontBook: 'Font: Book',
      fontAccessible: 'Font: Readable',
      calmOn: 'Calm view',
      calmOff: 'Options',
      selMode: '🖍️ Select',
      openingBook: 'Opening book…',
      importClean: 'Import (.epub)',
      importingClean: 'Cleaning & compressing…',
      importedOk: 'Book cleaned & imported',
      installApp: '📲 Install App',
      installIosHint: 'On iPhone/iPad: tap Share then "Add to Home Screen".'
    }
  };

  function getLang() {
    var l = getPref(LANG_KEY, 'bibi_lang', '');
    if (l && I18N[l]) return l;
    return (navigator.language || '').toLowerCase().indexOf('fr') === 0 ? 'fr' : 'en';
  }
  function t(key) { return (I18N[getLang()] || I18N.fr)[key]; }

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
          fl.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400;1,700&display=swap';
          doc.head.appendChild(fl);
        }
        baseFix += 'html,body,p,span,div,li,blockquote,td,th,a,h1,h2,h3,h4{font-family:"Atkinson Hyperlegible","Verdana","Tahoma",sans-serif !important;line-height:1.65 !important;letter-spacing:0.02em !important;word-spacing:0.06em !important;} ';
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
    var cur = localStorage.getItem(THEME_KEY) || 'auto';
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

  function applySavedHighlightsToDoc(doc) {
    if (!doc || !doc.body) return;
    var list = loadHighlights();
    if (!list.length) return;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item.text || doc.querySelector('[data-bibi-hl-id="' + item.id + '"]')) continue;
      var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null, false);
      var allNodes = [];
      var fullText = '';
      var n;
      while ((n = walker.nextNode())) {
        allNodes.push({ node: n, start: fullText.length, end: fullText.length + n.nodeValue.length });
        fullText += n.nodeValue;
      }
      var idx = fullText.indexOf(item.text);
      if (idx === -1) {
        var snippet = item.text.slice(0, 48);
        idx = fullText.indexOf(snippet);
      }
      if (idx !== -1) {
        var targetEnd = idx + item.text.length;
        var range = doc.createRange();
        var started = false;
        for (var j = 0; j < allNodes.length; j++) {
          var seg = allNodes[j];
          if (!started && seg.end > idx) {
            range.setStart(seg.node, Math.max(0, idx - seg.start));
            started = true;
          }
          if (started && seg.end >= targetEnd) {
            range.setEnd(seg.node, Math.min(seg.node.nodeValue.length, targetEnd - seg.start));
            break;
          }
        }
        if (started) wrapRangeTextNodes(doc, range, item.id, item.color);
      }
    }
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
      var scrollTop = main ? main.scrollTop : 0;
      var scrollLeft = main ? main.scrollLeft : 0;
      if (!pct && main) {
        var maxY = Math.max(1, main.scrollHeight - main.clientHeight);
        var maxX = Math.max(1, main.scrollWidth - main.clientWidth);
        pct = Math.min(100, Math.round(Math.max(scrollTop / maxY, scrollLeft / maxX) * 100));
      }
      var payload = JSON.stringify({ pct: pct, y: Math.round(scrollTop), x: Math.round(scrollLeft), ts: Date.now() });
      setPref('bibi-progress:' + bookId, 'bibi_progress_' + bookSlug(bookId), payload);
    } catch (e) {}
  }

  var progressRestored = false;
  function restoreReadingProgress() {
    if (progressRestored) return;
    var bookId = getBookId();
    if (!bookId) return;
    try {
      var raw = getPref('bibi-progress:' + bookId, 'bibi_progress_' + bookSlug(bookId), '');
      if (!raw) return;
      var data = JSON.parse(raw);
      var main = document.getElementById('bibi-main');
      if (main && (data.y > 0 || data.x > 0)) {
        progressRestored = true;
        setTimeout(function () {
          if (data.y > 0) main.scrollTop = data.y;
          if (data.x > 0) main.scrollLeft = data.x;
        }, 350);
      }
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
          restoreReadingProgress();
        }
        window.dispatchEvent(new CustomEvent('bibi:before-chapter-display', { detail: { document: doc } }));
        applySavedHighlightsToDoc(doc);
        if (isProtected()) {
          doc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
          doc.addEventListener('copy', function (e) { e.preventDefault(); });
        } else {
          // Prevent Bibi FlickObserver from wiping active text selection or blocking handle drags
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
      activeSel = { doc: doc, sel: sel, range: sel.getRangeAt(0).cloneRange(), text: text };
    } catch (e) {
      pop.classList.remove('open');
    }
  }

  function initReaderTools() {
    var mode = getPref(THEME_KEY, 'bibi_theme', 'auto');
    applyTheme(mode);
    if (getPref(CALM_KEY, 'bibi_calm', '0') === '1') {
      document.documentElement.classList.add('bibi-calm');
    }

    if (getBookId() && !document.getElementById('bibi-open-loader')) {
      var loader = document.createElement('div');
      loader.id = 'bibi-open-loader';
      loader.innerHTML = '<div class="bibi-open-spinner"></div><span>' + t('openingBook') + '</span>';
      document.body.appendChild(loader);
      setTimeout(hideOpenLoader, 6000);
    }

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
    storeFab.addEventListener('click', function () {
      saveReadingProgress();
      window.location.href = window.location.pathname;
    });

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
      setPref(CALM_KEY, 'bibi_calm', isCalm ? '1' : '0');
      updateCalmLabel();
    });

    var searchFab = document.createElement('button');
    searchFab.id = 'bibi-search-fab';
    searchFab.type = 'button';
    searchFab.textContent = t('search');
    searchFab.setAttribute('aria-label', t('search'));
    searchFab.setAttribute('aria-expanded', 'false');
    searchFab.title = t('search');

    var notesFab = document.createElement('button');
    notesFab.id = 'bibi-notes-fab';
    notesFab.className = 'bibi-search-btn';
    notesFab.type = 'button';
    notesFab.textContent = t('notes');
    notesFab.setAttribute('aria-label', t('notes'));
    notesFab.setAttribute('aria-expanded', 'false');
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

    tools.appendChild(storeFab);
    tools.appendChild(searchFab);
    tools.appendChild(notesFab);
    tools.appendChild(selModeFab);
    tools.appendChild(fontFab);
    tools.appendChild(colsFab);
    tools.appendChild(fab);
    tools.appendChild(calmFab);
    document.body.appendChild(tools);
    updateThemeButtons(mode);

    // Selection popover for highlights/notes (#63)
    var pop = document.createElement('div');
    pop.id = 'bibi-sel-popover';
    pop.innerHTML =
      '<button type="button" class="bibi-hl-btn" data-color="#fef08a" title="Jaune" style="background:#fef08a;color:#111;">●</button>' +
      '<button type="button" class="bibi-hl-btn" data-color="#bbf7d0" title="Vert" style="background:#bbf7d0;color:#111;">●</button>' +
      '<button type="button" class="bibi-hl-btn" data-color="#bfdbfe" title="Bleu" style="background:#bfdbfe;color:#111;">●</button>' +
      '<button type="button" class="bibi-hl-btn" data-color="#fbcfe8" title="Rose" style="background:#fbcfe8;color:#111;">●</button>' +
      '<button type="button" class="bibi-hl-btn" data-color="#fef08a" data-note="1">' + t('addNote') + '</button>';
    stopAllBubbling(pop);
    document.body.appendChild(pop);

    // Notes panel (#63)
    var notesPanel = document.createElement('div');
    notesPanel.id = 'bibi-notes-panel';
    notesPanel.setAttribute('role', 'region');
    notesPanel.setAttribute('aria-label', t('notes'));
    stopAllBubbling(notesPanel);
    document.body.appendChild(notesPanel);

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
            var ts = /^hl-(\d+)$/.exec(item.id || '');
            return {
              id: item.id,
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
      notesPanel.innerHTML = '';
      if (!list.length) {
        notesPanel.textContent = t('noNotes');
        return;
      }
      var header = document.createElement('div');
      header.className = 'bibi-notes-header';
      var countEl = document.createElement('span');
      countEl.textContent = t('notes') + ' (' + list.length + ')';
      var btns = document.createElement('div');
      btns.className = 'bibi-notes-export-btns';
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
      header.appendChild(countEl);
      header.appendChild(btns);
      notesPanel.appendChild(header);
      list.forEach(function (item) {
        var row = document.createElement('div');
        row.className = 'bibi-note-item'; row.style.borderLeftColor = item.color || '#fef08a';
        row.innerHTML =
          '<div class="bibi-note-quote"></div>' +
          (item.note ? '<div class="bibi-note-text"></div>' : '') +
          '<div class="bibi-note-actions"><span></span><button type="button" class="bibi-hl-btn">' + t('del') + '</button></div>';
        row.querySelector('.bibi-note-quote').textContent = '« ' + item.text.slice(0, 120) + ' »';
        if (item.note) row.querySelector('.bibi-note-text').textContent = item.note;
        row.querySelector('.bibi-note-quote').addEventListener('click', function () {
          var iframes = document.querySelectorAll('iframe');
          for (var i = 0; i < iframes.length; i++) {
            try {
              var el = iframes[i].contentDocument.querySelector('[data-bibi-hl-id="' + item.id + '"]');
              if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); break; }
            } catch (e) {}
          }
        });
        row.querySelector('button').addEventListener('click', function () {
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
        notesPanel.appendChild(row);
      });
    }

    notesFab.addEventListener('click', function () {
      var open = notesPanel.classList.toggle('open');
      notesFab.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) renderNotes();
    });

    pop.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); });
    pop.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
    pop.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn || !activeSel) return;
      var color = btn.getAttribute('data-color') || '#fef08a';
      var note = btn.getAttribute('data-note') ? (window.prompt(t('notePrompt')) || '') : '';
      var id = 'hl-' + Date.now();
      var list = loadHighlights();
      list.push({ id: id, text: activeSel.text.slice(0, 300), color: color, note: note });
      saveHighlights(list);
      wrapRangeTextNodes(activeSel.doc, activeSel.range, id, color);
      try { activeSel.sel.removeAllRanges(); } catch (err) {}
      pop.classList.remove('open');
      if (notesPanel.classList.contains('open')) renderNotes();
    });

    initBookSearch(searchFab);

    var obs = new MutationObserver(function () {
      var iframes = document.querySelectorAll('iframe');
      for (var i = 0; i < iframes.length; i++) hookIframe(iframes[i]);
    });
    obs.observe(document.body, { childList: true, subtree: true });

    // Public JS API (#50/#51/#78/#101)
    window.BibiPlus = {
      nextPage: function () { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39 })); },
      prevPage: function () { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 37 })); },
      setTheme: function (m) { localStorage.setItem(THEME_KEY, m); applyTheme(m); },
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

  function initBookSearch(searchFab) {
    var bar = document.createElement('div');
    bar.id = 'bibi-search-bar';
    bar.innerHTML =
      '<input id="bibi-search-input" type="search" aria-label="' + t('searchInBook') + '" placeholder="' + t('searchInBook') + '" />' +
      '<span id="bibi-search-count">0/0</span>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-prev">↑</button>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-next">↓</button>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-close">✕</button>';
    stopAllBubbling(bar);
    document.body.appendChild(bar);

    var input = document.getElementById('bibi-search-input');
    var countEl = document.getElementById('bibi-search-count');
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
              hits.push(mark);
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
      if (idx >= 0 && hits[idx]) hits[idx].style.outline = '';
      idx = (newIdx + hits.length) % hits.length;
      var el = hits[idx];
      el.style.outline = '2px solid #8b3a2b';
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); } catch (e) { el.scrollIntoView(); }
      countEl.textContent = (idx + 1) + '/' + hits.length;
    }

    searchFab.addEventListener('click', function () {
      var open = bar.classList.toggle('open');
      searchFab.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) input.focus();
      else clearHits();
    });
    document.getElementById('bibi-search-close').addEventListener('click', function () {
      bar.classList.remove('open');
      searchFab.setAttribute('aria-expanded', 'false');
      clearHits();
    });
    document.getElementById('bibi-search-next').addEventListener('click', function () { jump(idx + 1); });
    document.getElementById('bibi-search-prev').addEventListener('click', function () { jump(idx - 1); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (hits.length && input.dataset.lastQ === input.value) jump(e.shiftKey ? idx - 1 : idx + 1);
        else { input.dataset.lastQ = input.value; runSearch(); }
      }
    });
  }

  function formatBytes(b) {
    if (b > 1048576) return (b / 1048576).toFixed(1) + ' Mo';
    if (b > 1024) return Math.round(b / 1024) + ' Ko';
    return b + ' o';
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

  function initLibrary() {
    var bookParam = getBookId();
    if (bookParam) {
      setPref(LAST_BOOK_KEY, 'bibi_last_book', bookParam);
      return;
    }

    document.documentElement.classList.add('bibi-lib-open');
    var existingH1 = document.querySelectorAll('h1');
    for (var h = 0; h < existingH1.length; h++) existingH1[h].setAttribute('aria-hidden', 'true');

    var fab = document.getElementById('bibi-reader-tools');
    if (fab) fab.style.display = 'none';

    var overlay = document.createElement('div');
    overlay.id = 'bibi-library-overlay';
    overlay.innerHTML =
      '<div class="bibi-lib-wrap">' +
        '<header class="bibi-lib-head" role="banner">' +
          '<div>' +
            '<h1 class="bibi-lib-title">' + t('libTitle') + '</h1>' +
            '<div id="bibi-lib-status" class="bibi-lib-sub" aria-live="polite">' + t('loading') + '</div>' +
          '</div>' +
          '<nav class="bibi-lib-controls" aria-label="' + t('libTitle') + '">' +
            '<input id="bibi-lib-search" class="bibi-lib-search" type="search" aria-label="' + t('searchPlaceholder') + '" placeholder="' + t('searchPlaceholder') + '" />' +
            '<button id="bibi-lib-sort" class="bibi-lib-btn" type="button" aria-label="' + t('sortName') + '">' + t('sortName') + '</button>' +
            '<button id="bibi-lib-theme-btn" class="bibi-lib-btn" type="button"></button>' +
            '<button id="bibi-lib-lang-btn" class="bibi-lib-btn" type="button" aria-label="Language">' + getLang().toUpperCase() + '</button>' +
            '<button id="bibi-install-btn" class="bibi-lib-btn" type="button" style="display:none" aria-label="' + t('installApp') + '">' + t('installApp') + '</button>' +
            '<label class="bibi-lib-btn" for="bibi-import-epub" tabindex="0">' + t('importClean') + '</label>' +
            '<input id="bibi-import-epub" type="file" accept=".epub,application/epub+zip" style="display:none" />' +
            '<label class="bibi-lib-btn" for="bibi-local-epub" tabindex="0">' + t('openLocal') + '</label>' +
            '<input id="bibi-local-epub" type="file" accept=".epub,application/epub+zip" style="display:none" />' +
          '</nav>' +
        '</header>' +
        '<main role="main">' +
          '<div id="bibi-lib-resume-slot"></div>' +
          '<div id="bibi-lib-grid" class="bibi-lib-grid"></div>' +
        '</main>' +
      '</div>';
    document.body.appendChild(overlay);

    document.getElementById('bibi-lib-theme-btn').addEventListener('click', cycleTheme);
    updateThemeButtons(localStorage.getItem(THEME_KEY) || 'auto');

    document.getElementById('bibi-lib-lang-btn').addEventListener('click', function () {
      var next = getLang() === 'fr' ? 'en' : 'fr';
      localStorage.setItem(LANG_KEY, next);
      window.location.reload();
    });

    var installBtn = document.getElementById('bibi-install-btn');
    var deferredPrompt = null;
    var isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    if (installBtn && !isStandalone) {
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.style.display = '';
      });
      window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        installBtn.style.display = 'none';
      });
      if (isIos) installBtn.style.display = '';
      installBtn.addEventListener('click', function () {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          deferredPrompt.userChoice.then(function () {
            deferredPrompt = null;
            installBtn.style.display = 'none';
          });
        } else if (isIos) {
          window.alert(t('installIosHint'));
        }
      });
    }

    var importInput = document.getElementById('bibi-import-epub');
    if (importInput) {
      importInput.addEventListener('change', function () {
        if (!this.files || !this.files[0]) return;
        var file = this.files[0];
        var status = document.getElementById('bibi-lib-status');
        if (status) status.textContent = t('importingClean');
        var fd = new FormData();
        fd.append('epub', file);
        fetch('sanitize-epub.php', { method: 'POST', body: fd })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (res && res.ok && res.book) {
              var saved = res.originalSize > 0 ? Math.round((1 - res.compressedSize / res.originalSize) * 100) : 0;
              if (status) status.textContent = t('importedOk') + ' (' + res.book + (saved > 0 ? ', -' + saved + '%' : '') + ')';
              window.location.href = '?book=' + encodeURIComponent(res.book);
            } else {
              throw new Error((res && res.error) || 'Import error');
            }
          })
          .catch(function () {
            overlay.remove();
            if (fab) fab.style.display = '';
            if (window.Bibi && typeof window.Bibi.loadBook === 'function') {
              window.Bibi.loadBook({ File: file });
            }
          });
      });
    }

    var fileInput = document.getElementById('bibi-local-epub');
    fileInput.addEventListener('change', function () {
      if (!this.files || !this.files[0]) return;
      document.documentElement.classList.remove('bibi-lib-open');
      overlay.remove();
      if (fab) fab.style.display = '';
      if (window.Bibi && typeof window.Bibi.loadBook === 'function') {
        window.Bibi.loadBook({ File: this.files[0] });
      }
    });

    fetch('bookshelf.php')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        var books = data.books || [];
        var status = document.getElementById('bibi-lib-status');
        var grid = document.getElementById('bibi-lib-grid');
        var search = document.getElementById('bibi-lib-search');
        var sortBtn = document.getElementById('bibi-lib-sort');
        var sortMode = 'name';

        var lastBook = getPref(LAST_BOOK_KEY, 'bibi_last_book', '');
        if (lastBook && books.some(function (b) { return b.name === lastBook; })) {
          var slot = document.getElementById('bibi-lib-resume-slot');
          var matched = books.filter(function (b) { return b.name === lastBook; })[0];
          slot.innerHTML =
            '<div class="bibi-lib-resume">' +
              '<span>' + t('resume') + ' <strong id="bibi-resume-name"></strong></span>' +
              '<a class="bibi-lib-btn" href="?book=' + encodeURIComponent(lastBook) + '">' + t('resumeBtn') + '</a>' +
            '</div>';
          var progSuffix = '';
          try {
            var pRaw = getPref('bibi-progress:' + lastBook, 'bibi_progress_' + bookSlug(lastBook), '');
            if (pRaw) {
              var pObj = JSON.parse(pRaw);
              if (pObj && pObj.pct > 0) progSuffix = ' (' + pObj.pct + '%)';
            }
          } catch (e) {}
          slot.querySelector('#bibi-resume-name').textContent = displayTitle(matched) + progSuffix;
        }

        function render() {
          var q = (search.value || '').toLowerCase();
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
          grid.innerHTML = '';
          list.forEach(function (b) {
            var ti = displayTitle(b);
            var a = displayAuthor(b);
            var card = document.createElement('a');
            card.className = 'bibi-lib-card';
            card.href = '?book=' + encodeURIComponent(b.name);
            card.title = ti + (a ? ' — ' + a : '');
            card.style.backgroundColor = spineColor(b.name);
            var d = new Date(b.mtime * 1000).toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-US');
            var bgHtml = b.cover
              ? '<img class="bibi-lib-cover" loading="lazy" alt="" src="' + b.cover + '" />'
              : '<div class="bibi-lib-cover-fallback"></div>';
            card.innerHTML =
              bgHtml +
              '<div class="bibi-lib-overlay-info">' +
                '<div class="bibi-lib-book-title"></div>' +
                (a ? '<div class="bibi-lib-book-author"></div>' : '') +
                '<div class="bibi-lib-book-meta">' + formatBytes(b.size) + ' · ' + d + '</div>' +
              '</div>';
            card.querySelector('.bibi-lib-book-title').textContent = ti;
            if (a) card.querySelector('.bibi-lib-book-author').textContent = a;
            var fb = card.querySelector('.bibi-lib-cover-fallback');
            if (fb) fb.textContent = ti;
            grid.appendChild(card);
          });
        }

        sortBtn.addEventListener('click', function () {
          sortMode = sortMode === 'name' ? 'date' : 'name';
          sortBtn.textContent = sortMode === 'name' ? t('sortName') : t('sortDate');
          render();
        });
        search.addEventListener('input', render);
        render();
      })
      .catch(function () {
        document.getElementById('bibi-lib-status').textContent = t('unavailable');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initReaderTools();
    initLibrary();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
