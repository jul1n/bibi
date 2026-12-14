/*!
 * Bibi Zip Loader — page side: spreads entry requests over several workers.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */
import { MessageType, createResolver } from './shared.js';

const LANE_MULTIPLY = 4;

class WorkerWrapper {
    constructor(params) {
        this.resolvers = { init: createResolver(), getData: {}, loadAll: null };
        this.onFallback = null;
        this.worker = new Worker(params.worker);
        this.worker.onmessage = (event) => this.onmessage(event);
        this.worker.postMessage({ type: MessageType.INIT, payload: params });
    }

    getState() { return this.resolvers.init; }

    getBuffer(entryName) {
        const exists = this.resolvers.getData[entryName];
        if (exists) return exists;
        const resolver = createResolver();
        this.resolvers.getData[entryName] = resolver;
        this.worker.postMessage({ type: MessageType.GET_DATA, payload: entryName });
        resolver.finally(() => { delete this.resolvers.getData[entryName]; }).catch(() => {});
        return resolver;
    }

    getExistsBuffer(entryName) { return this.resolvers.getData[entryName]; }

    getPendingCount() { return Object.keys(this.resolvers.getData).length; }

    abort(entryName) {
        if (this.resolvers.getData[entryName]) this.worker.postMessage({ type: MessageType.ABORT_DATA, payload: entryName });
    }

    loadAll(maxBytes) {
        if (this.resolvers.loadAll) return this.resolvers.loadAll;
        const resolver = createResolver();
        this.resolvers.loadAll = resolver;
        this.worker.postMessage({ type: MessageType.LOAD_ALL, payload: maxBytes });
        resolver.catch(() => { this.resolvers.loadAll = null; });
        return resolver;
    }

    onmessage({ data: message }) {
        if (message.type === MessageType.INIT) {
            this.resolvers.init.attachMessage(message);
        } else if (message.type === MessageType.GET_DATA) {
            const resolver = this.resolvers.getData[message.meta];
            if (resolver) resolver.attachMessage(message);
        } else if (message.type === MessageType.LOAD_ALL) {
            if (this.resolvers.loadAll) this.resolvers.loadAll.attachMessage(message);
        } else if (message.type === MessageType.UPDATE_STATE) {
            if (this.onFallback) this.onFallback();
        }
    }

    terminate() {
        Object.keys(this.resolvers.getData).forEach((name) => this.abort(name));
        this.worker.terminate();
    }
}

export default class ZipLoader {
    constructor({ url, worker, multiply, forceInMemoryCache, forceKeepCache }) {
        this.url = new URL(url, window.location.href).href;
        this.setupWorkers = (async () => {
            const first = new WorkerWrapper({ url: this.url, worker, forceInMemoryCache, forceKeepCache });
            const state = await first.getState();
            if (state.fallback) return [first];
            first.onFallback = () => this.fallback(first);
            const workers = [first];
            const lanes = (multiply && Math.max(multiply, 1)) || LANE_MULTIPLY;
            for (let i = 1; i < lanes; i++) {
                const coworker = new WorkerWrapper({ url: this.url, worker, forceKeepCache: true });
                coworker.onFallback = () => this.fallback(coworker);
                workers.push(coworker);
            }
            return workers;
        })();
    }

    async getMostFreeWorker() {
        const workers = await this.setupWorkers;
        return workers.reduce((free, w) => (w.getPendingCount() < free.getPendingCount() ? w : free), workers[0]);
    }

    abort = async (entryName) => {
        (await this.setupWorkers).forEach((w) => w.abort(entryName));
    };

    getEntryNames = async () => {
        const workers = await this.setupWorkers;
        return (await workers[0].getState()).entryNames;
    };

    getBuffer = async (entryName) => {
        const workers = await this.setupWorkers;
        for (const w of workers) {
            const exists = w.getExistsBuffer(entryName);
            if (exists) return exists;
        }
        return (await this.getMostFreeWorker()).getBuffer(entryName);
    };

    prefetchAll = () => {
        if (this.prefetching) return this.prefetching;
        const promise = (async () => {
            for (const name of await this.getEntryNames()) await this.getBuffer(name);
        })();
        promise.catch(() => { this.prefetching = null; });
        return this.prefetching = promise;
    };

    loadAll = async (maxBytes) => {
        const workers = await this.setupWorkers;
        if (!workers.length) return false;
        return workers[0].loadAll(maxBytes).catch(() => false);
    };

    fallback(worker) {
        this.setupWorkers = this.setupWorkers
            .then((workers) => workers.filter((w) => w !== worker))
            .then((others) => {
                others.forEach((w) => {
                    const pending = Object.values(w.resolvers.getData);
                    if (!pending.length) { w.terminate(); return; }
                    Promise.allSettled(pending).then(() => w.terminate());
                });
            })
            .then(() => [worker]);
    }
}
