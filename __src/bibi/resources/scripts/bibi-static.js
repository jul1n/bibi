// Static build only (node build/build.mjs --static): the reader without PHP, for GitHub Pages and the like.
// There is no library: the home page opens a file of the device, nothing is sent anywhere.
import TEXTS from '../locales/static.json';

/** Texts that differ from the PHP version, or only exist here. undefined: use the common ones. */
export function text(lang, key) {
  return (TEXTS[lang] && TEXTS[lang][key]) || TEXTS.en[key];
}

/** Without "?book=" the address says nothing about the book: highlights, notes and the read-aloud position
 *  are kept under the book's own identifier, as Bibi does for bookmarks and the last page read. */
export function bookKey() {
  var B = window.B;
  if (!B) return '';
  if (B.ID) return 'id:' + B.ID;
  return B.FullTitle ? 'title:' + B.FullTitle : '';
}

export function goHome() {
  window.location.href = window.location.pathname;
}

var home = null;

/** Opens a file of the device, or says why it cannot. */
export function openFile(file) {
  if (!home || !file) return;
  var isEpub = /\.epub$/i.test(file.name || '');
  if (!file.size || !(isEpub || /\.zip$/i.test(file.name || ''))) {
    home.error.textContent = home.t('homeBadFile').replace('{name}', file.name || '?');
    return;
  }
  home.error.textContent = '';
  // Some systems (Android above all) give .epub and .zip files a generic type, which Bibi refuses.
  var type = isEpub ? 'application/epub+zip' : 'application/zip';
  if (file.type !== type) {
    try { file = new File([file], file.name, { type: type }); } catch (e) {}
  }
  var open = home.open;
  home.stop();
  home = null;
  open(file);
}

function link(href, label, lang) {
  var a = document.createElement('a');
  a.href = href;
  a.textContent = label;
  if (lang) a.lang = lang;
  return a;
}

/** Fills the overlay made by initLibrary(), whose library-only controls are removed. */
export function initHome(opts) {
  var overlay = opts.overlay, t = opts.t;
  ['bibi-lib-search-toggle', 'bibi-lib-filter-toggle', 'bibi-lib-sort', 'bibi-local-btn', 'bibi-lib-search-wrap',
    'bibi-lib-filters', 'bibi-lib-resume-slot', 'bibi-lib-grid', 'bibi-offline-bar', 'bibi-lib-status'].forEach(function (id) {
    var el = overlay.querySelector('#' + id);
    if (el) el.parentNode.removeChild(el);
  });
  opts.fileInput.setAttribute('accept', '.epub,.zip,application/epub+zip,application/zip');

  var box = document.createElement('section');
  box.id = 'bibi-home';
  box.innerHTML =
    '<div class="bibi-home-drop">' +
      '<h2></h2>' +
      '<button id="bibi-home-open" class="bibi-lib-btn" type="button"></button>' +
      '<p class="bibi-home-hint"></p>' +
      '<p id="bibi-home-error" role="alert"></p>' +
      '<p class="bibi-home-private"></p>' +
    '</div>' +
    '<p class="bibi-home-keep"></p>' +
    '<footer class="bibi-home-links"></footer>';
  box.querySelector('h2').textContent = t('homeTitle');
  box.querySelector('.bibi-home-hint').textContent = t('homeDrop');
  box.querySelector('.bibi-home-private').textContent = t('homePrivate');
  box.querySelector('.bibi-home-keep').textContent = t('homeKeep');
  var button = box.querySelector('#bibi-home-open');
  button.textContent = t('homeOpen');
  button.addEventListener('click', function () { opts.fileInput.click(); });
  var links = box.querySelector('footer');
  links.appendChild(link('https://github.com/satorumurmur/bibi', 'Bibi © Satoru Matsushima', 'en'));
  links.appendChild(link('LICENSE.txt', t('homeLicense')));
  links.appendChild(link('https://github.com/jul1n/bibi', t('homeSource')));
  links.appendChild(link('decouvrir/', t('homeTour')));
  links.appendChild(link('ancienne-version/', t('homeOld')));
  overlay.querySelector('main').appendChild(box);

  // The whole page takes the drop: a file let go beside the frame would otherwise replace the reader.
  var depth = 0;
  function hasFile(e) {
    return !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1;
  }
  function mark(on) { box.classList.toggle('dragging', on); }
  var handlers = {
    dragenter: function (e) { if (hasFile(e)) { e.preventDefault(); depth++; mark(true); } },
    dragover: function (e) { if (hasFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } },
    dragleave: function (e) { if (hasFile(e) && --depth <= 0) { depth = 0; mark(false); } },
    drop: function (e) {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth = 0;
      mark(false);
      openFile(e.dataTransfer.files[0]);
    }
  };
  Object.keys(handlers).forEach(function (name) { document.addEventListener(name, handlers[name], true); });

  home = {
    t: t,
    open: opts.open,
    error: box.querySelector('#bibi-home-error'),
    stop: function () {
      Object.keys(handlers).forEach(function (name) { document.removeEventListener(name, handlers[name], true); });
    }
  };
}
