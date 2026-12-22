import type { TrueTypeAxisFlags, TrueTypeCharacterMap, TrueTypeComponentMatrix, TrueTypeComposing, TrueTypeCoordinates, TrueTypeFont, TrueTypeGlyph, TrueTypePoint, TrueTypeSpan, TrueTypeTables } from "./truetype-types";
import {
    ARGUMENTS_ARE_OFFSETS,
    ARGUMENTS_ARE_WORDS,
    CAP_HEIGHT_SHARE_OF_EM,
    CMAP_ENCODING_AT,
    CMAP_OFFSET_AT,
    CMAP_RECORD_SIZE,
    CMAP_RECORDS_AT,
    F2DOT14_ONE,
    GLYPH_HEADER_SIZE,
    GLYPH_TOP_AT,
    GROUP_COUNT_AT,
    GROUP_FORMAT,
    GROUP_GLYPH_AT,
    GROUP_SIZE,
    GROUPS_AT,
    HAS_SCALE,
    HAS_TWO_BY_TWO,
    HAS_X_AND_Y_SCALE,
    HEAD_LOCA_FORMAT_AT,
    HEAD_UNITS_AT,
    HHEA_ASCENDER_AT,
    HHEA_DESCENDER_AT,
    HHEA_METRICS_COUNT_AT,
    LAST_BMP_CODE,
    LAST_SYMBOL_CODE,
    LEAST_CAP_HEIGHT_SHARE_OF_EM,
    LEAST_UNITS_PER_EM,
    LONG_METRIC_SIZE,
    MAXP_GLYPH_COUNT_AT,
    MORE_COMPONENTS,
    MOST_CAP_HEIGHT_SHARE_OF_EM,
    MOST_COMPONENT_DEPTH,
    MOST_GLYPH_PARTS,
    MOST_GLYPH_POINTS,
    MOST_KEPT_POINTS,
    MOST_UNITS_PER_EM,
    ON_CURVE,
    OS2_CAP_HEIGHT_AT,
    OS2_CAP_HEIGHT_VERSION,
    PLATFORM_UNICODE,
    PLATFORM_WINDOWS,
    REPEAT,
    SEGMENT_COUNT_AT,
    SEGMENT_ENDS_AT,
    SEGMENT_FORMAT,
    SFNT_APPLE_TRUE,
    SFNT_CFF,
    SFNT_COLLECTION,
    SFNT_TRUETYPE,
    SHORT_OFFSET_SCALE,
    SYMBOL_AREA,
    TABLE_COUNT_AT,
    TABLE_LENGTH_AT,
    TABLE_OFFSET_AT,
    TABLE_RECORD_SIZE,
    TABLE_RECORDS_AT,
    TAG_BYTES,
    UINT16_LIMIT,
    UNICODE_FULL_ENCODINGS,
    WINDOWS_BMP,
    WINDOWS_FULL,
    WINDOWS_SYMBOL,
    X_SAME_OR_POSITIVE,
    X_SHORT,
    Y_SAME_OR_POSITIVE,
    Y_SHORT,
} from "./truetype.constants";
import { clamped } from "../geometry/scalars";
import { UINT16_BYTES, UINT32_BYTES } from "./zip.constants";

const CAP_LETTER = 72;
const SCORE_FULL_WINDOWS = 4;
const SCORE_FULL_UNICODE = 3;

class FontBytes {
    private readonly view: DataView;

    constructor(readonly bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    private need(at: number, count: number): void {
        if (at < 0 || at + count > this.bytes.length) {
            throw new Error("The font file ends in the middle of a table");
        }
    }

    u8(at: number): number {
        this.need(at, 1);
        return this.view.getUint8(at);
    }

    i8(at: number): number {
        this.need(at, 1);
        return this.view.getInt8(at);
    }

    u16(at: number): number {
        this.need(at, UINT16_BYTES);
        return this.view.getUint16(at);
    }

    i16(at: number): number {
        this.need(at, UINT16_BYTES);
        return this.view.getInt16(at);
    }

    u32(at: number): number {
        this.need(at, UINT32_BYTES);
        return this.view.getUint32(at);
    }

    part(span: TrueTypeSpan): FontBytes {
        return new FontBytes(this.bytes.subarray(span.at, span.at + span.length));
    }
}

function tablesOf(file: FontBytes): Map<string, TrueTypeSpan> {
    const tables = new Map<string, TrueTypeSpan>();
    const count = file.u16(TABLE_COUNT_AT);
    for (let table = 0; table < count; table++) {
        const record = TABLE_RECORDS_AT + table * TABLE_RECORD_SIZE;
        file.u32(record);
        const tag = String.fromCharCode(...file.bytes.subarray(record, record + TAG_BYTES));
        const span = { at: file.u32(record + TABLE_OFFSET_AT), length: file.u32(record + TABLE_LENGTH_AT) };
        if (span.at + span.length > file.bytes.length) {
            throw new Error(`The font's ${tag} table runs past the end of the file`);
        }
        tables.set(tag, span);
    }
    return tables;
}

function characterMapScore(platform: number, encoding: number, format: number): number {
    if (format === GROUP_FORMAT) {
        if (platform === PLATFORM_WINDOWS && encoding === WINDOWS_FULL) {
            return SCORE_FULL_WINDOWS;
        }
        return platform === PLATFORM_UNICODE && UNICODE_FULL_ENCODINGS.some(each => each === encoding) ? SCORE_FULL_UNICODE : 0;
    }
    if (format !== SEGMENT_FORMAT) {
        return 0;
    }
    if (platform === PLATFORM_WINDOWS) {
        return encoding === WINDOWS_BMP ? 2 : encoding === WINDOWS_SYMBOL ? 1 / 2 : 0;
    }
    return platform === PLATFORM_UNICODE ? 1 : 0;
}

function characterMapOf(file: FontBytes, cmap: TrueTypeSpan): TrueTypeCharacterMap {
    const table = file.part(cmap);
    const count = table.u16(UINT16_BYTES);
    let best: TrueTypeCharacterMap | undefined;
    let bestScore = 0;
    for (let record = 0; record < count; record++) {
        const at = CMAP_RECORDS_AT + record * CMAP_RECORD_SIZE;
        const platform = table.u16(at);
        const encoding = table.u16(at + CMAP_ENCODING_AT);
        const offset = table.u32(at + CMAP_OFFSET_AT);
        const format = table.u16(offset);
        const score = characterMapScore(platform, encoding, format);
        if (score <= bestScore) {
            continue;
        }
        const length = format === GROUP_FORMAT ? GROUPS_AT + table.u32(offset + GROUP_COUNT_AT) * GROUP_SIZE : table.u16(offset + UINT16_BYTES);
        if (offset + length > cmap.length) {
            throw new Error("The font's character map runs past the end of its cmap table");
        }
        best = { format, span: { at: cmap.at + offset, length }, symbol: platform === PLATFORM_WINDOWS && encoding === WINDOWS_SYMBOL };
        bestScore = score;
    }
    if (best === undefined) {
        throw new Error("The font has no Unicode character map that can be read (format 4 or 12)");
    }
    return best;
}

function segmentGlyph(table: FontBytes, code: number): number {
    if (code > LAST_BMP_CODE) {
        return 0;
    }
    const segments = table.u16(SEGMENT_COUNT_AT) / 2;
    const starts = SEGMENT_ENDS_AT + UINT16_BYTES * (segments + 1);
    const deltas = starts + UINT16_BYTES * segments;
    const ranges = deltas + UINT16_BYTES * segments;
    let low = 0;
    let high = segments - 1;
    let segment = -1;
    while (low <= high) {
        const middle = (low + high) >>> 1;
        if (table.u16(SEGMENT_ENDS_AT + UINT16_BYTES * middle) < code) {
            low = middle + 1;
        } else {
            segment = middle;
            high = middle - 1;
        }
    }
    if (segment < 0) {
        return 0;
    }
    const start = table.u16(starts + UINT16_BYTES * segment);
    if (start > code) {
        return 0;
    }
    const delta = table.u16(deltas + UINT16_BYTES * segment);
    const range = table.u16(ranges + UINT16_BYTES * segment);
    if (range === 0) {
        return (code + delta) % UINT16_LIMIT;
    }
    const glyph = table.u16(ranges + UINT16_BYTES * segment + range + UINT16_BYTES * (code - start));
    return glyph === 0 ? 0 : (glyph + delta) % UINT16_LIMIT;
}

function groupGlyph(table: FontBytes, code: number): number {
    let low = 0;
    let high = table.u32(GROUP_COUNT_AT) - 1;
    while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const at = GROUPS_AT + middle * GROUP_SIZE;
        if (code < table.u32(at)) {
            high = middle - 1;
        } else if (code > table.u32(at + UINT32_BYTES)) {
            low = middle + 1;
        } else {
            return table.u32(at + GROUP_GLYPH_AT) + code - table.u32(at);
        }
    }
    return 0;
}

function mappedGlyph(font: TrueTypeFont, code: number): number {
    const table = new FontBytes(font.bytes).part(font.characterMap.span);
    const glyph = font.characterMap.format === GROUP_FORMAT ? groupGlyph(table, code) : segmentGlyph(table, code);
    return glyph < font.glyphCount ? glyph : 0;
}

export function trueTypeGlyphIndex(font: TrueTypeFont, code: number): number {
    const glyph = mappedGlyph(font, code);
    if (glyph === 0 && font.characterMap.symbol && code <= LAST_SYMBOL_CODE) {
        return mappedGlyph(font, SYMBOL_AREA + code);
    }
    return glyph;
}

function glyphBytes(font: TrueTypeFont, index: number): FontBytes | undefined {
    const file = new FontBytes(font.bytes);
    const loca = file.part(font.tables.loca);
    const offsetOf = (at: number): number => (font.longOffsets ? loca.u32(at * UINT32_BYTES) : loca.u16(at * UINT16_BYTES) * SHORT_OFFSET_SCALE);
    const start = offsetOf(index);
    const end = offsetOf(index + 1);
    if (end < start || end > font.tables.glyf.length) {
        throw new Error(`The font's glyph ${index} lies outside its glyf table`);
    }
    return end === start ? undefined : file.part({ at: font.tables.glyf.at + start, length: end - start });
}

function coordinates(data: FontBytes, flags: Uint8Array, at: number, axis: TrueTypeAxisFlags): TrueTypeCoordinates {
    const values = new Int32Array(flags.length);
    let value = 0;
    let read = at;
    flags.forEach((flag, point) => {
        if (flag & axis.short) {
            const delta = data.u8(read++);
            value += flag & axis.same ? delta : -delta;
        } else if (!(flag & axis.same)) {
            value += data.i16(read);
            read += UINT16_BYTES;
        }
        values[point] = value;
    });
    return { values, at: read };
}

function simpleContours(data: FontBytes, count: number, composing: TrueTypeComposing): TrueTypePoint[][] {
    const ends: number[] = [];
    for (let contour = 0; contour < count; contour++) {
        const end = data.u16(GLYPH_HEADER_SIZE + UINT16_BYTES * contour);
        if (end <= (ends[ends.length - 1] ?? -1)) {
            throw new Error("A glyph of the font lists its contour ends out of order");
        }
        ends.push(end);
    }
    const pointCount = count === 0 ? 0 : ends[count - 1]! + 1;
    composing.points += pointCount;
    if (composing.points > MOST_GLYPH_POINTS) {
        throw new Error(`A glyph of the font has more than ${MOST_GLYPH_POINTS} points`);
    }
    let at = GLYPH_HEADER_SIZE + UINT16_BYTES * count;
    at += UINT16_BYTES + data.u16(at);
    const flags = new Uint8Array(pointCount);
    for (let point = 0; point < pointCount;) {
        const flag = data.u8(at++);
        flags[point++] = flag;
        if (flag & REPEAT) {
            for (let repeats = data.u8(at++); repeats > 0 && point < pointCount; repeats--) {
                flags[point++] = flag;
            }
        }
    }
    const xs = coordinates(data, flags, at, { short: X_SHORT, same: X_SAME_OR_POSITIVE });
    const ys = coordinates(data, flags, xs.at, { short: Y_SHORT, same: Y_SAME_OR_POSITIVE });
    let first = 0;
    return ends.map(end => {
        const contour: TrueTypePoint[] = [];
        for (let point = first; point <= end; point++) {
            contour.push({ x: xs.values[point]!, y: ys.values[point]!, onCurve: (flags[point]! & ON_CURVE) !== 0 });
        }
        first = end + 1;
        return contour;
    });
}

function componentMatrix(data: FontBytes, flags: number, at: number): TrueTypeComponentMatrix {
    const f2dot14 = (offset: number): number => data.i16(offset) / F2DOT14_ONE;
    if (flags & HAS_SCALE) {
        const scale = f2dot14(at);
        return { matrix: [scale, 0, 0, scale], at: at + UINT16_BYTES };
    }
    if (flags & HAS_X_AND_Y_SCALE) {
        return { matrix: [f2dot14(at), 0, 0, f2dot14(at + UINT16_BYTES)], at: at + UINT32_BYTES };
    }
    if (flags & HAS_TWO_BY_TWO) {
        return { matrix: [f2dot14(at), f2dot14(at + UINT16_BYTES), f2dot14(at + UINT16_BYTES * 2), f2dot14(at + UINT16_BYTES * (1 + 2))], at: at + UINT32_BYTES * 2 };
    }
    return { matrix: [1, 0, 0, 1], at };
}

function compositeContours(font: TrueTypeFont, data: FontBytes, depth: number, composing: TrueTypeComposing): TrueTypePoint[][] {
    if (depth >= MOST_COMPONENT_DEPTH) {
        throw new Error(`A glyph of the font is built from parts nested deeper than ${MOST_COMPONENT_DEPTH} levels`);
    }
    const contours: TrueTypePoint[][] = [];
    let at = GLYPH_HEADER_SIZE;
    let flags: number;
    do {
        flags = data.u16(at);
        const part = data.u16(at + UINT16_BYTES);
        at += UINT32_BYTES;
        const offsets = (flags & ARGUMENTS_ARE_OFFSETS) !== 0;
        const words = (flags & ARGUMENTS_ARE_WORDS) !== 0;
        const dx = offsets ? (words ? data.i16(at) : data.i8(at)) : 0;
        const dy = offsets ? (words ? data.i16(at + UINT16_BYTES) : data.i8(at + 1)) : 0;
        at += words ? UINT32_BYTES : UINT16_BYTES;
        const placed = componentMatrix(data, flags, at);
        at = placed.at;
        if (part >= font.glyphCount) {
            throw new Error(`A glyph of the font is built from glyph ${part}, which the font does not have`);
        }
        composing.parts += 1;
        if (composing.parts > MOST_GLYPH_PARTS) {
            throw new Error(`A glyph of the font is built from more than ${MOST_GLYPH_PARTS} parts`);
        }
        const [a, b, c, d] = placed.matrix;
        for (const contour of contoursOf(font, part, depth + 1, composing)) {
            contours.push(contour.map(point => ({ x: a * point.x + c * point.y + dx, y: b * point.x + d * point.y + dy, onCurve: point.onCurve })));
        }
    } while (flags & MORE_COMPONENTS);
    return contours;
}

function contoursOf(font: TrueTypeFont, index: number, depth: number, composing: TrueTypeComposing): TrueTypePoint[][] {
    const data = glyphBytes(font, index);
    if (data === undefined) {
        return [];
    }
    const count = data.i16(0);
    return count >= 0 ? simpleContours(data, count, composing) : compositeContours(font, data, depth, composing);
}

export function trueTypeAdvance(font: TrueTypeFont, index: number): number {
    if (!Number.isInteger(index) || index < 0 || index >= font.glyphCount) {
        throw new Error(`The font has no glyph ${index}; its glyphs run from 0 to ${font.glyphCount - 1}`);
    }
    const hmtx = new FontBytes(font.bytes).part(font.tables.hmtx);
    return hmtx.u16(Math.min(index, font.metricsCount - 1) * LONG_METRIC_SIZE);
}

export function trueTypeGlyph(font: TrueTypeFont, index: number): TrueTypeGlyph {
    const { kept } = font;
    const known = kept.glyphs.get(index);
    if (known !== undefined) {
        return known;
    }
    const composing: TrueTypeComposing = { points: 0, parts: 0 };
    const glyph: TrueTypeGlyph = { advance: trueTypeAdvance(font, index), contours: contoursOf(font, index, 0, composing) };
    if (kept.points + composing.points > MOST_KEPT_POINTS) {
        kept.glyphs.clear();
        kept.points = 0;
    }
    kept.glyphs.set(index, glyph);
    kept.points += composing.points;
    return glyph;
}

function givenCapHeightOf(font: TrueTypeFont, os2: TrueTypeSpan | undefined): number {
    if (os2 !== undefined && os2.length >= OS2_CAP_HEIGHT_AT + UINT16_BYTES) {
        const table = new FontBytes(font.bytes).part(os2);
        const height = table.i16(OS2_CAP_HEIGHT_AT);
        if (table.u16(0) >= OS2_CAP_HEIGHT_VERSION && height > 0) {
            return height;
        }
    }
    const letter = trueTypeGlyphIndex(font, CAP_LETTER);
    const data = letter === 0 ? undefined : glyphBytes(font, letter);
    const top = data === undefined ? 0 : data.i16(GLYPH_TOP_AT);
    return top > 0 ? top : font.unitsPerEm * CAP_HEIGHT_SHARE_OF_EM;
}

function capHeightOf(font: TrueTypeFont, os2: TrueTypeSpan | undefined): number {
    return clamped(givenCapHeightOf(font, os2), font.unitsPerEm * LEAST_CAP_HEIGHT_SHARE_OF_EM, font.unitsPerEm * MOST_CAP_HEIGHT_SHARE_OF_EM);
}

function checkedSignature(file: FontBytes): void {
    if (file.bytes.length < TABLE_RECORDS_AT) {
        throw new Error("The file is not a TrueType font: it is too short to hold a table directory");
    }
    const signature = file.u32(0);
    if (signature === SFNT_CFF) {
        throw new Error("The font has CFF outlines (an OpenType .otf font); only fonts with TrueType outlines are read");
    }
    if (signature === SFNT_COLLECTION) {
        throw new Error("The file is a font collection; give a single TrueType font");
    }
    if (signature !== SFNT_TRUETYPE && signature !== SFNT_APPLE_TRUE) {
        throw new Error("The file is not a TrueType font");
    }
}

export function trueTypeFontOf(input: Uint8Array): TrueTypeFont {
    const bytes = input.slice();
    const file = new FontBytes(bytes);
    checkedSignature(file);
    const tables = tablesOf(file);
    const table = (tag: string): TrueTypeSpan => {
        const span = tables.get(tag);
        if (span === undefined) {
            throw new Error(`The font has no ${tag} table, which a TrueType font needs`);
        }
        return span;
    };
    const spans: TrueTypeTables = { glyf: table("glyf"), loca: table("loca"), hmtx: table("hmtx") };
    const head = file.part(table("head"));
    const hhea = file.part(table("hhea"));
    const unitsPerEm = head.u16(HEAD_UNITS_AT);
    if (unitsPerEm < LEAST_UNITS_PER_EM || unitsPerEm > MOST_UNITS_PER_EM) {
        throw new Error(`The font's units per em, ${unitsPerEm}, lie outside ${LEAST_UNITS_PER_EM} to ${MOST_UNITS_PER_EM}`);
    }
    const locaFormat = head.i16(HEAD_LOCA_FORMAT_AT);
    if (locaFormat !== 0 && locaFormat !== 1) {
        throw new Error(`The font's glyph offset format, ${locaFormat}, is neither short (0) nor long (1)`);
    }
    const glyphCount = file.part(table("maxp")).u16(MAXP_GLYPH_COUNT_AT);
    if (glyphCount < 1) {
        throw new Error("The font holds no glyphs");
    }
    const metricsCount = hhea.u16(HHEA_METRICS_COUNT_AT);
    if (metricsCount < 1 || metricsCount * LONG_METRIC_SIZE > spans.hmtx.length) {
        throw new Error("The font's hmtx table is shorter than its metrics count asks");
    }
    if ((glyphCount + 1) * (locaFormat === 1 ? UINT32_BYTES : UINT16_BYTES) > spans.loca.length) {
        throw new Error("The font's loca table is shorter than its glyph count asks");
    }
    const font: TrueTypeFont = {
        bytes,
        unitsPerEm,
        ascender: hhea.i16(HHEA_ASCENDER_AT),
        descender: hhea.i16(HHEA_DESCENDER_AT),
        capHeight: unitsPerEm * CAP_HEIGHT_SHARE_OF_EM,
        glyphCount,
        metricsCount,
        longOffsets: locaFormat === 1,
        tables: spans,
        characterMap: characterMapOf(file, table("cmap")),
        kept: { glyphs: new Map<number, TrueTypeGlyph>(), points: 0 },
    };
    return { ...font, capHeight: capHeightOf(font, tables.get("OS/2")) };
}
