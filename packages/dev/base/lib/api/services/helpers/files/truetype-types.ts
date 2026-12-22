export interface TrueTypePoint {
    readonly x: number;
    readonly y: number;
    readonly onCurve: boolean;
}

export interface TrueTypeGlyph {
    readonly advance: number;
    readonly contours: readonly (readonly TrueTypePoint[])[];
}

export interface TrueTypeSpan {
    readonly at: number;
    readonly length: number;
}

export interface TrueTypeCharacterMap {
    readonly format: number;
    readonly span: TrueTypeSpan;
    readonly symbol: boolean;
}

export interface TrueTypeTables {
    readonly glyf: TrueTypeSpan;
    readonly loca: TrueTypeSpan;
    readonly hmtx: TrueTypeSpan;
}

export interface TrueTypeKeptGlyphs {
    readonly glyphs: Map<number, TrueTypeGlyph>;
    points: number;
}

export interface TrueTypeFont {
    readonly bytes: Uint8Array;
    readonly unitsPerEm: number;
    readonly ascender: number;
    readonly descender: number;
    readonly capHeight: number;
    readonly glyphCount: number;
    readonly metricsCount: number;
    readonly longOffsets: boolean;
    readonly tables: TrueTypeTables;
    readonly characterMap: TrueTypeCharacterMap;
    readonly kept: TrueTypeKeptGlyphs;
}

export interface TrueTypeComposing {
    points: number;
    parts: number;
}

export interface TrueTypeAxisFlags {
    readonly short: number;
    readonly same: number;
}

export interface TrueTypeCoordinates {
    readonly values: Int32Array;
    readonly at: number;
}

export interface TrueTypeComponentMatrix {
    readonly matrix: readonly [number, number, number, number];
    readonly at: number;
}
