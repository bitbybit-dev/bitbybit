import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { base64Of } from "./base64";
import { crc32 } from "./crc32";
import { zlibDeflated } from "./deflate";
import { pngLinkOf, pngOf } from "./png";

interface PngChunk {
    readonly type: string;
    readonly data: Uint8Array;
    readonly crcMatches: boolean;
}

function chunksOf(png: Uint8Array): PngChunk[] {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const chunks: PngChunk[] = [];
    let at = 8;
    while (at < png.length) {
        const length = view.getUint32(at);
        const typed = png.subarray(at + 4, at + 8 + length);
        chunks.push({
            type: new TextDecoder().decode(png.subarray(at + 4, at + 8)),
            data: png.subarray(at + 8, at + 8 + length),
            crcMatches: crc32(typed) === view.getUint32(at + 8 + length),
        });
        at += 12 + length;
    }
    return chunks;
}

function pixelsOf(width: number, height: number): Uint8Array {
    const pixels = new Uint8Array(width * height * 4);
    for (let at = 0; at < width * height; at++) {
        pixels.set([at % 256, (at * 7) % 256, 200, at % 3 === 0 ? 0 : 255], at * 4);
    }
    return pixels;
}

describe("png", () => {
    it("should start with the PNG signature and hold a header, the image data and an end, each with its CRC", () => {
        // Arrange
        const pixels = pixelsOf(5, 3);

        // Act
        const png = pngOf({ width: 5, height: 3, pixels });

        // Assert
        expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
        const chunks = chunksOf(png);
        expect(chunks.map(chunk => chunk.type)).toEqual(["IHDR", "IDAT", "IEND"]);
        expect(chunks.every(chunk => chunk.crcMatches)).toBe(true);
    });

    it("should describe an image of 8-bit RGBA pixels of the given size, not interlaced", () => {
        // Arrange
        const pixels = pixelsOf(300, 2);

        // Act
        const header = chunksOf(pngOf({ width: 300, height: 2, pixels }))[0]!.data;

        // Assert
        const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
        expect(view.getUint32(0)).toBe(300);
        expect(view.getUint32(4)).toBe(2);
        expect(Array.from(header.subarray(8))).toEqual([8, 6, 0, 0, 0]);
    });

    it("should hold every row unfiltered, so the pixels read back exactly", () => {
        // Arrange
        const width = 7;
        const height = 4;
        const pixels = pixelsOf(width, height);

        // Act
        const data = new Uint8Array(inflateSync(chunksOf(pngOf({ width, height, pixels }))[1]!.data));

        // Assert
        expect(data.length).toBe(height * (1 + width * 4));
        for (let row = 0; row < height; row++) {
            const start = row * (1 + width * 4);
            expect(data[start]).toBe(0);
            expect(data.subarray(start + 1, start + 1 + width * 4)).toEqual(pixels.subarray(row * width * 4, (row + 1) * width * 4));
        }
    });

    it("should compress the rows with the match chain it is given, the default one when not told", () => {
        // Arrange
        const width = 64;
        const height = 32;
        const pixels = pixelsOf(width, height);
        const rows = new Uint8Array(inflateSync(chunksOf(pngOf({ width, height, pixels }))[1]!.data));

        // Act
        const data = [pngOf({ width, height, pixels }), pngOf({ width, height, pixels }, 1)].map(png => chunksOf(png)[1]!.data);

        // Assert
        expect(data[0]).toEqual(zlibDeflated(rows));
        expect(data[1]).toEqual(zlibDeflated(rows, 1));
        expect(data[1]).not.toEqual(data[0]);
    });

    it("should give the file as a data link of base64 text", () => {
        // Arrange
        const image = { width: 2, height: 2, pixels: pixelsOf(2, 2) };

        // Act
        const link = pngLinkOf(pngOf(image));

        // Assert
        expect(link).toBe(`data:image/png;base64,${Buffer.from(pngOf(image)).toString("base64")}`);
    });
});

describe("base64", () => {
    it("should write the same text as node's encoder for every length remainder", () => {
        // Arrange
        const inputs = [0, 1, 2, 3, 4, 5, 255, 1000].map(length => Uint8Array.from({ length }, (_, at) => (at * 37 + 11) % 256));

        // Act
        const texts = inputs.map(input => base64Of(input));

        // Assert
        texts.forEach((text, index) => expect(text).toBe(Buffer.from(inputs[index]!).toString("base64")));
    });
});
