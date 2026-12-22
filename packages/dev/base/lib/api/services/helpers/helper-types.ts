import type * as Inputs from "../../inputs";
import type { FrameAxes } from "./geometry/frame-axes";

export interface ThreePointArc {
    readonly center: Inputs.Base.Point3;
    readonly x: Inputs.Base.Vector3;
    readonly y: Inputs.Base.Vector3;
    readonly radius: number;
    readonly sweep: number;
}

export interface CreasedMesh {
    readonly positions: Float32Array;
    readonly normals: Float32Array;
    readonly indices: Uint32Array;
}

export interface MeshArrays {
    readonly positions: number[];
    readonly indices: number[];
}

export interface HuffmanTable {
    readonly entries: Int32Array;
    readonly bits: number;
}

export interface ZipFile {
    readonly name: string;
    readonly data: Uint8Array;
}

export interface ZipStoredRecord<T> {
    readonly name: string;
    readonly size: number;
    readonly crc32: number;
    readonly data: T;
}

export interface ZipHeaderWriter {
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly u16: (value: number) => void;
    readonly u32: (value: number) => void;
    readonly raw: (value: Uint8Array) => void;
}

export interface DosDateTime {
    readonly time: number;
    readonly date: number;
}

export interface ZipEntry {
    readonly name: string;
    readonly method: number;
    readonly crc32: number;
    readonly compressedSize: number;
    readonly size: number;
    readonly localOffset: number;
    readonly encrypted: boolean;
}

export interface RefinedSurfaceMesh {
    readonly positions: Inputs.Base.Point3[];
    readonly triangles: number[];
}

export interface WindingComponents {
    readonly flips: Uint8Array;
    readonly component: Int32Array;
    readonly count: number;
}

export interface EdgeUses {
    readonly uses: Map<number, number[]>;
    readonly stride: number;
}

export interface TriangleTree {
    readonly corners: Float64Array;
    readonly boxes: Float64Array;
    readonly starts: Uint32Array;
    readonly counts: Uint32Array;
    readonly lefts: Int32Array;
    readonly rights: Int32Array;
}

export interface TreePoint {
    readonly point: Inputs.Base.Point3;
    readonly facing: Inputs.Base.Vector3;
}

export interface TreeBox {
    readonly min: Inputs.Base.Point3;
    readonly max: Inputs.Base.Point3;
}

export interface VectorCellRange {
    readonly center: number[];
    readonly lowest: number[];
    readonly highest: number[];
}

export interface UniqueVectors {
    readonly kept: number[][];
    readonly indexes: number[];
}

export interface NearestMembers {
    readonly distance: number;
    readonly members: number[];
}

export interface PointTree {
    readonly points: readonly Inputs.Base.Point3[];
    readonly order: Uint32Array;
    readonly axes: number[];
    readonly splits: number[];
}

export interface CreasedVertices {
    readonly sources: Uint32Array;
    readonly normals: Float64Array;
    readonly indices: Uint32Array;
}

export interface RoundedCorner {
    readonly corner: Inputs.Base.Point2;
    readonly radius: number;
    readonly toPrevious: Inputs.Base.Vector2;
    readonly toNext: Inputs.Base.Vector2;
    readonly half: number;
    readonly reach: number;
}

export interface GltfNode {
    readonly name?: string;
    readonly scale?: readonly number[];
    readonly children?: readonly number[];
}

export interface GltfScene {
    readonly nodes?: readonly number[];
}

export interface GltfJson {
    readonly scene?: number;
    readonly scenes?: readonly GltfScene[];
    readonly nodes?: readonly GltfNode[];
}

export type UnitOfLength = `${Inputs.Base.unitOfLengthEnum}`;

export type UvMapping = `${Inputs.Base.uvMappingEnum}`;

export interface UvFace {
    readonly positions: ArrayLike<number>;
    readonly indices: ArrayLike<number>;
    readonly normals?: ArrayLike<number> | undefined;
    readonly uvs?: ArrayLike<number> | undefined;
}

export interface LaidMesh {
    readonly positions: Float64Array;
    readonly normals: Float64Array;
    readonly uvs: Float64Array;
    readonly indices: Uint32Array;
    readonly sources: Uint32Array;
}

export interface UvPlacement {
    readonly size: readonly [number, number];
    readonly rotation: number;
    readonly offset: readonly [number, number];
}

export interface UvLaying extends MeshArrays {
    readonly uvs: number[] | undefined;
    readonly mapping: UvMapping;
    readonly axes: FrameAxes;
    readonly placement: UvPlacement | undefined;
}

export interface DecalBox {
    readonly size: readonly [number, number];
    readonly depth: number;
    readonly rotation: number;
    readonly lift: number;
}

export interface DecalCorner {
    readonly local: Inputs.Base.Vector3;
    readonly position: Inputs.Base.Point3;
    readonly normal: Inputs.Base.Vector3;
    readonly source: number | undefined;
}

export interface DecalMesh {
    readonly positions: number[];
    readonly indices: number[];
    readonly normals: number[];
    readonly uvs: number[];
}

export interface UvScales {
    readonly u: number;
    readonly v: number;
    readonly mirrored: boolean;
    readonly upsideDown: boolean;
}

export type StrokePoint = readonly [number, number];

export interface StrokeGlyph {
    readonly advance: number;
    readonly strokes: readonly (readonly StrokePoint[])[];
}

export interface StrokeFontMarks {
    readonly height: number;
    readonly above: Readonly<Record<number, readonly (number | undefined)[]>>;
    readonly below: Readonly<Record<number, readonly (number | undefined)[]>>;
}

export interface StrokeOverlay {
    readonly base: number;
    readonly strokes: readonly (number | undefined)[];
}

export interface StrokeFontLetters {
    readonly height: number;
    readonly overlaid: Readonly<Record<number, StrokeOverlay>>;
    readonly drawn: Readonly<Record<number, readonly (number | undefined)[]>>;
}

export interface StrokeComposition {
    readonly base: number;
    readonly above: number | undefined;
    readonly below: number | undefined;
}

export interface StrokeFontInk {
    readonly lowest: number;
    readonly highest: number;
}

export interface StrokeFontFacts {
    readonly lowest: number;
    readonly highest: number;
    readonly glyphs: Map<number, StrokeGlyph>;
}

export interface NumberLimits {
    readonly above?: number;
    readonly atLeast?: number;
    readonly below?: number;
    readonly atMost?: number;
}
