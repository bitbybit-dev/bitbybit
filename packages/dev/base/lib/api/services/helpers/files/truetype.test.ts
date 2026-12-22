import { describe, expect, it } from "vitest";
import { BOWL, HOLE, SQUARE, tableSpan, trueTypeFile, withUint16, withUint32 } from "./__test__/truetype-builder";
import type { FixtureFont, FixtureGlyph, FixturePoint } from "./__test__/truetype-builder";
import { trueTypeAdvance, trueTypeFontOf, trueTypeGlyph, trueTypeGlyphIndex } from "./truetype";
import { MOST_KEPT_POINTS } from "./truetype.constants";

const FONT: FixtureFont = {
    glyphs: [
        { advance: 500, contours: [SQUARE] },
        { advance: 700, contours: [SQUARE, HOLE] },
        { advance: 650, contours: [BOWL] },
        { advance: 250 },
        { advance: 900, components: [{ glyph: 1, dx: 0, dy: 0 }, { glyph: 2, dx: 400, dy: -150, scale: 0.5 }] },
        { advance: 1200, contours: [[[0, 0, true], [1100, 0, true], [1100, 900, true]]] },
    ],
    map: { 65: 1, 79: 2, 32: 3, 0x00c5: 4, 72: 5 },
};

const HEAD_UNITS_AT = 18;
const HEAD_LOCA_FORMAT_AT = 50;
const HHEA_METRICS_COUNT_AT = 34;
const MAXP_GLYPH_COUNT_AT = 4;
const CMAP_FIRST_OFFSET_AT = 8;
const CMAP_FIRST_SUBTABLE_AT = 12;
const SIMPLE_FONT: FixtureFont = { glyphs: [{ advance: 500, contours: [SQUARE, HOLE] }, { advance: 500, contours: [SQUARE] }], map: { 65: 1 } };

function circle(count: number): FixturePoint[] {
    return Array.from({ length: count }, (_, index): FixturePoint => [Math.round(500 + 400 * Math.cos((2 * Math.PI * index) / count)), Math.round(500 + 400 * Math.sin((2 * Math.PI * index) / count)), true]);
}

function plain(points: readonly { readonly x: number; readonly y: number; readonly onCurve: boolean }[]): [number, number, boolean][] {
    return points.map(point => [point.x, point.y, point.onCurve]);
}

describe("truetype", () => {
    it("should read the font's units, ascender and descender", () => {
        // Arrange
        const bytes = trueTypeFile({ ...FONT, unitsPerEm: 2048, ascender: 1900, descender: -500 });

        // Act
        const font = trueTypeFontOf(bytes);

        // Assert
        expect(font.unitsPerEm).toBe(2048);
        expect(font.ascender).toBe(1900);
        expect(font.descender).toBe(-500);
        expect(font.glyphCount).toBe(6);
    });

    it("should take the cap height from the OS/2 table, else from the H glyph's top", () => {
        // Arrange
        const withTable = trueTypeFile({ ...FONT, capHeight: 720 });
        const without = trueTypeFile(FONT);

        // Act
        const fonts = [trueTypeFontOf(withTable), trueTypeFontOf(without)];

        // Assert
        expect(fonts[0]!.capHeight).toBe(720);
        expect(fonts[1]!.capHeight).toBe(900);
    });

    it("should find each character's glyph through every kind of character map, and glyph 0 for a missing one", () => {
        // Arrange
        const styles = ["delta", "array", "groups"] as const;

        // Act
        const fonts = styles.map(characterMap => trueTypeFontOf(trueTypeFile({ ...FONT, characterMap })));

        // Assert
        fonts.forEach(font => {
            expect([65, 79, 32, 0x00c5, 72, 66, 0x1f600].map(code => trueTypeGlyphIndex(font, code))).toEqual([1, 2, 3, 4, 5, 0, 0]);
        });
    });

    it("should find a symbol font's characters in its private area when the plain code has none", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile({ ...FONT, characterMap: "symbol", map: { 0xf041: 1, 0xf04f: 2, 0x20ac: 5 } }));

        // Act
        const glyphs = [65, 79, 0x20ac, 66].map(code => trueTypeGlyphIndex(font, code));

        // Assert
        expect(glyphs).toEqual([1, 2, 5, 0]);
    });

    it("should read a glyph's contours point for point, with the advance from the metrics", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act
        const glyph = trueTypeGlyph(font, 1);

        // Assert
        expect(glyph.advance).toBe(700);
        expect(glyph.contours.map(plain)).toEqual([SQUARE, HOLE]);
    });

    it("should keep off-curve points as the file has them", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act
        const glyph = trueTypeGlyph(font, 2);

        // Assert
        expect(glyph.contours.map(plain)).toEqual([BOWL]);
    });

    it("should read the same glyphs from long and short glyph offsets", () => {
        // Arrange
        const short = trueTypeFontOf(trueTypeFile(FONT));
        const long = trueTypeFontOf(trueTypeFile({ ...FONT, longOffsets: true }));

        // Act
        const glyphs = [0, 1, 2, 3, 4, 5].map(index => [trueTypeGlyph(short, index), trueTypeGlyph(long, index)]);

        // Assert
        glyphs.forEach(([fromShort, fromLong]) => expect(fromLong).toEqual(fromShort));
    });

    it("should give an empty glyph no contours", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act
        const space = trueTypeGlyph(font, 3);

        // Assert
        expect(space).toEqual({ advance: 250, contours: [] });
    });

    it("should build a composite glyph from its parts, each moved and scaled as the file says", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act
        const glyph = trueTypeGlyph(font, 4);

        // Assert
        expect(glyph.advance).toBe(900);
        expect(glyph.contours.length).toBe(3);
        expect(glyph.contours.slice(0, 2).map(plain)).toEqual([SQUARE, HOLE]);
        expect(plain(glyph.contours[2]!)).toEqual(BOWL.map(([x, y, on]) => [x * 0.5 + 400, y * 0.5 - 150, on]));
    });

    it("should apply a component's two-by-two matrix", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile({ ...FONT, glyphs: [...FONT.glyphs, { advance: 500, components: [{ glyph: 1, dx: 10, dy: 20, matrix: [0, 1, -1, 0] }] }] }));

        // Act
        const glyph = trueTypeGlyph(font, 6);

        // Assert
        expect(plain(glyph.contours[0]!)).toEqual(SQUARE.map(([x, y, on]) => [-y + 10, x + 20, on]));
    });

    it("should refuse a composite glyph that refers to itself", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile({ ...FONT, glyphs: [...FONT.glyphs, { advance: 500, components: [{ glyph: 6, dx: 0, dy: 0 }] }] }));

        // Act & Assert
        expect(() => trueTypeGlyph(font, 6)).toThrow("parts nested deeper");
    });

    it("should refuse a font of CFF outlines, a font collection and a file that is no font", () => {
        // Arrange
        const otf = trueTypeFile({ ...FONT, tag: 0x4f54544f });
        const collection = trueTypeFile({ ...FONT, tag: 0x74746366 });
        const text = new TextEncoder().encode("not a font at all, only some text");

        // Act & Assert
        expect(() => trueTypeFontOf(otf)).toThrow("TrueType outlines");
        expect(() => trueTypeFontOf(collection)).toThrow("collection");
        expect(() => trueTypeFontOf(text)).toThrow("not a TrueType font");
    });

    it("should refuse a font without a table it needs, naming the table", () => {
        // Arrange
        const bytes = trueTypeFile({ ...FONT, leaveOut: ["loca"] });

        // Act & Assert
        expect(() => trueTypeFontOf(bytes)).toThrow("loca");
    });

    it("should refuse a font cut short instead of reading past its end", () => {
        // Arrange
        const bytes = trueTypeFile(FONT);

        // Act & Assert
        expect(() => trueTypeFontOf(bytes.subarray(0, 40))).toThrow();
        expect(() => trueTypeFontOf(bytes.subarray(0, bytes.length - 60))).toThrow("runs past the end");
    });

    it("should prefer a full Unicode map to a basic one, and read a Unicode platform's basic map", () => {
        // Arrange
        const both = trueTypeFile({ ...FONT, characterMaps: [{ platform: 3, encoding: 1, style: "delta" }, { platform: 0, encoding: 4, style: "groups" }] });
        const fullFirst = trueTypeFile({ ...FONT, characterMaps: [{ platform: 3, encoding: 10, style: "groups" }, { platform: 3, encoding: 1, style: "delta" }] });
        const unicodeBasic = trueTypeFile({ ...FONT, characterMaps: [{ platform: 0, encoding: 3, style: "delta" }] });

        // Act
        const fonts = [both, fullFirst, unicodeBasic].map(bytes => trueTypeFontOf(bytes));

        // Assert
        expect(fonts.map(font => font.characterMap.format)).toEqual([12, 12, 4]);
        expect(fonts.map(font => trueTypeGlyphIndex(font, 79))).toEqual([2, 2, 2]);
    });

    it("should refuse a font with no character map it can read, and one whose map runs past its table", () => {
        // Arrange
        const bytesOnly = trueTypeFile({ ...FONT, characterMaps: [{ platform: 1, encoding: 0, style: "bytes" }] });
        const plainFont = trueTypeFile(FONT);
        const longMap = withUint16(plainFont, tableSpan(plainFont, "cmap").at + CMAP_FIRST_SUBTABLE_AT + 2, 60000);

        // Act & Assert
        expect(() => trueTypeFontOf(bytesOnly)).toThrow("no Unicode character map that can be read");
        expect(() => trueTypeFontOf(longMap)).toThrow("runs past the end of its cmap table");
    });

    it("should refuse a table whose contents point past its end", () => {
        // Arrange
        const plainFont = trueTypeFile(FONT);
        const bytes = withUint32(plainFont, tableSpan(plainFont, "cmap").at + CMAP_FIRST_OFFSET_AT, 1000000);

        // Act & Assert
        expect(() => trueTypeFontOf(bytes)).toThrow("The font file ends in the middle of a table");
    });

    it("should refuse units per em, a glyph offset format, a metrics count or a glyph count the font's tables cannot hold", () => {
        // Arrange
        const plainFont = trueTypeFile(SIMPLE_FONT);
        const head = tableSpan(plainFont, "head").at;
        const fonts = [
            trueTypeFile({ ...SIMPLE_FONT, unitsPerEm: 8 }),
            withUint16(plainFont, head + HEAD_LOCA_FORMAT_AT, 2),
            withUint16(plainFont, tableSpan(plainFont, "hhea").at + HHEA_METRICS_COUNT_AT, 0),
            withUint16(plainFont, tableSpan(plainFont, "maxp").at + MAXP_GLYPH_COUNT_AT, 500),
            withUint16(plainFont, head + HEAD_UNITS_AT, 20000),
        ];

        // Act & Assert
        expect(() => trueTypeFontOf(fonts[0]!)).toThrow("units per em, 8");
        expect(() => trueTypeFontOf(fonts[1]!)).toThrow("glyph offset format, 2");
        expect(() => trueTypeFontOf(fonts[2]!)).toThrow("hmtx table is shorter than its metrics count asks");
        expect(() => trueTypeFontOf(fonts[3]!)).toThrow("loca table is shorter than its glyph count asks");
        expect(() => trueTypeFontOf(fonts[4]!)).toThrow("units per em, 20000");
    });

    it("should refuse a glyph lying outside the glyf table, and one whose contour ends go backwards", () => {
        // Arrange
        const plainFont = trueTypeFile(SIMPLE_FONT);
        const outside = trueTypeFontOf(withUint16(plainFont, tableSpan(plainFont, "loca").at + 2, 60000));
        const backwards = trueTypeFontOf(withUint16(plainFont, tableSpan(plainFont, "glyf").at + 12, 2));

        // Act & Assert
        expect(() => trueTypeGlyph(outside, 0)).toThrow("The font's glyph 0 lies outside its glyf table");
        expect(() => trueTypeGlyph(backwards, 0)).toThrow("lists its contour ends out of order");
    });

    it("should refuse a composite glyph of more points than it reads, and one built from a glyph the font lacks", () => {
        // Arrange
        const many = trueTypeFontOf(trueTypeFile({ glyphs: [{ advance: 500, contours: [circle(1000)] }, { advance: 500, components: Array.from({ length: 66 }, () => ({ glyph: 0, dx: 0, dy: 0 })) }], map: {} }));
        const missing = trueTypeFontOf(trueTypeFile({ glyphs: [{ advance: 500, contours: [SQUARE] }, { advance: 500, components: [{ glyph: 9, dx: 0, dy: 0 }] }], map: {} }));

        // Act & Assert
        expect(() => trueTypeGlyph(many, 1)).toThrow("more than 65536 points");
        expect(() => trueTypeGlyph(missing, 1)).toThrow("built from glyph 9, which the font does not have");
    });

    it("should scale a component apart on its two axes, and leave one attached by points where it is", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile({
            glyphs: [{ advance: 500, contours: [SQUARE] }, { advance: 500, components: [{ glyph: 0, dx: 0, dy: 0, xyScale: [1.5, 0.5] }] }, { advance: 500, components: [{ glyph: 0, dx: 1, dy: 2, matched: true }] }],
            map: {},
        }));

        // Act
        const scaled = trueTypeGlyph(font, 1);
        const attached = trueTypeGlyph(font, 2);

        // Assert
        expect(plain(scaled.contours[0]!)).toEqual([[150, 0, true], [150, 350, true], [900, 350, true], [900, 0, true]]);
        expect(plain(attached.contours[0]!)).toEqual(SQUARE.map(point => [...point]));
    });

    it("should refuse a glyph index the font does not have", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act & Assert
        expect(() => trueTypeGlyph(font, 99)).toThrow("99");
    });

    it("should give a glyph's advance from the metrics without reading its outline, refusing an index the font does not have", () => {
        // Arrange
        const font = trueTypeFontOf(trueTypeFile(FONT));

        // Act
        const advances = [0, 1, 2, 3, 4, 5].map(index => trueTypeAdvance(font, index));

        // Assert
        expect(advances).toEqual([500, 700, 650, 250, 900, 1200]);
        expect(font.kept.glyphs.size).toBe(0);
        expect(() => trueTypeAdvance(font, 6)).toThrow("The font has no glyph 6");
    });

    it("should keep the outlines it has read up to a total of points, reading a dropped one again the same", () => {
        // Arrange
        const dense = Array.from({ length: 60000 }, (): FixturePoint => [5, 5, true]);
        const glyphs: FixtureGlyph[] = [{ advance: 500, contours: [dense] }, ...Array.from({ length: 11 }, (_, index): FixtureGlyph => ({ advance: 500, components: [{ glyph: 0, dx: index, dy: 0 }] }))];
        const font = trueTypeFontOf(trueTypeFile({ glyphs, map: { 65: 1 } }));

        // Act
        const first = trueTypeGlyph(font, 1);
        const most = glyphs.map((_, index) => {
            trueTypeGlyph(font, index);
            return [...font.kept.glyphs.values()].reduce((sum, glyph) => sum + glyph.contours.reduce((points, contour) => points + contour.length, 0), 0);
        });
        const again = trueTypeGlyph(font, 1);

        // Assert
        expect(Math.max(...most)).toBeGreaterThan(MOST_KEPT_POINTS - 60000);
        expect(Math.max(...most)).toBeLessThanOrEqual(MOST_KEPT_POINTS);
        expect(again.contours[0]!.length).toBe(60000);
        expect(plain(again.contours[0]!.slice(0, 2))).toEqual(plain(first.contours[0]!.slice(0, 2)));
    });

    it("should refuse a glyph built from more parts than a font needs, however small its file", () => {
        // Arrange
        const glyphs: FixtureGlyph[] = [{ advance: 500 }];
        for (let level = 0; level < 7; level++) {
            const below = glyphs.length - 1;
            glyphs.push({ advance: 500, components: Array.from({ length: 8 }, () => ({ glyph: below, dx: 0, dy: 0 })) });
        }
        const font = trueTypeFontOf(trueTypeFile({ glyphs, map: { 65: glyphs.length - 1 } }));

        // Act & Assert
        expect(() => trueTypeGlyph(font, glyphs.length - 1)).toThrow("A glyph of the font is built from more than 256 parts");
    });

    it("should keep a cap height the font gives between a quarter of its em and one and a half ems", () => {
        // Arrange
        const low = trueTypeFile({ ...SIMPLE_FONT, capHeight: 1 });
        const high = trueTypeFile({ ...SIMPLE_FONT, capHeight: 30000 });

        // Act
        const fonts = [trueTypeFontOf(low), trueTypeFontOf(high)];

        // Assert
        expect(fonts[0]!.capHeight).toBe(250);
        expect(fonts[1]!.capHeight).toBe(1500);
    });

    it("should refuse a font that holds no glyphs", () => {
        // Arrange
        const plainFont = trueTypeFile(SIMPLE_FONT);
        const empty = withUint16(plainFont, tableSpan(plainFont, "maxp").at + MAXP_GLYPH_COUNT_AT, 0);

        // Act & Assert
        expect(() => trueTypeFontOf(empty)).toThrow("The font holds no glyphs");
    });

    it("should keep reading the font it was given after the caller changes its bytes", () => {
        // Arrange
        const bytes = trueTypeFile(FONT);
        const font = trueTypeFontOf(bytes);

        // Act
        bytes.fill(0);

        // Assert
        expect(trueTypeGlyph(font, 1).contours.map(plain)).toEqual([SQUARE, HOLE]);
    });
});
