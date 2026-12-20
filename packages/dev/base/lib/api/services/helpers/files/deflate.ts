import {
    ADLER_BYTES,
    ADLER_CHUNK,
    ADLER_HIGH_SHIFT,
    ADLER_MODULUS,
    BLOCK_HEADER_BITS,
    DEFLATE_HEADROOM,
    FINAL_FIXED_BLOCK,
    FIXED_DISTANCE_CODE_BITS,
    FIXED_LITERAL_RUNS,
    HASH_MASK,
    HASH_SHIFT,
    HASH_SIZE,
    MAX_CHAIN,
    MAX_MATCH,
    MIN_MATCH,
    WINDOW_MASK,
    WINDOW_SIZE,
    WORST_BITS_PER_BYTE,
    ZLIB_HEADER,
} from "./deflate.constants";
import { BYTE_BITS, DISTANCE_BASE, DISTANCE_EXTRA, END_OF_BLOCK, FIRST_LENGTH_SYMBOL, LENGTH_BASE, LENGTH_EXTRA, LITERAL_LENGTH_SYMBOLS } from "./inflate.constants";
import type { FixedCodes } from "./deflate-types";

const BYTE_MASK = (1 << BYTE_BITS) - 1;

let fixedCodes: FixedCodes | undefined;

function reversed(code: number, bits: number): number {
    let result = 0;
    for (let bit = 0; bit < bits; bit++) {
        result = (result << 1) | ((code >>> bit) & 1);
    }
    return result;
}

function buildFixedCodes(): FixedCodes {
    const literalCodes = new Uint16Array(LITERAL_LENGTH_SYMBOLS);
    const literalBits = new Uint8Array(LITERAL_LENGTH_SYMBOLS);
    for (const run of FIXED_LITERAL_RUNS) {
        for (let symbol = run.first; symbol <= run.last; symbol++) {
            literalCodes[symbol] = reversed(run.code + symbol - run.first, run.bits);
            literalBits[symbol] = run.bits;
        }
    }
    const distanceCodes = DISTANCE_BASE.map((_, symbol) => reversed(symbol, FIXED_DISTANCE_CODE_BITS));
    const lengthSymbols = new Uint8Array(MAX_MATCH + 1);
    LENGTH_BASE.forEach((base, symbol) => {
        const last = Math.min(MAX_MATCH, base + (1 << LENGTH_EXTRA[symbol]!) - 1);
        for (let length = base; length <= last; length++) {
            lengthSymbols[length] = symbol;
        }
    });
    const distanceSymbols = new Uint8Array(WINDOW_SIZE + 1);
    DISTANCE_BASE.forEach((base, symbol) => {
        const last = Math.min(WINDOW_SIZE, base + (1 << DISTANCE_EXTRA[symbol]!) - 1);
        for (let distance = base; distance <= last; distance++) {
            distanceSymbols[distance] = symbol;
        }
    });
    return { literalCodes, literalBits, distanceCodes, lengthSymbols, distanceSymbols };
}

class BitWriter {
    readonly bytes: Uint8Array;
    private length = 0;
    private bits = 0;
    private count = 0;

    constructor(capacity: number) {
        this.bytes = new Uint8Array(capacity);
    }

    write(value: number, count: number): void {
        this.bits |= value << this.count;
        this.count += count;
        while (this.count >= BYTE_BITS) {
            this.bytes[this.length++] = this.bits & BYTE_MASK;
            this.bits >>>= BYTE_BITS;
            this.count -= BYTE_BITS;
        }
    }

    finish(): Uint8Array {
        if (this.count > 0) {
            this.bytes[this.length++] = this.bits & BYTE_MASK;
        }
        return this.bytes.slice(0, this.length);
    }
}

function hashAt(data: Uint8Array, at: number): number {
    return ((data[at]! << (HASH_SHIFT * 2)) ^ (data[at + 1]! << HASH_SHIFT) ^ data[at + 2]!) & HASH_MASK;
}

function writeMatch(writer: BitWriter, codes: FixedCodes, length: number, distance: number): void {
    const lengthSymbol = codes.lengthSymbols[length]!;
    const symbol = FIRST_LENGTH_SYMBOL + lengthSymbol;
    writer.write(codes.literalCodes[symbol]!, codes.literalBits[symbol]!);
    writer.write(length - LENGTH_BASE[lengthSymbol]!, LENGTH_EXTRA[lengthSymbol]!);
    const distanceSymbol = codes.distanceSymbols[distance]!;
    writer.write(codes.distanceCodes[distanceSymbol]!, FIXED_DISTANCE_CODE_BITS);
    writer.write(distance - DISTANCE_BASE[distanceSymbol]!, DISTANCE_EXTRA[distanceSymbol]!);
}

export function deflateRaw(data: Uint8Array, matchChain = MAX_CHAIN): Uint8Array {
    const codes = (fixedCodes ??= buildFixedCodes());
    const writer = new BitWriter(Math.ceil((data.length * WORST_BITS_PER_BYTE) / BYTE_BITS) + DEFLATE_HEADROOM);
    writer.write(FINAL_FIXED_BLOCK, BLOCK_HEADER_BITS);
    const head = new Int32Array(HASH_SIZE).fill(-1);
    const previous = new Int32Array(WINDOW_SIZE).fill(-1);
    const insert = (at: number): void => {
        const hash = hashAt(data, at);
        previous[at & WINDOW_MASK] = head[hash]!;
        head[hash] = at;
    };
    let at = 0;
    while (at < data.length) {
        let bestLength = 0;
        let bestDistance = 0;
        if (at + MIN_MATCH <= data.length) {
            const limit = Math.min(MAX_MATCH, data.length - at);
            let candidate = head[hashAt(data, at)]!;
            for (let chain = 0; chain < matchChain && candidate >= 0 && at - candidate <= WINDOW_SIZE; chain++) {
                let length = 0;
                while (length < limit && data[candidate + length] === data[at + length]) {
                    length++;
                }
                if (length > bestLength) {
                    bestLength = length;
                    bestDistance = at - candidate;
                    if (length === limit) {
                        break;
                    }
                }
                const next = previous[candidate & WINDOW_MASK]!;
                if (next >= candidate) {
                    break;
                }
                candidate = next;
            }
            insert(at);
        }
        if (bestLength >= MIN_MATCH) {
            writeMatch(writer, codes, bestLength, bestDistance);
            const end = Math.min(at + bestLength, data.length - MIN_MATCH + 1);
            for (let skipped = at + 1; skipped < end; skipped++) {
                insert(skipped);
            }
            at += bestLength;
        } else {
            const literal = data[at]!;
            writer.write(codes.literalCodes[literal]!, codes.literalBits[literal]!);
            at++;
        }
    }
    writer.write(codes.literalCodes[END_OF_BLOCK]!, codes.literalBits[END_OF_BLOCK]!);
    return writer.finish();
}

export function adler32(data: Uint8Array): number {
    let low = 1;
    let high = 0;
    for (let at = 0; at < data.length;) {
        const end = Math.min(at + ADLER_CHUNK, data.length);
        for (; at < end; at++) {
            low += data[at]!;
            high += low;
        }
        low %= ADLER_MODULUS;
        high %= ADLER_MODULUS;
    }
    return ((high << ADLER_HIGH_SHIFT) | low) >>> 0;
}

export function zlibDeflated(data: Uint8Array, matchChain = MAX_CHAIN): Uint8Array {
    const stream = deflateRaw(data, matchChain);
    const wrapped = new Uint8Array(ZLIB_HEADER.length + stream.length + ADLER_BYTES);
    wrapped.set(ZLIB_HEADER, 0);
    wrapped.set(stream, ZLIB_HEADER.length);
    new DataView(wrapped.buffer).setUint32(ZLIB_HEADER.length + stream.length, adler32(data));
    return wrapped;
}
