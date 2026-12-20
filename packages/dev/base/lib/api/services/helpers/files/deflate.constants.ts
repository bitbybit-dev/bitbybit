export const WINDOW_SIZE = 32768;
export const WINDOW_MASK = WINDOW_SIZE - 1;
export const HASH_BITS = 15;
export const HASH_SIZE = 1 << HASH_BITS;
export const HASH_MASK = HASH_SIZE - 1;
export const HASH_SHIFT = 5;
export const MIN_MATCH = 3;
export const MAX_MATCH = 258;
export const MAX_CHAIN = 64;
export const FINAL_FIXED_BLOCK = 3;
export const BLOCK_HEADER_BITS = 3;
export const FIXED_DISTANCE_CODE_BITS = 5;
export const FIXED_LITERAL_RUNS = [
    { last: 143, first: 0, code: 0x30, bits: 8 },
    { last: 255, first: 144, code: 0x190, bits: 9 },
    { last: 279, first: 256, code: 0, bits: 7 },
    { last: 287, first: 280, code: 0xc0, bits: 8 },
] as const;
export const ZLIB_HEADER = Uint8Array.of(0x78, 0x01);
export const ADLER_MODULUS = 65521;
export const ADLER_CHUNK = 5552;
export const ADLER_HIGH_SHIFT = 16;
export const ADLER_BYTES = 4;
export const DEFLATE_HEADROOM = 64;
export const WORST_BITS_PER_BYTE = 9;
