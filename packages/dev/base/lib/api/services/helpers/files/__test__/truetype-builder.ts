export type FixturePoint = readonly [number, number, boolean];

export interface FixtureComponent {
    readonly glyph: number;
    readonly dx: number;
    readonly dy: number;
    readonly scale?: number;
    readonly xyScale?: readonly [number, number];
    readonly matrix?: readonly [number, number, number, number];
    readonly matched?: boolean;
}

export type FixtureMapStyle = "delta" | "array" | "groups" | "bytes";

export interface FixtureMapRecord {
    readonly platform: number;
    readonly encoding: number;
    readonly style: FixtureMapStyle;
}

export interface FixtureSpan {
    readonly at: number;
    readonly length: number;
}

export interface FixtureGlyph {
    readonly advance: number;
    readonly contours?: readonly (readonly FixturePoint[])[];
    readonly components?: readonly FixtureComponent[];
}

export interface FixtureFont {
    readonly unitsPerEm?: number;
    readonly ascender?: number;
    readonly descender?: number;
    readonly capHeight?: number;
    readonly glyphs: readonly FixtureGlyph[];
    readonly map: Readonly<Record<number, number>>;
    readonly longOffsets?: boolean;
    readonly characterMap?: "delta" | "array" | "groups" | "symbol";
    readonly characterMaps?: readonly FixtureMapRecord[];
    readonly tag?: number;
    readonly leaveOut?: readonly string[];
}

class Bytes {
    readonly values: number[] = [];

    u8(value: number): this {
        this.values.push(value & 255);
        return this;
    }

    u16(value: number): this {
        return this.u8(value >>> 8).u8(value);
    }

    i16(value: number): this {
        return this.u16(value < 0 ? value + 65536 : value);
    }

    u32(value: number): this {
        return this.u16(value >>> 16).u16(value & 65535);
    }

    zeros(count: number): this {
        for (let at = 0; at < count; at++) {
            this.u8(0);
        }
        return this;
    }

    padTo(multiple: number): this {
        while (this.values.length % multiple !== 0) {
            this.u8(0);
        }
        return this;
    }

    get length(): number {
        return this.values.length;
    }
}

function coordinateFlags(delta: number, short: number, same: number): number {
    if (delta === 0) {
        return same;
    }
    if (Math.abs(delta) < 256) {
        return short | (delta > 0 ? same : 0);
    }
    return 0;
}

function writeCoordinate(out: Bytes, delta: number): void {
    if (delta === 0) {
        return;
    }
    if (Math.abs(delta) < 256) {
        out.u8(Math.abs(delta));
    } else {
        out.i16(delta);
    }
}

function simpleGlyph(contours: readonly (readonly FixturePoint[])[]): Bytes {
    const points = contours.flat();
    const out = new Bytes().i16(contours.length);
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    out.i16(Math.min(...xs)).i16(Math.min(...ys)).i16(Math.max(...xs)).i16(Math.max(...ys));
    let end = -1;
    for (const contour of contours) {
        end += contour.length;
        out.u16(end);
    }
    out.u16(0);
    const deltas = points.map((point, index) => [point[0] - (points[index - 1]?.[0] ?? 0), point[1] - (points[index - 1]?.[1] ?? 0)] as const);
    const flags = points.map((point, index) => (point[2] ? 1 : 0) | coordinateFlags(deltas[index]![0], 2, 16) | coordinateFlags(deltas[index]![1], 4, 32));
    for (let index = 0; index < flags.length;) {
        let repeats = 0;
        while (index + repeats + 1 < flags.length && flags[index + repeats + 1] === flags[index] && repeats < 255) {
            repeats++;
        }
        if (repeats > 0) {
            out.u8(flags[index]! | 8).u8(repeats);
        } else {
            out.u8(flags[index]!);
        }
        index += repeats + 1;
    }
    deltas.forEach(([dx]) => writeCoordinate(out, dx));
    deltas.forEach(([, dy]) => writeCoordinate(out, dy));
    return out;
}

function compositeGlyph(components: readonly FixtureComponent[]): Bytes {
    const out = new Bytes().i16(-1).i16(0).i16(0).i16(0).i16(0);
    components.forEach((component, index) => {
        const words = Math.abs(component.dx) > 127 || Math.abs(component.dy) > 127;
        const scaleFlag = component.matrix !== undefined ? 128 : component.xyScale !== undefined ? 64 : component.scale !== undefined ? 8 : 0;
        const more = index < components.length - 1 ? 32 : 0;
        out.u16((words ? 1 : 0) | (component.matched === true ? 0 : 2) | scaleFlag | more).u16(component.glyph);
        if (words) {
            out.i16(component.dx).i16(component.dy);
        } else {
            out.u8(component.dx).u8(component.dy);
        }
        if (component.matrix !== undefined) {
            component.matrix.forEach(value => out.i16(Math.round(value * 16384)));
        } else if (component.xyScale !== undefined) {
            component.xyScale.forEach(value => out.i16(Math.round(value * 16384)));
        } else if (component.scale !== undefined) {
            out.i16(Math.round(component.scale * 16384));
        }
    });
    return out;
}

function deltaMap(map: Readonly<Record<number, number>>): Bytes {
    const codes = Object.keys(map).map(Number).sort((a, b) => a - b);
    const segments = [...codes.map(code => ({ start: code, end: code, delta: (map[code]! - code + 65536) % 65536 })), { start: 65535, end: 65535, delta: 1 }];
    const out = new Bytes().u16(4).u16(16 + segments.length * 8).u16(0).u16(segments.length * 2).u16(0).u16(0).u16(0);
    segments.forEach(segment => out.u16(segment.end));
    out.u16(0);
    segments.forEach(segment => out.u16(segment.start));
    segments.forEach(segment => out.u16(segment.delta));
    segments.forEach(() => out.u16(0));
    return out;
}

function arrayMap(map: Readonly<Record<number, number>>): Bytes {
    const codes = Object.keys(map).map(Number).sort((a, b) => a - b);
    const first = codes[0]!;
    const last = codes[codes.length - 1]!;
    const out = new Bytes().u16(4).u16(16 + 2 * 8 + (last - first + 1) * 2).u16(0).u16(4).u16(0).u16(0).u16(0);
    out.u16(last).u16(65535).u16(0).u16(first).u16(65535).u16(0).u16(1).u16(4).u16(0);
    for (let code = first; code <= last; code++) {
        out.u16(map[code] ?? 0);
    }
    return out;
}

function groupMap(map: Readonly<Record<number, number>>): Bytes {
    const codes = Object.keys(map).map(Number).sort((a, b) => a - b);
    const out = new Bytes().u16(12).u16(0).u32(16 + codes.length * 12).u32(0).u32(codes.length);
    codes.forEach(code => out.u32(code).u32(code).u32(map[code]!));
    return out;
}

function byteMap(map: Readonly<Record<number, number>>): Bytes {
    const out = new Bytes().u16(0).u16(262).u16(0);
    for (let code = 0; code < 256; code++) {
        out.u8(map[code] ?? 0);
    }
    return out;
}

function styledMap(style: FixtureMapStyle, map: Readonly<Record<number, number>>): Bytes {
    if (style === "groups") {
        return groupMap(map);
    }
    if (style === "bytes") {
        return byteMap(map);
    }
    return style === "array" ? arrayMap(map) : deltaMap(map);
}

function characterMapRecords(records: readonly FixtureMapRecord[], map: Readonly<Record<number, number>>): Bytes {
    const out = new Bytes().u16(0).u16(records.length);
    const subtables = records.map(record => styledMap(record.style, map));
    let offset = 4 + records.length * 8;
    records.forEach((record, index) => {
        out.u16(record.platform).u16(record.encoding).u32(offset);
        offset += subtables[index]!.length;
    });
    subtables.forEach(subtable => out.values.push(...subtable.values));
    return out;
}

function characterMapTable(font: FixtureFont): Bytes {
    if (font.characterMaps !== undefined) {
        return characterMapRecords(font.characterMaps, font.map);
    }
    const style = font.characterMap ?? "delta";
    const subtable = style === "groups" ? groupMap(font.map) : style === "array" ? arrayMap(font.map) : deltaMap(font.map);
    const encoding = style === "groups" ? 10 : style === "symbol" ? 0 : 1;
    const out = new Bytes().u16(0).u16(1).u16(3).u16(encoding).u32(12);
    out.values.push(...subtable.values);
    return out;
}

function glyphTables(font: FixtureFont): { glyf: Bytes; loca: Bytes; hmtx: Bytes } {
    const glyf = new Bytes();
    const offsets: number[] = [];
    for (const glyph of font.glyphs) {
        offsets.push(glyf.length);
        const data = glyph.components !== undefined ? compositeGlyph(glyph.components) : glyph.contours !== undefined && glyph.contours.length > 0 ? simpleGlyph(glyph.contours) : new Bytes();
        glyf.values.push(...data.values);
        glyf.padTo(font.longOffsets ? 4 : 2);
    }
    offsets.push(glyf.length);
    const loca = new Bytes();
    offsets.forEach(offset => (font.longOffsets ? loca.u32(offset) : loca.u16(offset / 2)));
    const hmtx = new Bytes();
    font.glyphs.forEach(glyph => hmtx.u16(glyph.advance).i16(0));
    return { glyf, loca, hmtx };
}

export function trueTypeFile(font: FixtureFont): Uint8Array {
    const unitsPerEm = font.unitsPerEm ?? 1000;
    const head = new Bytes().u32(0x00010000).u32(0).u32(0).u32(0x5f0f3cf5).u16(0).u16(unitsPerEm).zeros(16).zeros(8).u16(0).u16(0).i16(2).i16(font.longOffsets ? 1 : 0).i16(0);
    const hhea = new Bytes().u32(0x00010000).i16(font.ascender ?? 800).i16(font.descender ?? -200).zeros(26).u16(font.glyphs.length);
    const maxp = new Bytes().u32(0x00005000).u16(font.glyphs.length);
    const { glyf, loca, hmtx } = glyphTables(font);
    const tables: [string, Bytes][] = [["cmap", characterMapTable(font)], ["glyf", glyf], ["head", head], ["hhea", hhea], ["hmtx", hmtx], ["loca", loca], ["maxp", maxp]];
    if (font.capHeight !== undefined) {
        tables.push(["OS/2", new Bytes().u16(2).zeros(86).i16(font.capHeight).zeros(6)]);
    }
    const kept = tables.filter(([tag]) => !(font.leaveOut ?? []).includes(tag));
    const out = new Bytes().u32(font.tag ?? 0x00010000).u16(kept.length).u16(0).u16(0).u16(0);
    let offset = 12 + kept.length * 16;
    const placed = kept.map(([tag, bytes]) => {
        const at = offset;
        offset += Math.ceil(bytes.length / 4) * 4;
        return { tag, bytes, at };
    });
    placed.forEach(({ tag, bytes, at }) => {
        [...tag].forEach(character => out.u8(character.charCodeAt(0)));
        out.u32(0).u32(at).u32(bytes.length);
    });
    placed.forEach(({ bytes }) => {
        out.values.push(...bytes.values);
        out.padTo(4);
    });
    return Uint8Array.from(out.values);
}

export const SQUARE: readonly FixturePoint[] = [[100, 0, true], [100, 700, true], [600, 700, true], [600, 0, true]];
export const HOLE: readonly FixturePoint[] = [[250, 200, true], [450, 200, true], [450, 500, true], [250, 500, true]];
export const BOWL: readonly FixturePoint[] = [[300, 0, false], [600, 0, false], [600, 300, true], [600, 600, false], [300, 600, false], [0, 600, false], [0, 300, true], [0, 0, false]];

export function tableSpan(file: Uint8Array, tag: string): FixtureSpan {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    for (let record = 0; record < view.getUint16(4); record++) {
        const at = 12 + record * 16;
        if (String.fromCharCode(...file.subarray(at, at + 4)) === tag) {
            return { at: view.getUint32(at + 8), length: view.getUint32(at + 12) };
        }
    }
    throw new Error(`The fixture has no ${tag} table`);
}

export function withUint16(file: Uint8Array, at: number, value: number): Uint8Array {
    const changed = file.slice();
    new DataView(changed.buffer).setUint16(at, value);
    return changed;
}

export function withUint32(file: Uint8Array, at: number, value: number): Uint8Array {
    const changed = file.slice();
    new DataView(changed.buffer).setUint32(at, value);
    return changed;
}
