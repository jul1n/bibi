import sML from './sml-compat.js'; self.sML = sML;
import * as _ from './bibi.heart.js'; for(const m in _) self[m] = _[m];

require('./bibi.book.scss');

document.addEventListener('DOMContentLoaded', () => {
    Bibi.Script = document.getElementById('bibi-script');
    let BookStyleCSS = '', BookStyleElement = Bibi.Script.nextElementSibling;
    while(BookStyleElement) {
        if(/^style$/i.test(BookStyleElement.tagName) && /^\/\*! Bibi Book Style \*\//.test(BookStyleElement.textContent)) {
            BookStyleCSS = BookStyleElement.textContent.replace(/\/*.*?\*\//g, '').trim();
            BookStyleElement.innerHTML = '';
            document.head.removeChild(BookStyleElement);
            break;
        } else BookStyleElement = BookStyleElement.nextElementSibling;
    }
    Bibi.BookStyleURL = O.createBlobURL('Text', BookStyleCSS, 'text/css');
    Bibi.hello();
});
