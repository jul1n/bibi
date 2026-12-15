/*!
 * Bibi Zip Loader — ZIP reader.
 * JavaScript port of the Rust/WASM reader of bibi-zip-loader 0.9.0
 * (https://github.com/lunascape/bibi-zip-loader, MIT © 2019 Lunascape),
 * relying on native browser APIs: DecompressionStream ('deflate-raw')
 * for inflating and TextDecoder ('shift_jis') for legacy file names.
 */

const LFH_SIGNATURE = 0x04034b50;
const CD_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;
const EOCD_MIN_SIZE = 22;

const METHOD_STORED = 0;
const METHOD_DEFLATED = 8;

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
let sjisDecoder = null;

function decodeFileName(bytes, isUtf8) {
    if (isUtf8) return utf8Decoder.decode(bytes);
    // Pre-UTF-8 archives (mostly Japanese tools) use Shift_JIS, like the original reader.
    if (!sjisDecoder) sjisDecoder = new TextDecoder('shift_jis', { fatal: true });
    return sjisDecoder.decode(bytes);
}

// Browsers before Chrome 103, Firefox 113 and Safari 16.4 cannot inflate ZIP data natively: say so plainly
// instead of a technical error (the message is shown to the reader as text).
const OLD_BROWSER_MESSAGE = /^fr/i.test((typeof navigator != 'undefined' && navigator.language) || '')
    ? 'Ce navigateur est trop ancien pour ouvrir ce livre : il faut au moins Chrome 103, Edge 103, Firefox 113 ou Safari 16.4.'
    : 'This browser is too old to open this book: Chrome 103, Edge 103, Firefox 113 or Safari 16.4 at least is needed.';

function newInflater() {
    try {
        if (typeof DecompressionStream == 'function') return new DecompressionStream('deflate-raw');
    } catch (_) { /* "deflate-raw" unknown to this browser */ }
    throw new Error(OLD_BROWSER_MESSAGE);
}

async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(newInflater());
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export default class ZipReader {
    /** @param {Uint8Array} tail The last bytes of the archive (at least the EOCD record). */
    constructor(tail) {
        if (tail.byteLength < EOCD_MIN_SIZE) throw new Error('Data length invalid.');
        const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
        let pos = -1;
        let fallbackPos = -1;
        for (let p = tail.byteLength - EOCD_MIN_SIZE; p >= 0; p--) {
            if (view.getUint32(p, true) !== EOCD_SIGNATURE) continue;
            const cLen = view.getUint16(p + 20, true);
            if (p + EOCD_MIN_SIZE + cLen === tail.byteLength) {
                pos = p;
                break;
            }
            if (fallbackPos < 0 && p + EOCD_MIN_SIZE + cLen <= tail.byteLength) {
                fallbackPos = p;
            }
        }
        if (pos < 0) pos = fallbackPos;
        if (pos < 0) throw new Error('ParseEOCDError: InvalidSignature');

        const numberOfThisDisk = view.getUint16(pos + 4, true);
        const diskWithCD = view.getUint16(pos + 6, true);
        if (numberOfThisDisk === 0xFFFF) throw new Error('ZIP64 is not supported.');
        if (numberOfThisDisk !== 0 || diskWithCD !== 0) throw new Error('Disk split is not supported.');
        const commentLength = view.getUint16(pos + 20, true);

        this.eocd = {
            totalEntries: view.getUint16(pos + 10, true),
            cdSize: view.getUint32(pos + 12, true),
            cdOffset: view.getUint32(pos + 16, true),
            offset: pos,
            size: EOCD_MIN_SIZE + commentLength,
        };
        this.entries = [];
    }

    /** Range of the EOCD record, relative to the tail passed to the constructor. */
    get eocdRange() { return { offset: this.eocd.offset, size: this.eocd.size }; }

    /** Absolute range of the central directory in the archive. */
    get cdRange() { return { offset: this.eocd.cdOffset, size: this.eocd.cdSize }; }

    /** @param {Uint8Array} cd The central directory. @returns {string[]} entry names */
    parseCD(cd) {
        const view = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
        const entries = [];
        let pos = 0;
        while (entries.length < this.eocd.totalEntries) {
            if (view.getUint32(pos, true) !== CD_SIGNATURE) throw new Error('ParseCDError: InvalidSignature');
            const flags = view.getUint16(pos + 8, true);
            const nameLength = view.getUint16(pos + 28, true);
            const extraLength = view.getUint16(pos + 30, true);
            const commentLength = view.getUint16(pos + 32, true);
            const isUtf8 = (flags & 0x0800) !== 0;
            let name;
            try {
                name = decodeFileName(cd.subarray(pos + 46, pos + 46 + nameLength), isUtf8);
            } catch (e) {
                throw new Error('ParseCDError: FileNameConversionError');
            }
            entries.push({
                name,
                isEncrypted: (flags & 1) === 1,
                method: view.getUint16(pos + 10, true),
                crc32: view.getUint32(pos + 16, true),
                compressedSize: view.getUint32(pos + 20, true),
                uncompressedSize: view.getUint32(pos + 24, true),
                localHeaderOffset: view.getUint32(pos + 42, true),
            });
            pos += 46 + nameLength + extraLength + commentLength;
        }
        this.entries = entries;
        return entries.map(e => e.name);
    }

    findEntry(name) {
        const entry = this.entries.find(e => e.name === name);
        if (!entry) throw new Error('Entry not found: ' + name);
        return entry;
    }

    /**
     * Absolute range holding the local header + data of an entry: from its local header
     * to the byte before the next local header (or the central directory).
     * "size" is inclusive-end minus start, as in the original reader.
     */
    getRange(name) {
        const entry = this.findEntry(name);
        let end = this.eocd.cdOffset;
        for (const next of this.entries) {
            if (next.localHeaderOffset > entry.localHeaderOffset && next.localHeaderOffset < end) end = next.localHeaderOffset;
        }
        return { offset: entry.localHeaderOffset, size: end - entry.localHeaderOffset - 1 };
    }

    /** Opens a complete archive already in memory (used by at-once.js for local EPUBs). */
    static fromBuffer(bytes) {
        const tailStart = Math.max(0, bytes.byteLength - 65557);
        let reader;
        try {
            reader = new ZipReader(bytes.subarray(tailStart));
        } catch (err) {
            if (tailStart === 0) throw err;
            reader = new ZipReader(bytes);
        }
        const { offset, size } = reader.cdRange;
        if (offset + size > bytes.byteLength) throw new Error('ParseCDError: OutOfBounds');
        reader.parseCD(bytes.subarray(offset, offset + size));
        return reader;
    }

    /** Extracts one entry directly from a complete archive buffer in O(1). */
    async readEntryFromBuffer(bytes, entry) {
        if (entry.isEncrypted) throw new Error('encrypted.');
        const pos = entry.localHeaderOffset;
        if (pos + 30 > bytes.byteLength) throw new Error('LoadFileError: OutOfBounds');
        const view = new DataView(bytes.buffer, bytes.byteOffset + pos, bytes.byteLength - pos);
        if (view.getUint32(0, true) !== LFH_SIGNATURE) throw new Error('LoadFileError: UnmatchHeader');
        const nameLength = view.getUint16(26, true);
        const extraLength = view.getUint16(28, true);
        const start = pos + 30 + nameLength + extraLength;
        const end = start + entry.compressedSize;
        if (end > bytes.byteLength) throw new Error('LoadFileError: OutOfBounds');
        const raw = bytes.subarray(start, end);
        if (entry.method === METHOD_STORED) return raw.slice();
        if (entry.method === METHOD_DEFLATED) return inflateRaw(raw);
        throw new Error('LoadFileError: UnsupportedCompressionMethod: ' + entry.method);
    }

    /** @param {Uint8Array} data Bytes of the range given by getRange(). @returns {Promise<Uint8Array>} */
    async getData(name, data) {
        const entry = this.findEntry(name);
        if (data.byteLength < 30) throw new Error('LoadFileError: OutOfBounds');
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        if (view.getUint32(0, true) !== LFH_SIGNATURE) throw new Error('LoadFileError: UnmatchHeader');
        const flags = view.getUint16(6, true);
        const method = view.getUint16(8, true);
        let crc32 = view.getUint32(14, true);
        let compressedSize = view.getUint32(18, true);
        let uncompressedSize = view.getUint32(22, true);
        const nameLength = view.getUint16(26, true);
        const extraLength = view.getUint16(28, true);
        const start = 30 + nameLength + extraLength;
        if (start > data.byteLength) throw new Error('LoadFileError: OutOfBounds');
        const isUtf8 = (flags & 0x0800) !== 0;
        const isEncrypted = (flags & 1) === 1;
        let localName;
        try {
            localName = decodeFileName(data.subarray(30, 30 + nameLength), isUtf8);
        } catch (e) {
            throw new Error('LoadFileError: FileNameConversionError');
        }
        if (flags & 0x0008) { // Sizes and CRC are in the data descriptor (12 B, or 16 B with optional signature), at the end of the range.
            const fd = data.byteLength - 12;
            if (fd < start) throw new Error('LoadFileError: OutOfBounds');
            crc32 = view.getUint32(fd, true);
            compressedSize = view.getUint32(fd + 4, true);
            uncompressedSize = view.getUint32(fd + 8, true);
        }
        if (localName !== entry.name || crc32 !== entry.crc32 || isEncrypted !== entry.isEncrypted
            || compressedSize !== entry.compressedSize || uncompressedSize !== entry.uncompressedSize) {
            throw new Error('LoadFileError: UnmatchHeader');
        }
        if (isEncrypted) throw new Error('encrypted.');
        if (start + compressedSize > data.byteLength) throw new Error('LoadFileError: OutOfBounds');
        const raw = data.slice(start, start + compressedSize);
        if (method === METHOD_STORED) return raw;
        if (method === METHOD_DEFLATED) return inflateRaw(raw);
        throw new Error('LoadFileError: UnsupportedCompressionMethod: ' + method);
    }
}
