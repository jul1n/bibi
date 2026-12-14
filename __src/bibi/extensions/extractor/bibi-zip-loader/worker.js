/*!
 * Bibi Zip Loader — worker entry point.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */
import Archive from './archive.js';
import { MessageType, createResolver } from './shared.js';

const dataHandlers = {};
const prepare = createResolver();

const errorMessage = (type, error, meta) => ({ type, error: true, payload: error && error.toString(), meta });

self.onmessage = (event) => {
    const { type, meta, payload } = event.data;

    if (type === MessageType.INIT) {
        const { url, forceInMemoryCache, forceKeepCache, noUseCache } = payload;
        const archive = new Archive({
            url, noUseCache, forceInMemoryCache, forceKeepCache,
            onUpdateState: (state) => self.postMessage({ type: MessageType.UPDATE_STATE, payload: state, meta }),
        });
        prepare.attachPromise(Promise.resolve(archive));
        archive.getState().then(
            (state) => self.postMessage({ type, payload: state, meta }),
            (error) => self.postMessage(errorMessage(type, error, meta))
        );
    } else if (type === MessageType.GET_DATA) {
        const entryName = payload;
        if (dataHandlers[entryName]) return;
        const abort = new AbortController();
        const promise = prepare.then((archive) => archive.getBuffer(entryName, abort.signal));
        dataHandlers[entryName] = { promise, abort };
        promise.finally(() => { delete dataHandlers[entryName]; }).catch(() => {});
        promise.then(
            (bytes) => self.postMessage({ type, payload: bytes.buffer, meta: entryName }, [bytes.buffer]),
            (error) => self.postMessage(errorMessage(type, error, entryName))
        );
    } else if (type === MessageType.ABORT_DATA) {
        const handler = dataHandlers[payload];
        if (handler) handler.abort.abort();
    } else if (type === MessageType.LOAD_ALL) {
        prepare.then((archive) => archive.loadAll(payload)).then(
            (loaded) => self.postMessage({ type, payload: loaded, meta }),
            (error) => self.postMessage(errorMessage(type, error, meta))
        );
    }
};
