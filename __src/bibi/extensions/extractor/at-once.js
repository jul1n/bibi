import ZipReader from './bibi-zip-loader/zip-reader.js';

Bibi.x({

    id: 'Extractor_at-once',
    description: 'Utilities for Zipped Books. (Method: at-once)',
    author: 'Satoru Matsushima (@satorumurmur)',
    version: '1.2.0'

})(function() {

    'use strict';

    O.loadZippedBookData = (BookData) => new Promise(resolve => {
        if(S['autostart']) return resolve(BookData);
        I.Veil.Cover.Info.innerHTML = [
            `<strong>${ O.Touch ? 'Tap' : 'Click' } to Open</strong>`,
            `<small>${ B.Path.replace(/.*?([^\/]+)$/, '$1').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }</small>` // a file name is text
        ].join(' ');
        I.Veil.Cover.classList.add('without-cover-image', 'waiting-for-unzipping');
        I.Veil.Cover.appendChild(I.getBookIcon());
        L.wait().then(() => resolve(BookData));
    })
    .then(load)
    .then(extract);

    const fetchBookArrayBuffer = (BookUrl) => {
        const absUrl = new URL(BookUrl, window.location.href).href;
        const fromCache = ('caches' in window)
            ? caches.open('bibi-books-v1').then(c => c.match(absUrl, { ignoreSearch: true })).catch(() => null)
            : Promise.resolve(null);
        return fromCache.then(hit => {
            if (hit && hit.ok) return hit.arrayBuffer();
            return fetch(BookUrl).then(Res => Res.ok ? Res.arrayBuffer() : Promise.reject());
        });
    };

    const load = (BookData) => new Promise((resolve, reject) => // resolve(ArrayBuffer)
        typeof BookData == 'string' ? fetchBookArrayBuffer(BookData).then(resolve, () => reject(Bibi.ErrorMessages.NotFound)) :
        BookData && BookData.size && (BookData.type || BookData.name) ? (
            typeof BookData.arrayBuffer == 'function'
                ? BookData.arrayBuffer().then(resolve, () => reject(Bibi.ErrorMessages.DataInvalid))
                : (() => { const FR = new FileReader(); FR.onerror = () => reject(Bibi.ErrorMessages.DataInvalid); FR.onload = () => resolve(FR.result); FR.readAsArrayBuffer(BookData); })()
        ) :
        reject(Bibi.ErrorMessages.DataInvalid)
    ).then(ArrayBuffer => {
        try {
            const bytes = new Uint8Array(ArrayBuffer);
            const reader = ZipReader.fromBuffer(bytes);
            return { bytes, reader };
        } catch(Err) {
            return Promise.reject(Bibi.ErrorMessages.DataInvalid);
        }
    });

    const extract = ({ bytes, reader }) => new Promise((resolve, reject) => {
        if(I.Catcher.Input) I.Catcher.style.opacity = 0;
        const EntriesToExtract = [];
        for(const entry of reader.entries) {
            const FileName = entry.name;
            if(
                FileName.endsWith('/') ||
                /(^|\/)\./.test(FileName) ||
                /\.(db|php|p[lm]|cgi|r[bu])(\/|$)/i.test(FileName) ||
                /^mimetype$/i.test(FileName)
            ) {
                continue;
            }
            EntriesToExtract.push(entry);
        }
        if(!EntriesToExtract.length) return reject(Bibi.ErrorMessages.DataInvalid);
        const FileNames = EntriesToExtract.map(e => e.name);
        let FolderName = '', FolderNameRE = undefined;
        // Static build only: a local .zip may be a bibiZine (a "zine.yaml" file instead of META-INF/container.xml).
        const isZine = __BIBI_STATIC__ && B.ZineData && (B.Type == 'Zine' || (
            !FileNames.some(FileName => ('/' + FileName).endsWith('/' + B.Container.Source.Path)) &&
             FileNames.some(FileName => ('/' + FileName).endsWith('/' +  B.ZineData.Source.Path))
        ));
        const ContainerPath = (isZine ? B.ZineData : B.Container).Source.Path;
        if(!FileNames.includes(ContainerPath)) {
            const RE = new RegExp('^(.+?\\/)' + ContainerPath.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '$');
            for(let l = FileNames.length, i = 0; i < l; i++) {
                const FileName = FileNames[i];
                if(RE.test(FileName)) {
                    FolderName = FileName.replace(RE, '$1');
                    FolderNameRE = new RegExp('^' + FolderName.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&')); // "(", "[", "+"… in a folder name are plain characters
                    break;
                }
            }
        }
        if(!FileNames.includes(FolderName + ContainerPath)) return reject(`${ ContainerPath.split('/').slice(-1)[0] } Not Contained`);
        B.Type = isZine ? 'Zine' : 'EPUB';
        const FileCount = { Particular: 0 };
        const FileTypesToBeCounted = {
            'Meta XML':   'xml|opf|ncx',
            'HTML':       'html?|xht(ml?)?',
            'SMIL':       'smil?',
            'PLS':        'pls',
            'CSS':        'css',
            'JavaScript': 'js',
            'JSON':       'json',
            'SVG':        'svg',
            'Bitmap':     'gif|jpe?g|png|webp',
            'Font':       'woff2?|otf|ttf',
            'Audio':      'aac|m4a|mp3|ogg',
            'Video':      'mp4|m4v|webm|ogv',
            'PDF':        'pdf',
            'Markdown':   'md',
            'PlainText':  'txt'
        };
        O.log(`Extracting Book Data...`, '<g:>');
        const Promises = EntriesToExtract.map(entry => {
            const FileName = FolderNameRE ? entry.name.replace(FolderNameRE, '') : entry.name;
            const IsBin = O.isBin({ Path: FileName });
            return reader.readEntryFromBuffer(bytes, entry).then(FileContent => {
                B.Package.Manifest[FileName] = IsBin ?
                    { Path: FileName, DataType: 'Blob', Content: new Blob([FileContent]) } :
                    { Path: FileName, DataType: 'Text', Content: O.decodeText(FileContent).trim() }; // UTF-16 / ISO-8859-1 aware
                for(const FileType in FileTypesToBeCounted) {
                    if(new RegExp('\\.(' + FileTypesToBeCounted[FileType] + ')$', 'i').test(FileName)) {
                        if(!FileCount[FileType]) FileCount[FileType] = 1; else FileCount[FileType]++;
                        FileCount.Particular++;
                        break;
                    }
                }
            });
        });
        Promise.all(Promises).then(() => {
            const Total = Promises.length;
            for(const FileType in FileTypesToBeCounted) {
                const Count = FileCount[FileType];
                if(Count) O.log(`${ Count } ${ FileType }${ Count > 1 ? 's' : '' }`);
            }
            if(FileCount.Particular < Total) {
                const Count_Others = Total - FileCount.Particular;
                O.log(`${ Count_Others } ${ Count_Others > 1 ? 'Others' : 'Another' }`);
            }
            O.log(`Extracted. (${ Total } File${ Total > 1 ? 's' : '' })`, '</g>');
            resolve();
        }, () => reject(Bibi.ErrorMessages.DataInvalid));
    });

});
