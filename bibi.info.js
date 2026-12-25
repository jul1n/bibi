/*!
 *                                                                                                                          (℠)
 *  # Build Metadata & Banners for Bibi
 *
 */

'use strict';

const Bibi = {
    version: '1.2.0',
    author: {
        name: 'Satoru Matsushima'
    },
    description: 'Bibi | EPUB Reader on your website.',
    homepage: 'https://bibi.epub.link or https://github.com/satorumurmur/bibi',
    DIST: '__dist',
    SRC: '__src'
};

Bibi.Dresses = (_ => {
    const Dresses = require('./' + Bibi.SRC + '/bibi/wardrobe/_dresses.js') || {};
    Dresses['custom-made'] = _(Dresses['custom-made']).filter(D => !Dresses['ready-made'].includes(D));
    Dresses['ready-made']  = _(Dresses['ready-made']);
    return Dresses;
})(Ds => Array.isArray(Ds) ? Ds.filter(D => typeof D === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_\-]*$/.test(D)) : []);

const _banner = (Opt) => '/*!' + `
 *
 *  # ${ Opt.Name }` + (!Opt.Mark ? '' : ' '.repeat(Math.max(69 - (6 + Opt.Name.length) - 4, 1)) + '(℠)') + `
 *` + (!Opt.Credit ? '' : (Opt.Credit === Bibi ? `
 *  * © ${ Bibi.author.name } - ${ Bibi.homepage }
 *  * Open source under the MIT License - https://github.com/satorumurmur/bibi/blob/master/LICENSE` : '\n' + Opt.Credit.replace(/^\n|\n$/g, '')) + `
 *`) + (!Opt.Extra ? '' : '\n' + Opt.Extra.replace(/^\n|\n$/g, '') + `
 *`) + '\n */';

Bibi.Banners = Object.assign({

    'bibi/resources/scripts/bibi.js': _banner({ Name: 'Bibi | EPUB Reader on your website.', Credit: Bibi, Extra: `
 *  * Including:
 *      - sML.js : © Satoru Matsushima - https://github.com/satorumurmur/sML / Licensed under the MIT License - https://github.com/satorumurmur/sML/blob/master/LICENSE
`, Mark: true }),

    'bibi/and/jo.js': _banner({ Name: 'Jo | Helper for Embedding Bibi-Frames in Webpage.', Credit: Bibi, Mark: true }),

    'bibi/extensions/epubcfi.js': _banner({ Name: 'Bibi Extension: EPUBCFI', Credit: Bibi, Mark: true }),

    'bibi/extensions/extractor/on-the-fly.js': _banner({ Name: 'Bibi Extension: Extractor (on the fly)', Credit: Bibi, Extra: `
 *  * Depends on:
 *      - Bibi Zip Loader (JavaScript port) : © Lunascape - https://github.com/lunascape/bibi-zip-loader / Licensed under the MIT License - https://github.com/lunascape/bibi-zip-loader/blob/master/LICENSE
`, Mark: true }),

    'bibi/extensions/extractor/at-once.js': _banner({ Name: 'Bibi Extension: Extractor (at once)', Credit: Bibi, Extra: `
 *  * Depends on:
 *      - Bibi Zip Loader (JavaScript port) : © Lunascape - https://github.com/lunascape/bibi-zip-loader / Licensed under the MIT License - https://github.com/lunascape/bibi-zip-loader/blob/master/LICENSE
`, Mark: true }),

    'bibi/extensions/sanitizer.js': _banner({ Name: 'Bibi Extension: Sanitizer', Credit: Bibi, Extra: `
 *  * Depends on:
 *      - DOMPurify : © Mario Heiderich - https://github.com/cure53/DOMPurify / Dual licensed under the Apache License Version 2.0 or the Mozilla Public License Version 2.0 - https://github.com/cure53/DOMPurify/blob/master/LICENSE
`, Mark: true }),

    'bibi/extensions/zine.js': _banner({ Name: 'Bibi Extension: Zine', Credit: Bibi, Extra: `
 *  * Depends on:
 *      - JS-YAML : © Vitaly Puzrin - https://github.com/nodeca/js-yaml / Licensed under the MIT License - https://github.com/nodeca/js-yaml/blob/master/LICENSE
`, Mark: true }),

}, [{

    'bibi/resources/styles/bibi.css': _banner({ Name: 'Bibi Style', Credit: Bibi, Extra: `
 *  * Including:
 *      - Material Icons : © Material Design Authors & Google Inc. - https://material.io/resources/icons / Licensed under the Apache License version 2.0 - https://www.apache.org/licenses/LICENSE-2.0.html
`, Mark: true }),

}].concat(Bibi.Dresses['custom-made'].map(D => ({

    [`bibi/wardrobe/${ D }/bibi.dress.css`]: _banner({ Name: `Bibi Dress: "${ D }"`, Credit: D === 'everyday' ? Bibi : `
 *  * © The Creator(s) of This Dress
`, Extra: `
 *  * Based on:
 *      - The Bibi Dress Design System : © ${ Bibi.author.name } - ${ Bibi.homepage } / Licensed under the MIT License - https://github.com/satorumurmur/bibi/blob/master/LICENSE
`, Mark: true }),

}))).reduce((Bs, B) => {
    for (const P in B) B[P] = '@charset "utf-8";\n' + B[P];
    return Object.assign(Bs, B);
}, {}));

module.exports = Bibi;
