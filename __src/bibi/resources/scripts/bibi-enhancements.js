(function () {
  var THEME_KEY = 'bibi-theme';
  var THEMES = ['auto', 'light', 'sepia', 'dark'];
  var THEME_LABELS = { auto: 'Theme: Auto', light: 'Theme: Clair', sepia: 'Theme: Sepia', dark: 'Theme: Sombre' };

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
      if (resolved === 'dark') {
        st.textContent = 'html,body{background:#14120f !important;color:#e7e2da !important;} a{color:#60a5fa !important;} img,svg{opacity:0.92;}';
      } else if (resolved === 'sepia') {
        st.textContent = 'html,body{background:#f4ecd8 !important;color:#3b2f1e !important;} a{color:#9a5b13 !important;}';
      } else {
        st.textContent = '';
      }
    } catch (e) {}
  }

  function applyTheme(mode) {
    var resolved = resolveTheme(mode);
    document.documentElement.setAttribute('data-bibi-theme', resolved);
    var fab = document.getElementById('bibi-theme-fab');
    if (fab) fab.textContent = THEME_LABELS[mode] || THEME_LABELS.auto;
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) applyIframeTheme(iframes[i], resolved);
  }

  function initTheme() {
    var mode = localStorage.getItem(THEME_KEY) || 'auto';
    applyTheme(mode);

    var fab = document.createElement('button');
    fab.id = 'bibi-theme-fab';
    fab.type = 'button';
    fab.textContent = THEME_LABELS[mode] || THEME_LABELS.auto;
    fab.addEventListener('click', function () {
      var cur = localStorage.getItem(THEME_KEY) || 'auto';
      var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    });
    document.body.appendChild(fab);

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

  function formatBytes(b) {
    if (b > 1048576) return (b / 1048576).toFixed(1) + ' Mo';
    if (b > 1024) return Math.round(b / 1024) + ' Ko';
    return b + ' o';
  }

  function initLibrary() {
    var params = new URLSearchParams(window.location.search);
    var hasBook = params.get('book') || (document.body && document.body.getAttribute('data-bibi-book'));
    if (hasBook) return;

    var overlay = document.createElement('div');
    overlay.id = 'bibi-library-overlay';
    overlay.innerHTML =
      '<div class="bibi-lib-wrap">' +
        '<div class="bibi-lib-head">' +
          '<h1 class="bibi-lib-title">Bibliotheque EPUB (Bibi)</h1>' +
          '<div class="bibi-lib-controls">' +
            '<input id="bibi-lib-search" class="bibi-lib-search" type="search" placeholder="Rechercher un livre..." />' +
            '<label class="bibi-lib-btn" for="bibi-local-epub">Ouvrir un .epub local</label>' +
            '<input id="bibi-local-epub" type="file" accept=".epub,application/epub+zip" style="display:none" />' +
          '</div>' +
        '</div>' +
        '<div id="bibi-lib-status" class="bibi-lib-book-meta">Chargement du catalogue...</div>' +
        '<div id="bibi-lib-grid" class="bibi-lib-grid" style="margin-top:14px"></div>' +
      '</div>';
    document.body.appendChild(overlay);

    var fileInput = document.getElementById('bibi-local-epub');
    fileInput.addEventListener('change', function () {
      if (!this.files || !this.files[0]) return;
      overlay.remove();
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

        function render(filter) {
          var q = (filter || '').toLowerCase();
          var list = books.filter(function (b) {
            return b.name.toLowerCase().indexOf(q) !== -1 || b.title.toLowerCase().indexOf(q) !== -1;
          });
          status.textContent = list.length + ' livre(s) disponible(s)';
          grid.innerHTML = '';
          list.forEach(function (b) {
            var card = document.createElement('div');
            card.className = 'bibi-lib-card';
            var d = new Date(b.mtime * 1000).toLocaleDateString('fr-FR');
            card.innerHTML =
              '<div>' +
                '<div class="bibi-lib-book-title"></div>' +
                '<div class="bibi-lib-book-meta">' + formatBytes(b.size) + ' • ' + d + '</div>' +
              '</div>' +
              '<a class="bibi-lib-btn bibi-lib-btn-primary" href="?book=' + encodeURIComponent(b.name) + '">Lire</a>';
            card.querySelector('.bibi-lib-book-title').textContent = b.title;
            grid.appendChild(card);
          });
        }
        render('');
        search.addEventListener('input', function () { render(this.value); });
      })
      .catch(function () {
        document.getElementById('bibi-lib-status').textContent =
          'Catalogue serveur indisponible. Utilisez ?book=nom.epub ou ouvrez un fichier local.';
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initLibrary();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
