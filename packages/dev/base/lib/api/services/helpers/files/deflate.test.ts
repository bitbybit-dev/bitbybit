import { inflateRawSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { adler32, deflateRaw, zlibDeflated } from "./deflate";
import { inflateRaw } from "./inflate";

const TEXT = new TextEncoder().encode("#12=IFCWALL('2O2Fr$t4X7Zf8NOew3FLOH',#5,'Wall-001',$,$,#40,#88,$,.STANDARD.);\n".repeat(200));

const POINTS = new TextEncoder().encode(Array.from({ length: 400 }, (_, at) => `#${at}=IFCCARTESIANPOINT((${at % 7}.${at % 13},${at % 11}.5,${at % 5}.25));\n`).join(""));

function noise(length: number, seed: number): Uint8Array {
    const bytes = new Uint8Array(length);
    let state = seed;
    for (let at = 0; at < length; at++) {
        state = (state * 1103515245 + 12345) >>> 0;
        bytes[at] = state >>> 24;
    }
    return bytes;
}

function transparentRows(width: number, height: number): Uint8Array {
    const bytes = new Uint8Array(height * (1 + width * 4));
    for (let row = 0; row < height; row++) {
        const start = row * (1 + width * 4) + 1 + Math.floor(width / 2) * 4;
        bytes.set([20, 30, 40, 255], start);
    }
    return bytes;
}

describe("deflate", () => {
    it("should write data zlib reads back byte for byte", () => {
        // Arrange
        const inputs = [TEXT, noise(70000, 7), transparentRows(300, 40), new Uint8Array(0), Uint8Array.of(9)];

        // Act
        const outputs = inputs.map(input => deflateRaw(input));

        // Assert
        outputs.forEach((output, index) => expect(new Uint8Array(inflateRawSync(output))).toEqual(inputs[index]));
    });

    it("should write data base's own inflate reads back", () => {
        // Arrange
        const input = transparentRows(512, 64);

        // Act
        const output = deflateRaw(input);

        // Assert
        expect(inflateRaw(output)).toEqual(input);
    });

    it("should shrink long runs of repeated bytes to a small share of their size", () => {
        // Arrange
        const input = transparentRows(1024, 256);

        // Act
        const output = deflateRaw(input);

        // Assert
        expect(output.length).toBeLessThan(input.length / 40);
    });

    it("should use matches as far back as the window allows and no further", () => {
        // Arrange
        const block = noise(1000, 3);
        const input = new Uint8Array(40000);
        input.set(block, 0);
        input.set(noise(30000, 5), 1000);
        input.set(block, 32000);
        input.set(block, 39000);

        // Act
        const output = deflateRaw(input);

        // Assert
        expect(new Uint8Array(inflateRawSync(output))).toEqual(input);
    });

    it("should search as many earlier matches as the match chain allows, 64 when not told", () => {
        // Arrange
        const input = POINTS;

        // Act
        const outputs = [deflateRaw(input), deflateRaw(input, 64), deflateRaw(input, 8), deflateRaw(input, 1)];

        // Assert
        expect(outputs[1]).toEqual(outputs[0]);
        expect(outputs[2]!.length).toBeGreaterThan(outputs[0]!.length);
        expect(outputs[3]!.length).toBeGreaterThan(outputs[2]!.length);
        outputs.forEach(output => expect(new Uint8Array(inflateRawSync(output))).toEqual(input));
    });

    it("should wrap a stream searched with the match chain it is given", () => {
        // Arrange
        const input = POINTS;

        // Act
        const wrapped = zlibDeflated(input, 1);

        // Assert
        expect(wrapped.subarray(2, wrapped.length - 4)).toEqual(deflateRaw(input, 1));
        expect(new Uint8Array(inflateSync(wrapped))).toEqual(input);
    });

    it("should not change the bytes it was given", () => {
        // Arrange
        const input = transparentRows(64, 8);
        const before = input.slice();

        // Act
        deflateRaw(input);

        // Assert
        expect(input).toEqual(before);
    });

    it("should wrap the stream with a zlib header and the adler-32 of the data", () => {
        // Arrange
        const input = TEXT;

        // Act
        const wrapped = zlibDeflated(input);

        // Assert
        expect(Array.from(wrapped.subarray(0, 2))).toEqual([0x78, 0x01]);
        expect(new Uint8Array(inflateSync(wrapped))).toEqual(input);
    });

    it("should give the adler-32 of known inputs", () => {
        // Arrange
        const wikipedia = new TextEncoder().encode("Wikipedia");
        const long = new Uint8Array(20000).fill(255);

        // Act
        const results = [adler32(new Uint8Array(0)), adler32(wikipedia), adler32(long)];

        // Assert
        expect(results[0]).toBe(1);
        expect(results[1]).toBe(0x11e60398);
        expect(results[2]).toBe(0x9f51d664);
    });
});
