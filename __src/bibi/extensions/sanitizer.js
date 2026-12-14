import DOMPurify from 'dompurify/dist/purify.min.js';

Bibi.x({

    id: 'Sanitizer',
    description: 'Content Sanitizer.',
    author: 'Satoru Matsushima (@satorumurmur)',
    version: '1.2.0'

})(function() {

    DOMPurify.addHook('uponSanitizeElement', (node, data) => {
        if(!node || !data || !data.tagName) return;
        const tag = data.tagName.toLowerCase();
        if(tag === 'link') {
            const rel = (node.getAttribute('rel') || '').trim().toLowerCase();
            const href = (node.getAttribute('href') || '').trim();
            if(rel !== 'stylesheet' || !href || /^(?:[a-z][a-z0-9+.-]*:|[\/\\]{2})/i.test(href)) { // "/\\host" is another site too
                if(node.parentNode) node.parentNode.removeChild(node);
            }
        } else if(tag === 'meta') {
            if(node.hasAttribute('http-equiv')) {
                if(node.parentNode) node.parentNode.removeChild(node);
            }
        }
    });

    O.sanitizeItemSource = (Source, Opt) => {
        if(Source && typeof Source.Content == 'string' && Opt && typeof Opt.As == 'string') {
            const Settings = O.sanitizeItemSource.Settings[Opt.As];
            if(Settings) {
                (pp => pp ? pp(Source) : true)(Settings.preprocess);
                Source.Content = DOMPurify.sanitize(Source.Content, Settings.Options);
                (pp => pp ? pp(Source) : true)(Settings.postprocess);
                return Source.Content;
            }
        }
        const ErrorMessage = `Sanitizer: Invalid Arguments.`;
        I.note(ErrorMessage, 99999999999, 'ERROR');
        O.error(ErrorMessage);
        throw new Error(ErrorMessage);
    };

        O.sanitizeItemSource.Settings = {
            'HTML': {
                Options: {
                    WHOLE_DOCUMENT: true,
                    ADD_TAGS: ['link', 'meta'],
                    ADD_ATTR: ['xmlns', 'xmlns:epub', 'charset', 'name', 'content'],
                    FORBID_ATTR: ['http-equiv']
                },
                postprocess: (Source) => Source.Content = Source.Content.replace(/(<head[\s>])/, '\n$1').replace(/(<\/body>)/, '$1\n')
            },
            'SVG' : {
                Options: { USE_PROFILES: { svg: true, svgFilters: true } }
            },
            'NAV' : {
                Options: {
                    USE_PROFILES: { html: true },
                    ADD_ATTR: ['epub:type', 'data-bibi-original-href']
                }
            }
        };

});
