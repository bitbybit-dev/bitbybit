import { describe, expect, it } from "vitest";
import { HOLE, SQUARE, trueTypeFile } from "../files/__test__/truetype-builder";
import type { FixtureGlyph, FixturePoint } from "../files/__test__/truetype-builder";
import { trueTypeFontOf } from "../files/truetype";
import { textImage } from "./text-image";
import type { TextImageSpec } from "./text-image-types";

const SPEC: TextImageSpec = {
    text: "I",
    font: undefined,
    width: 200,
    height: 100,
    color: [10, 20, 30],
    background: [255, 255, 255],
    backgroundOpacity: 0,
    align: "center",
    lineSpacing: 1.4,
    letterSpacing: 0,
    padding: 0.1,
    letterHeight: undefined,
    strokeWidth: 0.1,
};

const FONT = trueTypeFontOf(trueTypeFile({
    capHeight: 700,
    ascender: 800,
    descender: 0,
    glyphs: [
        { advance: 500 },
        { advance: 700, contours: [SQUARE, HOLE] },
        { advance: 300 },
    ],
    map: { 65: 1, 32: 2 },
}));

interface InkBox {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

function alphaAt(pixels: Uint8Array, width: number, column: number, row: number): number {
    return pixels[(row * width + column) * 4 + 3]!;
}

function distinctPixelsOf(pixels: Uint8Array, channels: readonly number[]): number[][] {
    const seen = new Map<string, number[]>();
    for (let at = 0; at < pixels.length; at += 4) {
        const pixel = channels.map(channel => pixels[at + channel]!);
        seen.set(pixel.join(","), pixel);
    }
    return [...seen.values()];
}

function inkBox(image: { readonly width: number; readonly height: number; readonly pixels: Uint8Array }, least = 128): InkBox | undefined {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let row = 0; row < image.height; row++) {
        for (let column = 0; column < image.width; column++) {
            if (alphaAt(image.pixels, image.width, column, row) >= least) {
                left = Math.min(left, column);
                right = Math.max(right, column + 1);
                top = Math.min(top, row);
                bottom = Math.max(bottom, row + 1);
            }
        }
    }
    return left === Infinity ? undefined : { left, right, top, bottom };
}

describe("text image", () => {
    it("should draw text in the built-in line font, centred in the image", () => {
        // Arrange
        const spec = SPEC;

        // Act
        const image = textImage(spec);

        // Assert
        expect(image.width).toBe(200);
        expect(image.height).toBe(100);
        expect(image.pixels.length).toBe(200 * 100 * 4);
        const box = inkBox(image)!;
        expect(Math.abs((box.left + box.right) / 2 - 100)).toBeLessThanOrEqual(1);
        expect(alphaAt(image.pixels, 200, 100, 30)).toBe(255);
    });

    it("should give every pixel the text's colour, with the ink as its alpha", () => {
        // Arrange
        const spec = SPEC;

        // Act
        const image = textImage(spec);

        // Assert
        expect(distinctPixelsOf(image.pixels, [0, 1, 2])).toEqual([[10, 20, 30]]);
    });

    it("should fit the text inside the padding, its advances reaching the padding on the tighter side", () => {
        // Arrange
        const spec = { ...SPEC, text: "HELLO WORLD", width: 400, height: 400 };

        // Act
        const box = inkBox(textImage(spec), 1)!;

        // Assert
        expect(box.left).toBeGreaterThanOrEqual(40);
        expect(box.right).toBeLessThanOrEqual(360);
        expect(box.left).toBeLessThanOrEqual(50);
        expect(box.right).toBeGreaterThanOrEqual(350);
        expect(box.top).toBeGreaterThan(40);
        expect(box.bottom).toBeLessThan(360);
    });

    it("should draw the letters as tall as asked when the text is not fitted", () => {
        // Arrange
        const spec = { ...SPEC, text: "I", letterHeight: 40, strokeWidth: 0.1 };

        // Act
        const box = inkBox(textImage(spec))!;

        // Assert
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(42);
        expect(box.bottom - box.top).toBeLessThanOrEqual(45);
    });

    it("should line shorter lines up at the left, the middle or the right of the longest", () => {
        // Arrange
        const text = "WWWWWW\nI";
        const aligns = ["left", "center", "right"] as const;

        // Act
        const boxes = aligns.map(align => {
            const image = textImage({ ...SPEC, text, align, width: 300, height: 200 });
            const lowerHalf = { width: image.width, height: image.height / 2, pixels: image.pixels.subarray(image.pixels.length / 2) };
            return inkBox(lowerHalf)!;
        });

        // Assert
        const [left, center, right] = boxes.map(box => (box.left + box.right) / 2);
        expect(left!).toBeLessThan(center!);
        expect(center!).toBeLessThan(right!);
        expect(Math.abs(center! - 150)).toBeLessThanOrEqual(1);
    });

    it("should put each line below the one before it", () => {
        // Arrange
        const spec = { ...SPEC, text: "I\nI", width: 100, height: 200 };

        // Act
        const image = textImage(spec);

        // Assert
        const rows = Array.from({ length: 200 }, (_, row) => alphaAt(image.pixels, 100, 50, row) > 128);
        const bands = rows.filter((inked, row) => inked && !rows[row - 1]).length;
        expect(bands).toBe(2);
    });

    it("should leave the image empty, or only its background, when there is no text", () => {
        // Arrange
        const empty = { ...SPEC, text: "" };
        const spaces = { ...SPEC, text: "   ", backgroundOpacity: 1 };

        // Act
        const images = [textImage(empty), textImage(spaces)];

        // Assert
        expect(distinctPixelsOf(images[0]!.pixels, [3])).toEqual([[0]]);
        expect(distinctPixelsOf(images[1]!.pixels, [0, 1, 2, 3])).toEqual([[255, 255, 255, 255]]);
    });

    it("should draw nothing when the padding leaves no room or the letters are asked to have no height", () => {
        // Arrange
        const noRoom = { ...SPEC, width: 100, height: 100, padding: 0.5 };
        const noHeight = { ...SPEC, letterHeight: 0 };

        // Act
        const images = [textImage(noRoom), textImage(noHeight)];

        // Assert
        expect(images.map(image => distinctPixelsOf(image.pixels, [3]))).toEqual([[[0]], [[0]]]);
    });

    it("should fill a TrueType glyph's outline and leave its hole empty", () => {
        // Arrange
        const spec = { ...SPEC, text: "A", font: FONT, width: 100, height: 100, padding: 0 };

        // Act
        const image = textImage(spec);

        // Assert
        const box = inkBox(image)!;
        expect(box.bottom - box.top).toBe(100);
        expect(box.right - box.left).toBeCloseTo(100 * 500 / 700, -0.5);
        expect(alphaAt(image.pixels, 100, 50, 50)).toBe(0);
        expect(alphaAt(image.pixels, 100, box.left + 3, 50)).toBe(255);
    });

    it("should space TrueType glyphs by their advances", () => {
        // Arrange
        const spec = { ...SPEC, text: "A A", font: FONT, width: 340, height: 100, padding: 0 };

        // Act
        const image = textImage(spec);

        // Assert
        const columns = Array.from({ length: 340 }, (_, column) => alphaAt(image.pixels, 340, column, 10) > 128);
        const starts = columns.flatMap((inked, column) => (inked && !columns[column - 1] ? [column] : []));
        expect(starts.length).toBe(2);
        expect(starts[1]! - starts[0]!).toBeCloseTo(100 * (700 + 300) / 700, -0.5);
    });

    it("should fit ink above the cap height, such as an accent, inside the padding", () => {
        // Arrange
        const spec = { ...SPEC, text: "\u00c9", width: 400, height: 200 };

        // Act
        const box = inkBox(textImage(spec), 1)!;

        // Assert
        expect(box.top).toBeGreaterThanOrEqual(20);
        expect(box.bottom).toBeLessThanOrEqual(180);
    });

    it("should fit a TrueType glyph that rises above the cap height inside the padding", () => {
        // Arrange
        const tall: FixturePoint[] = [[0, 0, true], [700, 0, true], [700, 1000, true], [0, 1000, true]];
        const font = trueTypeFontOf(trueTypeFile({ capHeight: 700, ascender: 1000, descender: 0, glyphs: [{ advance: 500 }, { advance: 700, contours: [tall] }], map: { 65: 1 } }));
        const spec = { ...SPEC, text: "A", font, width: 100, height: 100, padding: 0.1 };

        // Act
        const box = inkBox(textImage(spec), 1)!;

        // Assert
        expect(box.top).toBeGreaterThanOrEqual(10);
        expect(box.bottom).toBeLessThanOrEqual(90);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(79);
    });

    it("should refuse text that needs more drawing than an image of its size allows", () => {
        // Arrange
        const comb = Array.from({ length: 200 }, (_, index): FixturePoint => [index * 10, index % 2 === 0 ? 0 : 700, true]);
        const font = trueTypeFontOf(trueTypeFile({ capHeight: 700, descender: 0, glyphs: [{ advance: 500 }, { advance: 0, contours: [comb] }], map: { 65: 1 } }));
        const spec = { ...SPEC, text: "A".repeat(2000), font, letterHeight: 100 };

        // Act & Assert
        expect(() => textImage(spec)).toThrow("`text` needs more drawing than an image of 200 by 100 pixels allows");
    });

    it("should refuse a first line whose many dense letters cost more to measure than an image of its size allows", () => {
        // Arrange
        const dense = Array.from({ length: 60000 }, (): FixturePoint => [5, 5, true]);
        const letters = Array.from({ length: 90 }, (_, index) => 0x4e00 + index);
        const glyphs: FixtureGlyph[] = [{ advance: 500, contours: [dense] }, ...letters.map((): FixtureGlyph => ({ advance: 500, components: [{ glyph: 0, dx: 0, dy: 0 }] }))];
        const font = trueTypeFontOf(trueTypeFile({ capHeight: 700, glyphs, map: Object.fromEntries(letters.map((code, index) => [code, index + 1])) }));
        const spec = { ...SPEC, text: String.fromCharCode(...letters), font, padding: 0.5 };

        // Act & Assert
        expect(() => textImage(spec)).toThrow("`text` needs more drawing than an image of 200 by 100 pixels allows");
    });

    it("should read no outline of a letter below the first line when nothing is drawn", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile({ capHeight: 700, glyphs: [{ advance: 500 }, { advance: 700, contours: [SQUARE] }, { advance: 700, contours: [HOLE] }], map: { 65: 1, 66: 2 } }));

        // Act
        textImage({ ...SPEC, text: "AA\nBB", font, padding: 0.5 });

        // Assert
        expect([...font.kept.glyphs.keys()]).toEqual([1]);
    });

    it("should count the points of outlines too short to draw towards the drawing an image allows", () => {
        // Arrange
        const specks = Array.from({ length: 20000 }, (): FixturePoint[] => [[5, 5, true]]);
        const font = trueTypeFontOf(trueTypeFile({ capHeight: 700, glyphs: [{ advance: 500 }, { advance: 10, contours: specks }], map: { 65: 1 } }));

        // Act & Assert
        expect(() => textImage({ ...SPEC, text: "A".repeat(300), font })).toThrow("`text` needs more drawing");
    });

    it("should draw the same pixels for the same inputs, and change none of them", () => {
        // Arrange
        const spec = { ...SPEC, text: "Hello\nWorld" };
        const before = JSON.stringify(spec);

        // Act
        const first = textImage(spec);
        const second = textImage(spec);

        // Assert
        expect(second.pixels).toEqual(first.pixels);
        expect(JSON.stringify(spec)).toBe(before);
    });
});
