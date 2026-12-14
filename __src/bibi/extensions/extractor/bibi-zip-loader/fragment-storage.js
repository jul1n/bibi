/*!
 * Bibi Zip Loader — IndexedDB cache of downloaded fragments.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */

const DB_VERSION = 23; // v40: flush any stale pre-v40 :eocd/:cd fragments
const LIVE_FRAGMENT_COUNT = 1000;
const LIVE_FRAGMENT_AGE = 1000 * 60 * 60; // 1 hour
const FRAGMENTS = 'fragment';
const GROUPS = 'group';

const promisify = (request) => new Promise((res, rej) => {
    request.onerror = () => rej(request.error);
    request.onsuccess = () => res(request.result);
});

const forEachCursor = (request, ondata) => new Promise((res, rej) => {
    request.onerror = () => rej(request.error);
    request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return res();
        if (ondata(cursor)) res(); else cursor.continue();
    };
});

export default class FragmentStorage {
    constructor({ url, forceKeepCache }) {
        this.url = url;
        this.forceKeepCache = forceKeepCache;
        this.prepare = (async () => {
            const request = indexedDB.open('lszr', DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (db.objectStoreNames.contains(FRAGMENTS)) db.deleteObjectStore(FRAGMENTS);
                if (db.objectStoreNames.contains(GROUPS)) db.deleteObjectStore(GROUPS);
                db.createObjectStore(FRAGMENTS).createIndex('time', 'time', { unique: false });
                db.createObjectStore(GROUPS).createIndex('time', 'time', { unique: false });
            };
            const db = await promisify(request);
            if (!this.forceKeepCache) this.clearExpired(db).catch(console.warn);
            return db;
        })();
        this.prepare.catch(() => {});
    }

    key(name) { return this.url + ':' + name; }

    async getFragment(name, signal) {
        const db = await this.prepare.catch(() => null);
        if (!db) return undefined;
        try {
            const tx = db.transaction([FRAGMENTS, GROUPS], 'readwrite');
            const onAbort = () => { try { tx.abort(); } catch (e) {} };
            if (signal) signal.addEventListener('abort', onAbort, { once: true });
            const result = await promisify(tx.objectStore(FRAGMENTS).get(this.key(name)));
            if (signal) signal.removeEventListener('abort', onAbort);
            if (!result) return undefined;
            promisify(tx.objectStore(GROUPS).put({ time: Date.now() }, this.url)).catch(console.warn);
            return result.buffer;
        } catch (err) {
            if (!err || err.name !== 'AbortError') console.error(err);
            return undefined;
        }
    }

    async putFragment(name, buffer) {
        const db = await this.prepare.catch(() => null);
        if (!db) return;
        try {
            const tx = db.transaction([FRAGMENTS, GROUPS], 'readwrite');
            await Promise.all([
                promisify(tx.objectStore(FRAGMENTS).put({ buffer, time: Date.now() }, this.key(name))),
                promisify(tx.objectStore(GROUPS).put({ time: Date.now() }, this.url)),
            ]);
        } catch (err) {
            console.error(err);
        }
    }

    async clearExpired(db) {
        const expire = Date.now() - LIVE_FRAGMENT_AGE;
        const tx = db.transaction([FRAGMENTS, GROUPS], 'readwrite');
        const fragmentTimes = tx.objectStore(FRAGMENTS).index('time');
        const groupTimes = tx.objectStore(GROUPS).index('time');
        const urls = [this.url];
        let deleteCount = (await promisify(fragmentTimes.count())) - LIVE_FRAGMENT_COUNT;
        if (deleteCount < 1) return;
        await forEachCursor(groupTimes.openCursor(), (cursor) => {
            const key = cursor.primaryKey;
            if (key === this.url) return;
            if (cursor.value.time > expire) { urls.push(key); return; }
            cursor.delete();
        });
        await forEachCursor(fragmentTimes.openCursor(), (cursor) => {
            const key = cursor.primaryKey;
            if (urls.some((u) => key.startsWith(u))) return;
            if (deleteCount < 0) return true;
            cursor.delete();
            deleteCount--;
        });
    }
}
