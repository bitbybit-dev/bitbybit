import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";
import { SQUARE, trueTypeFile } from "./helpers/files/__test__/truetype-builder";

const base = new BaseBitByBit();
const loose = <T>(value: unknown): T => value as T;
const PREFIX = "data:image/png;base64,";
const FONT = trueTypeFile({ capHeight: 700, descender: 0, glyphs: [{ advance: 500 }, { advance: 700, contours: [SQUARE] }], map: { 65: 1 } });

interface DecodedImage {
    readonly width: number;
    readonly height: number;
    readonly pixels: Uint8Array;
}

function decoded(link: string): DecodedImage {
    const png = new Uint8Array(Buffer.from(link.slice(PREFIX.length), "base64"));
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    const dataLength = view.getUint32(33);
    const rows = new Uint8Array(inflateSync(png.subarray(41, 41 + dataLength)));
    const pixels = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row++) {
        pixels.set(rows.subarray(row * (1 + width * 4) + 1, (row + 1) * (1 + width * 4)), row * width * 4);
    }
    return { width, height, pixels };
}

function inkedRows(image: DecodedImage): number[] {
    const rows: number[] = [];
    for (let row = 0; row < image.height; row++) {
        for (let column = 0; column < image.width; column++) {
            if (image.pixels[(row * image.width + column) * 4 + 3]! > 128) {
                rows.push(row);
                break;
            }
        }
    }
    return rows;
}

function inkedColumns(image: DecodedImage): number[] {
    const columns: number[] = [];
    for (let column = 0; column < image.width; column++) {
        for (let row = 0; row < image.height; row++) {
            if (image.pixels[(row * image.width + column) * 4 + 3]! > 128) {
                columns.push(column);
                break;
            }
        }
    }
    return columns;
}

describe("text.textImage", () => {
    it("should give a PNG data link of the asked size, the text in its color over a transparent background", () => {
        // Arrange
        const inputs = { text: "Hi", width: 120, height: 60, color: "#ff8000" };

        // Act
        const link = base.textService.textImage(inputs);

        // Assert
        expect(link.startsWith(PREFIX)).toBe(true);
        const image = decoded(link);
        expect([image.width, image.height]).toEqual([120, 60]);
        expect(Array.from(image.pixels.subarray(0, 4))).toEqual([255, 128, 0, 0]);
        expect(inkedRows(image).length).toBeGreaterThan(20);
    });

    it("should use its defaults when given nothing", () => {
        // Act
        const image = decoded(base.textService.textImage({}));

        // Assert
        expect([image.width, image.height]).toEqual([512, 256]);
        expect(inkedRows(image).length).toBeGreaterThan(40);
    });

    it("should fill the image with the background as far as its opacity says", () => {
        // Arrange
        const inputs = { text: "", width: 4, height: 4, background: "#102030", backgroundOpacity: 1 };

        // Act
        const image = decoded(base.textService.textImage(inputs));

        // Assert
        expect(Array.from(image.pixels.subarray(0, 4))).toEqual([16, 32, 48, 255]);
    });

    it("should draw capital letters the asked number of pixels tall when the text is not fitted", () => {
        // Arrange
        const inputs = { text: "A", font: FONT, width: 200, height: 200, fit: false, letterHeight: 50 };

        // Act
        const rows = inkedRows(decoded(base.textService.textImage(inputs)));

        // Assert
        expect(rows.length).toBe(50);
    });

    it("should draw in a TrueType font given as bytes", () => {
        // Arrange
        const inputs = { text: "A", font: FONT, width: 100, height: 100, padding: 0 };

        // Act
        const rows = inkedRows(decoded(base.textService.textImage(inputs)));

        // Assert
        expect(rows.length).toBe(100);
    });

    it("should lay lines out by the alignment it is given", () => {
        // Arrange
        const aligns = [Inputs.Base.horizontalAlignEnum.left, Inputs.Base.horizontalAlignEnum.right];

        // Act
        const links = aligns.map(align => base.textService.textImage({ text: "WWWW\nI", align, width: 200, height: 100 }));

        // Assert
        expect(links[0]).not.toBe(links[1]);
    });

    it("should refuse sizes outside 1 to 4096 pixels and parts of pixels", () => {
        // Act & Assert
        expect(() => base.textService.textImage({ width: 0 })).toThrow(InputError);
        expect(() => base.textService.textImage({ height: 4097 })).toThrow("height");
        expect(() => base.textService.textImage({ width: 10.5 })).toThrow("width");
    });

    it("should refuse a color that is not hex, naming the property", () => {
        // Act & Assert
        expect(() => base.textService.textImage({ color: "red" })).toThrow("`color` must be a hex color");
        expect(() => base.textService.textImage({ background: "#12" })).toThrow("`background`");
        expect(() => base.textService.textImage({ color: loose<string>(255) })).toThrow("`color` must be a hex color");
    });

    it("should refuse a font that is not TrueType bytes, and text longer than it draws", () => {
        // Act & Assert
        expect(() => base.textService.textImage({ font: loose<Uint8Array>([1, 2, 3]) })).toThrow(expect.objectContaining({ name: "InputError", property: "font", message: "`font` must be the bytes of a TrueType font file." }));
        expect(() => base.textService.textImage({ font: new TextEncoder().encode("plain text") })).toThrow("not a TrueType font");
        expect(() => base.textService.textImage({ text: "x".repeat(10001) })).toThrow("10000");
    });

    it("should refuse a font whose glyph cannot be drawn, naming the font as the input at fault", () => {
        // Arrange
        const font = trueTypeFile({ capHeight: 700, descender: 0, glyphs: [{ advance: 500 }, { advance: 700, components: [{ glyph: 99, dx: 0, dy: 0 }] }], map: { 65: 1 } });

        // Act & Assert
        expect(() => base.textService.textImage({ text: "A", font })).toThrow(expect.objectContaining({ name: "InputError", property: "font", message: "`font` cannot be drawn: A glyph of the font is built from glyph 99, which the font does not have" }));
    });

    it("should refuse spacing, padding, opacity and stroke widths outside their ranges", () => {
        // Act & Assert
        expect(() => base.textService.textImage({ lineSpacing: -1 })).toThrow("lineSpacing");
        expect(() => base.textService.textImage({ padding: 0.6 })).toThrow("padding");
        expect(() => base.textService.textImage({ backgroundOpacity: 2 })).toThrow("backgroundOpacity");
        expect(() => base.textService.textImage({ strokeWidth: Number.NaN })).toThrow("strokeWidth");
        expect(() => base.textService.textImage({ fit: false, letterHeight: -5 })).toThrow("letterHeight");
        expect(() => base.textService.textImage({ align: "middle" as Inputs.Base.horizontalAlignEnum })).toThrow("align");
    });

    it("should draw markup and placeholders as the characters they are", () => {
        // Arrange
        const common = { width: 1000, height: 60, fit: false, letterHeight: 20, align: Inputs.Base.horizontalAlignEnum.left };

        // Act
        const plain = inkedColumns(decoded(base.textService.textImage({ ...common, text: "name" })));
        const marked = inkedColumns(decoded(base.textService.textImage({ ...common, text: "<b>{name}</b>" })));

        // Assert
        expect(marked.length).toBeGreaterThan(plain.length * 2);
    });

    it("should leave the font bytes it was given as they were", () => {
        // Arrange
        const font = FONT.slice();

        // Act
        base.textService.textImage({ text: "A", font, width: 32, height: 32 });

        // Assert
        expect(font).toEqual(FONT);
    });
});
