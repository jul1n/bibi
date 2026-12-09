import ZipLoader from './bibi-zip-loader/loader.js';

const RangeLoader = new ZipLoader({ url: S['book'], worker: document.currentScript.src.replace(/\.js$/, '.bibi-zip-loader.worker.js') });

Bibi.x({

    id: 'Extractor_on-the-fly',
    description: 'Utilities for Zipped Books. (Method: on-the-fly)',
    author: 'Satoru Matsushima (@satorumurmur)',
    version: '1.2.0'

})(function() {

    O.RangeLoader = RangeLoader;

});
