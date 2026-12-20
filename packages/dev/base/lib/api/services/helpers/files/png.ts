import { base64Of } from "./base64";
import { crc32 } from "./crc32";
import { zlibDeflated } from "./deflate";
import {
    PNG_BIT_DEPTH,
    PNG_CHUNK_CRC_BYTES,
    PNG_CHUNK_LENGTH_BYTES,
    PNG_CHUNK_TYPE_BYTES,
    PNG_DATA_LINK_PREFIX,
    PNG_DATA_TYPE,
    PNG_END_TYPE,
    PNG_HEADER_COLOR_AT,
    PNG_HEADER_DEPTH_AT,
    PNG_HEADER_SIZE,
    PNG_HEADER_TYPE,
    PNG_NO_FILTER,
    PNG_RGBA_COLOR_TYPE,
    PNG_SIGNATURE,
    RGBA_CHANNELS,
} from "./png.constants";
import type { RasterImage } from "./png-types";

const encoder = new TextEncoder();

function chunkOf(type: string, data: Uint8Array): Uint8Array {
    const chunk = new Uint8Array(PNG_CHUNK_LENGTH_BYTES + PNG_CHUNK_TYPE_BYTES + data.length + PNG_CHUNK_CRC_BYTES);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set(encoder.encode(type), PNG_CHUNK_LENGTH_BYTES);
    chunk.set(data, PNG_CHUNK_LENGTH_BYTES + PNG_CHUNK_TYPE_BYTES);
    const typed = chunk.subarray(PNG_CHUNK_LENGTH_BYTES, PNG_CHUNK_LENGTH_BYTES + PNG_CHUNK_TYPE_BYTES + data.length);
    view.setUint32(chunk.length - PNG_CHUNK_CRC_BYTES, crc32(typed));
    return chunk;
}

function headerOf(image: RasterImage): Uint8Array {
    const header = new Uint8Array(PNG_HEADER_SIZE);
    const view = new DataView(header.buffer);
    view.setUint32(0, image.width);
    view.setUint32(PNG_CHUNK_LENGTH_BYTES, image.height);
    header[PNG_HEADER_DEPTH_AT] = PNG_BIT_DEPTH;
    header[PNG_HEADER_COLOR_AT] = PNG_RGBA_COLOR_TYPE;
    return header;
}

function rowsOf(image: RasterImage): Uint8Array {
    const rowBytes = image.width * RGBA_CHANNELS;
    const rows = new Uint8Array(image.height * (1 + rowBytes));
    for (let row = 0; row < image.height; row++) {
        const start = row * (1 + rowBytes);
        rows[start] = PNG_NO_FILTER;
        rows.set(image.pixels.subarray(row * rowBytes, (row + 1) * rowBytes), start + 1);
    }
    return rows;
}

export function pngOf(image: RasterImage, matchChain?: number): Uint8Array {
    const chunks = [chunkOf(PNG_HEADER_TYPE, headerOf(image)), chunkOf(PNG_DATA_TYPE, zlibDeflated(rowsOf(image), matchChain)), chunkOf(PNG_END_TYPE, new Uint8Array(0))];
    const file = new Uint8Array(PNG_SIGNATURE.length + chunks.reduce((total, chunk) => total + chunk.length, 0));
    file.set(PNG_SIGNATURE, 0);
    let at = PNG_SIGNATURE.length;
    for (const chunk of chunks) {
        file.set(chunk, at);
        at += chunk.length;
    }
    return file;
}

export function pngLinkOf(png: Uint8Array): string {
    return PNG_DATA_LINK_PREFIX + base64Of(png);
}
