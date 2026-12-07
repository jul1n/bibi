(function () {
  var THEME_KEY = 'bibi-theme';
  var LAST_BOOK_KEY = 'bibi-last-book';
  var THEMES = ['auto', 'light', 'sepia', 'dark'];
  var THEME_LABELS = { auto: 'Auto', light: 'Clair', sepia: 'Sépia', dark: 'Sombre' };
  var SPINES = ['#7b3426', '#284f44', '#314b6e', '#6e4e24', '#504066', '#3d483a'];

  function resolveTheme(mode) {
    if (mode === 'auto' || !mode) {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return mode;
  }

  function applyIframeTheme(iframe, resolved) {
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
      var imgFix = 'img{max-width:100% !important;height:auto !important;object-fit:contain;} math{font-family:math,"STIX Two Math","Cambria Math",serif;} msub,msup,msubsup{font-size:inherit;vertical-align:baseline;} ';
      if (resolved === 'dark') {
        st.textContent = imgFix + 'html,body{background:#161513 !important;color:#e6dfd3 !important;} a{color:#c97b63 !important;} img,svg{opacity:0.92;}';
      } else if (resolved === 'sepia') {
        st.textContent = imgFix + 'html,body{background:#efe5cf !important;color:#382a1a !important;} a{color:#7c4a15 !important;}';
      } else {
        st.textContent = imgFix;
      }
    } catch (e) {}
  }

  function updateThemeButtons(mode) {
    var label = 'Thème : ' + (THEME_LABELS[mode] || 'Auto');
    var fab = document.getElementById('bibi-reader-tools');
    if (fab) fab.textContent = label;
    var libBtn = document.getElementById('bibi-lib-theme-btn');
    if (libBtn) libBtn.textContent = label;
  }

  function cycleTheme() {
    var cur = localStorage.getItem(THEME_KEY) || 'auto';
    var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }

  function applyTheme(mode) {
    var resolved = resolveTheme(mode);
    document.documentElement.setAttribute('data-bibi-theme', resolved);
    updateThemeButtons(mode);
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) applyIframeTheme(iframes[i], resolved);
  }

  function initTheme() {
    var mode = localStorage.getItem(THEME_KEY) || 'auto';
    applyTheme(mode);

    var tools = document.createElement('div');
    tools.id = 'bibi-reader-tools';
    var searchFab = document.createElement('button');
    searchFab.id = 'bibi-search-fab';
    searchFab.type = 'button';
    searchFab.textContent = 'Rechercher';
    var fab = document.createElement('button');
    fab.id = 'bibi-theme-fab';
    fab.type = 'button';
    fab.addEventListener('click', cycleTheme);
    tools.appendChild(searchFab);
    tools.appendChild(fab);
    document.body.appendChild(tools);
    updateThemeButtons(mode);

    initBookSearch(searchFab);

    var obs = new MutationObserver(function () {
      var resolved = resolveTheme(localStorage.getItem(THEME_KEY) || 'auto');
      var iframes = document.querySelectorAll('iframe');
      for (var i = 0; i < iframes.length; i++) {
        if (!iframes[i].dataset.bibiThemeHooked) {
          iframes[i].dataset.bibiThemeHooked = '1';
          iframes[i].addEventListener('load', function () {
            applyIframeTheme(this, resolveTheme(localStorage.getItem(THEME_KEY) || 'auto'));
          });
        }
        applyIframeTheme(iframes[i], resolved);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }


  function initBookSearch(searchFab) {
    var bar = document.createElement('div');
    bar.id = 'bibi-search-bar';
    bar.innerHTML =
      '<input id="bibi-search-input" type="search" placeholder="Rechercher dans le livre…" />' +
      '<span id="bibi-search-count">0/0</span>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-prev">↑</button>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-next">↓</button>' +
      '<button type="button" class="bibi-search-btn" id="bibi-search-close">✕</button>';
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
      bar.classList.toggle('open');
      if (bar.classList.contains('open')) input.focus();
      else clearHits();
    });
    document.getElementById('bibi-search-close').addEventListener('click', function () {
      bar.classList.remove('open');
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
    var params = new URLSearchParams(window.location.search);
    var bookParam = params.get('book') || (document.body && document.body.getAttribute('data-bibi-book'));
    if (bookParam) {
      try { localStorage.setItem(LAST_BOOK_KEY, bookParam); } catch (e) {}
      return;
    }

    var fab = document.getElementById('bibi-reader-tools');
    if (fab) fab.style.display = 'none';

    var overlay = document.createElement('div');
    overlay.id = 'bibi-library-overlay';
    overlay.innerHTML =
      '<div class="bibi-lib-wrap">' +
        '<div class="bibi-lib-head">' +
          '<div>' +
            '<h1 class="bibi-lib-title">Bibliothèque</h1>' +
            '<div id="bibi-lib-status" class="bibi-lib-sub">Chargement du catalogue…</div>' +
          '</div>' +
          '<div class="bibi-lib-controls">' +
            '<input id="bibi-lib-search" class="bibi-lib-search" type="search" placeholder="Filtrer par titre ou auteur…" />' +
            '<button id="bibi-lib-sort" class="bibi-lib-btn" type="button">Tri : A–Z</button>' +
            '<button id="bibi-lib-theme-btn" class="bibi-lib-btn" type="button"></button>' +
            '<label class="bibi-lib-btn" for="bibi-local-epub">Ouvrir un .epub</label>' +
            '<input id="bibi-local-epub" type="file" accept=".epub,application/epub+zip" style="display:none" />' +
          '</div>' +
        '</div>' +
        '<div id="bibi-lib-resume-slot"></div>' +
        '<div id="bibi-lib-grid" class="bibi-lib-grid"></div>' +
      '</div>';
    document.body.appendChild(overlay);

    var themeBtn = document.getElementById('bibi-lib-theme-btn');
    themeBtn.addEventListener('click', cycleTheme);
    updateThemeButtons(localStorage.getItem(THEME_KEY) || 'auto');

    var fileInput = document.getElementById('bibi-local-epub');
    fileInput.addEventListener('change', function () {
      if (!this.files || !this.files[0]) return;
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

        var lastBook = localStorage.getItem(LAST_BOOK_KEY);
        if (lastBook && books.some(function (b) { return b.name === lastBook; })) {
          var slot = document.getElementById('bibi-lib-resume-slot');
          var matched = books.filter(function (b) { return b.name === lastBook; })[0];
          slot.innerHTML =
            '<div class="bibi-lib-resume">' +
              '<span>Dernière lecture : <strong id="bibi-resume-name"></strong></span>' +
              '<a class="bibi-lib-btn" href="?book=' + encodeURIComponent(lastBook) + '">Reprendre →</a>' +
            '</div>';
          slot.querySelector('#bibi-resume-name').textContent = displayTitle(matched);
        }

        function render() {
          var q = (search.value || '').toLowerCase();
          var list = books.filter(function (b) {
            var t = displayTitle(b).toLowerCase();
            var a = displayAuthor(b).toLowerCase();
            return b.name.toLowerCase().indexOf(q) !== -1 || t.indexOf(q) !== -1 || a.indexOf(q) !== -1;
          });
          list.sort(function (a, b) {
            if (sortMode === 'date') return b.mtime - a.mtime;
            return displayTitle(a).localeCompare(displayTitle(b), 'fr', { numeric: true, sensitivity: 'base' });
          });
          status.textContent = list.length + (list.length > 1 ? ' ouvrages disponibles' : ' ouvrage disponible');
          grid.innerHTML = '';
          list.forEach(function (b) {
            var t = displayTitle(b);
            var a = displayAuthor(b);
            var card = document.createElement('a');
            card.className = 'bibi-lib-card';
            card.href = '?book=' + encodeURIComponent(b.name);
            card.title = t + (a ? ' — ' + a : '');
            card.style.backgroundColor = spineColor(b.name);
            var d = new Date(b.mtime * 1000).toLocaleDateString('fr-FR');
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
            card.querySelector('.bibi-lib-book-title').textContent = t;
            if (a) card.querySelector('.bibi-lib-book-author').textContent = a;
            var fb = card.querySelector('.bibi-lib-cover-fallback');
            if (fb) fb.textContent = t;
            grid.appendChild(card);
          });
        }

        sortBtn.addEventListener('click', function () {
          sortMode = sortMode === 'name' ? 'date' : 'name';
          sortBtn.textContent = sortMode === 'name' ? 'Tri : A–Z' : 'Tri : Récents';
          render();
        });
        search.addEventListener('input', render);
        render();
      })
      .catch(function () {
        document.getElementById('bibi-lib-status').textContent =
          'Catalogue indisponible. Ouvrez un fichier .epub local ou utilisez ?book=nom.epub.';
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initLibrary();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
