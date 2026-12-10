/*!
 * Bibi Zip Loader — HTTP range downloader.
 * Port of bibi-zip-loader 0.9.0 (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape).
 */
import { RangeNotSupportedError, throwIfAbort } from './shared.js';

/** @returns {Promise<[ArrayBuffer, number]>} the bytes and their absolute offset */
export async function downloadRange(url, range, signal) {
    throwIfAbort(signal);
    const controller = new AbortController();
    if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });
    const res = await fetch(url, { headers: { Range: range }, mode: 'cors', credentials: 'omit', signal: controller.signal });
    if (res.status !== 206) {
        controller.abort();
        throw new RangeNotSupportedError();
    }
    const contentRange = res.headers.get('Content-Range');
    const byteRange = contentRange && contentRange.match(/bytes (\d+)/);
    if (!byteRange) {
        controller.abort();
        throw new Error('Content-Range not found.');
    }
    return [await res.arrayBuffer(), parseInt(byteRange[1], 10)];
}

export async function downloadAll(url, signal) {
    throwIfAbort(signal);
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
    if (!res.ok) throw new Error('Get request failed. status code: ' + res.status);
    return res.arrayBuffer();
}
