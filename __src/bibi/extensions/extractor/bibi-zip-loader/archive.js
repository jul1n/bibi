/*!
 * Bibi Zip Loader — archive access inside the worker: fetches only the byte ranges needed,
 * falls back to a full download when the server does not support HTTP ranges.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */
import ZipReader from './zip-reader.js';
import FragmentStorage from './fragment-storage.js';
import { downloadRange, downloadAll } from './downloader.js';
import { RangeNotSupportedError, throwIfAbort } from './shared.js';

const EOCD_ENTRY_NAME = ':eocd';
const CD_ENTRY_NAME = ':cd';
const TAIL_SIZE = 65557; // EOCD (22 bytes) + the longest possible comment (65535 bytes)

export default class Archive {
    constructor({ url, noUseCache, forceKeepCache, forceInMemoryCache, onUpdateState }) {
        this.params = { url, forceInMemoryCache, onUpdateState };
        this.state = { entryNames: [], fallback: false };
        this.storage = noUseCache ? null : new FragmentStorage({ url, forceKeepCache });
        this.inMemoryCache = null;
        this.init = null;
        this.prepare();
    }

    prepare() {
        if (this.init) return this.init;
        const promise = (async () => {
            const eocdCacheData = this.storage && await this.storage.getFragment(EOCD_ENTRY_NAME);
            const cdCacheData = this.storage && await this.storage.getFragment(CD_ENTRY_NAME);
            let eocdData = eocdCacheData;
            let cdData = cdCacheData;
            let lastChunk = null;
            let inMemoryCache = null;

            if (!eocdData) {
                try {
                    if (this.params.forceInMemoryCache) throw new RangeNotSupportedError();
                    lastChunk = await downloadRange(this.params.url, 'bytes=-' + TAIL_SIZE);
                    eocdData = lastChunk[0];
                } catch (err) {
                    if (!(err instanceof RangeNotSupportedError)) throw err;
                    inMemoryCache = await this.cacheInMemory();
                    const start = Math.max(0, inMemoryCache.byteLength - TAIL_SIZE);
                    eocdData = inMemoryCache.slice(start);
                    lastChunk = [eocdData, start];
                }
            }
            const zip = new ZipReader(new Uint8Array(eocdData));

            if (!eocdCacheData) {
                const { offset, size } = zip.eocdRange;
                eocdData = lastChunk[0].slice(offset, offset + size);
                if (this.storage) await this.storage.putFragment(EOCD_ENTRY_NAME, eocdData).catch(console.warn);
            }

            if (!cdData) {
                const { offset, size } = zip.cdRange;
                if (lastChunk && offset >= lastChunk[1]) { // equal: the directory starts exactly at the chunk
                    const start = offset - lastChunk[1];
                    cdData = lastChunk[0].slice(start, start + size);
                } else if (inMemoryCache) {
                    cdData = inMemoryCache.slice(offset, offset + size + 1);
                } else {
                    try {
                        [cdData] = await downloadRange(this.params.url, `bytes=${offset}-${offset + size}`);
                    } catch (err) {
                        if (!(err instanceof RangeNotSupportedError)) throw err;
                        inMemoryCache = await this.cacheInMemory();
                        cdData = inMemoryCache.slice(offset, offset + size + 1);
                    }
                }
                if (this.storage) await this.storage.putFragment(CD_ENTRY_NAME, cdData).catch(console.warn);
            }

            this.state = { entryNames: zip.parseCD(new Uint8Array(cdData)), fallback: !!inMemoryCache };
            return zip;
        })();
        promise.catch(() => { this.init = null; });
        return this.init = promise;
    }

    getState() {
        return this.prepare().then(() => this.state);
    }

    async getBuffer(name, signal) {
        const zip = await this.prepare();
        throwIfAbort(signal);
        const cached = this.storage && await this.storage.getFragment(name, signal);
        if (cached) {
            throwIfAbort(signal);
            return zip.getData(name, new Uint8Array(cached));
        }
        const { offset: start, size } = zip.getRange(name);
        const end = start + size;
        let buffer;
        if (this.state.fallback) {
            buffer = (await this.inMemoryCache).slice(start, end + 1);
        } else {
            try {
                [buffer] = await downloadRange(this.params.url, `bytes=${start}-${end}`, signal);
            } catch (err) {
                if (!(err instanceof RangeNotSupportedError)) throw err;
                buffer = (await this.cacheInMemory()).slice(start, end + 1);
            }
        }
        if (this.storage) this.storage.putFragment(name, buffer).catch(console.warn);
        throwIfAbort(signal);
        const data = await zip.getData(name, new Uint8Array(buffer));
        throwIfAbort(signal);
        return data;
    }

    cacheInMemory() {
        if (this.inMemoryCache) return this.inMemoryCache;
        this.setState({ ...this.state, fallback: true });
        const promise = downloadAll(this.params.url);
        promise.catch((err) => { console.warn(err); this.inMemoryCache = null; });
        promise.then(async (all) => {
            const zip = await this.prepare();
            if (!this.storage) return;
            this.state.entryNames.forEach((name) => {
                const { offset, size } = zip.getRange(name);
                this.storage.putFragment(name, all.slice(offset, offset + size + 1)).catch(console.warn);
            });
        }).catch(() => {});
        return this.inMemoryCache = promise;
    }

    setState(state) {
        this.state = state;
        this.params.onUpdateState(state);
    }
}
