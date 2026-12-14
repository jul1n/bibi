import sML from './sml-compat.js'; self.sML = sML;
import * as _ from './bibi.heart.js'; for(const m in _) self[m] = _[m];
import BookStyleCSS from './bibi.book.scss';

document.addEventListener('DOMContentLoaded', () => {
    Bibi.Script = document.getElementById('bibi-script');
    Bibi.BookStyleURL = O.createBlobURL('Text', BookStyleCSS, 'text/css');
    Bibi.hello();
});
