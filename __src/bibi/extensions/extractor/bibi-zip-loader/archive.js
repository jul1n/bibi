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
            let eocdCacheData = this.storage && await this.storage.getFragment(EOCD_ENTRY_NAME);
            let cdCacheData = this.storage && await this.storage.getFragment(CD_ENTRY_NAME);
            let eocdData = eocdCacheData;
            let cdData = cdCacheData;
            let lastChunk = null;
            let inMemoryCache = null;
            let zip = null;

            if (eocdData) {
                try {
                    zip = new ZipReader(new Uint8Array(eocdData));
                } catch (_) {
                    // Cached :eocd in IndexedDB is stale or corrupt: ignore cache and re-fetch fresh.
                    eocdCacheData = null;
                    cdCacheData = null;
                    eocdData = null;
                    cdData = null;
                }
            }

            if (!zip) {
                try {
                    if (this.params.forceInMemoryCache) throw new RangeNotSupportedError();
                    lastChunk = await downloadRange(this.params.url, 'bytes=-' + TAIL_SIZE);
                    eocdData = lastChunk[0];
                    zip = new ZipReader(new Uint8Array(eocdData));
                } catch (err) {
                    // Range unsupported, proxy/carrier range glitch, or EOCD outside last 65 KiB:
                    // fall back cleanly to a full GET and scan tail then full buffer.
                    const isParseErr = /ParseEOCDError|Data length invalid/i.test(String(err));
                    if (!(err instanceof RangeNotSupportedError) && !isParseErr) throw err;
                    inMemoryCache = await this.cacheInMemory({ skipFragmentDump: true });
                    const fullBytes = new Uint8Array(inMemoryCache);
                    const start = Math.max(0, fullBytes.byteLength - TAIL_SIZE);
                    try {
                        zip = new ZipReader(fullBytes.subarray(start));
                        eocdData = inMemoryCache.slice(start);
                        lastChunk = [eocdData, start];
                    } catch (_) {
                        zip = new ZipReader(fullBytes);
                        eocdData = inMemoryCache;
                        lastChunk = [inMemoryCache, 0];
                    }
                    cdData = null;
                }
            }

            if (!eocdCacheData && lastChunk) {
                const { offset, size } = zip.eocdRange;
                eocdData = lastChunk[0].slice(offset, offset + size);
                if (this.storage) await this.storage.putFragment(EOCD_ENTRY_NAME, eocdData).catch(console.warn);
            }

            const fetchCd = async () => {
                const { offset, size } = zip.cdRange;
                if (lastChunk && offset >= lastChunk[1]) { // equal: the directory starts exactly at the chunk
                    const start = offset - lastChunk[1];
                    return lastChunk[0].slice(start, start + size);
                }
                if (inMemoryCache) {
                    return inMemoryCache.slice(offset, offset + size + 1);
                }
                try {
                    const [buf] = await downloadRange(this.params.url, `bytes=${offset}-${offset + size}`);
                    return buf;
                } catch (err) {
                    if (!(err instanceof RangeNotSupportedError)) throw err;
                    inMemoryCache = await this.cacheInMemory({ skipFragmentDump: true });
                    return inMemoryCache.slice(offset, offset + size + 1);
                }
            };

            if (!cdData) {
                cdData = await fetchCd();
                if (this.storage) await this.storage.putFragment(CD_ENTRY_NAME, cdData).catch(console.warn);
            }

            let entryNames;
            try {
                entryNames = zip.parseCD(new Uint8Array(cdData));
            } catch (err) {
                // Retry once from full buffer if cached or range-fetched central directory was corrupt.
                if (!inMemoryCache) {
                    inMemoryCache = await this.cacheInMemory({ skipFragmentDump: true });
                    const { offset, size } = zip.cdRange;
                    cdData = inMemoryCache.slice(offset, offset + size + 1);
                    entryNames = zip.parseCD(new Uint8Array(cdData));
                    if (this.storage) await this.storage.putFragment(CD_ENTRY_NAME, cdData).catch(console.warn);
                } else {
                    throw err;
                }
            }

            const archiveSize = (zip.cdRange.offset || 0) + (zip.cdRange.size || 0) + (zip.eocdRange.size || 0);
            this.state = { entryNames, fallback: !!inMemoryCache, archiveSize };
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

    async loadAll(maxBytes) {
        await this.prepare();
        if (this.state.fallback || this.inMemoryCache) return true;
        if (maxBytes && this.state.archiveSize > maxBytes) return false;
        await this.cacheInMemory({ skipFragmentDump: true });
        return true;
    }

    cacheInMemory(opts) {
        if (this.inMemoryCache) return this.inMemoryCache;
        this.setState({ ...this.state, fallback: true });
        const promise = downloadAll(this.params.url);
        promise.catch((err) => { console.warn(err); this.inMemoryCache = null; this.state.fallback = false; });
        if (!opts || !opts.skipFragmentDump) {
            promise.then(async (all) => {
                const zip = await this.prepare();
                if (!this.storage) return;
                this.state.entryNames.forEach((name) => {
                    const { offset, size } = zip.getRange(name);
                    this.storage.putFragment(name, all.slice(offset, offset + size + 1)).catch(console.warn);
                });
            }).catch(() => {});
        }
        return this.inMemoryCache = promise;
    }

    setState(state) {
        this.state = state;
        this.params.onUpdateState(state);
    }
}
