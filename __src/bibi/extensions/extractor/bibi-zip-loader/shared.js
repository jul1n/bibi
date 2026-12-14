/*!
 * Bibi Zip Loader — shared helpers.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */

export const MessageType = Object.freeze({
    INIT: 'INIT',
    GET_DATA: 'GET_DATA',
    ABORT_DATA: 'ABORT_DATA',
    UPDATE_STATE: 'UPDATE_STATE',
    LOAD_ALL: 'LOAD_ALL',
});

/** A promise that can be settled later from another promise or from a worker message. */
export function createResolver() {
    let resolve, reject;
    const resolver = new Promise((res, rej) => { resolve = res; reject = rej; });
    resolver.attachPromise = (promise) => promise.then(resolve, reject);
    resolver.attachMessage = ({ error, payload }) => error ? reject(payload) : resolve(payload);
    return resolver;
}

export class RangeNotSupportedError extends Error {
    constructor() { super('RangeNotSupportedError'); }
}

export function throwIfAbort(signal) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
}
