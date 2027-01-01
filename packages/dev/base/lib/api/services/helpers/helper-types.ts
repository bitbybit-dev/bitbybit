import type * as Inputs from "../../inputs";
import type { WorkBudget } from "./files/work-budget";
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

export interface WeldedCorners {
    readonly positions: Float32Array;
    readonly indices: Uint32Array;
}

export interface MeshArrays {
    readonly positions: number[];
    readonly indices: number[];
}

export interface PolyhedronLines {
    readonly corners: readonly [number, number, number][];
    readonly edges: readonly [number, number][];
}

export interface PlaneCrossed {
    readonly positions: ArrayLike<number>;
    readonly indices: ArrayLike<number>;
}

export interface PlaneChain {
    readonly points: readonly number[];
    readonly isClosed: boolean;
}

export interface EigenPair {
    readonly value: number;
    readonly vector: Inputs.Base.Vector3;
}

export interface HexagonEdges {
    readonly top: boolean;
    readonly bottom: boolean;
    readonly left: boolean;
    readonly right: boolean;
}

export interface HexagonStretch {
    readonly center: Inputs.Base.Point3;
    readonly direction: Inputs.Base.Vector3;
    readonly scale: number;
}

export interface FrameAim {
    readonly turn: number;
    readonly tilt: number;
    readonly distance: number;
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

export interface ZipDirectory {
    readonly count: number;
    readonly offset: number;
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

export type TriangleTree = Inputs.Base.PreparedMesh;

export interface TreePieces {
    readonly points: readonly Inputs.Base.Point3[];
    readonly closed: Uint8Array;
    readonly turns: Int8Array;
    readonly paired: Uint8Array;
}

export interface SingleSided {
    readonly triangles: readonly number[];
    readonly isPaired: (triangle: number) => boolean;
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

export interface InsetSide {
    readonly start: Inputs.Base.Point2;
    readonly end: Inputs.Base.Point2;
    readonly tangent: Inputs.Base.Vector2;
    readonly startMiter: Inputs.Base.Vector2;
    readonly endMiter: Inputs.Base.Vector2;
}

export interface OutlineSide {
    readonly outline: number;
    readonly from: Inputs.Base.Point2;
    readonly to: Inputs.Base.Point2;
    readonly along: Inputs.Base.Vector2;
}

export interface OutlinesToCheck {
    readonly outline: unknown;
    readonly holes?: unknown;
    readonly scales?: unknown;
    readonly cornerRadius: number;
    readonly segments: number;
}

export interface StraightSide {
    readonly direction: Inputs.Base.Vector2;
    readonly length: number;
    readonly turn: number;
    readonly outer: boolean;
}

export interface SideGroup {
    readonly length: number;
    readonly direction: Inputs.Base.Vector2;
    readonly isOneWay: boolean;
}

export interface LongWay {
    readonly direction: Inputs.Base.Vector2;
    readonly area: number;
}

export interface GltfNode {
    readonly name?: string;
    readonly mesh?: number;
    readonly matrix?: readonly number[];
    readonly translation?: readonly number[];
    readonly rotation?: readonly number[];
    readonly scale?: readonly number[];
    readonly children?: readonly number[];
}

export interface GltfScene {
    readonly nodes?: readonly number[];
}

export interface GlbContent {
    readonly json: unknown;
    readonly binary: Uint8Array;
}

export type GltfNumbers = Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;

export type GltfNamedNumbers = Readonly<Record<string, GltfNumbers | undefined>>;

export interface GlbPrimitive {
    readonly mesh: number;
    readonly mode: number;
    readonly material: number | undefined;
    readonly attributes: GltfNamedNumbers;
    readonly indices: GltfNumbers | undefined;
    readonly isIndexed: boolean;
    readonly targets: readonly GltfNamedNumbers[];
}

export interface GltfNumbersPlace {
    readonly bufferView?: number;
    readonly byteOffset?: number;
    readonly componentType: number;
    readonly normalized?: boolean;
    readonly count: number;
    readonly type: string;
}

export interface GltfSparseNumbers {
    readonly count: number;
    readonly indices: Pick<GltfNumbersPlace, "bufferView" | "byteOffset" | "componentType">;
    readonly values: Pick<GltfNumbersPlace, "bufferView" | "byteOffset">;
}

export interface GltfAccessor extends GltfNumbersPlace {
    readonly sparse?: GltfSparseNumbers;
}

export interface GltfBufferView {
    readonly buffer?: number;
    readonly byteOffset?: number;
    readonly byteStride?: number;
}

export interface GltfPrimitive {
    readonly attributes: Readonly<Record<string, number>>;
    readonly indices?: number;
    readonly mode?: number;
    readonly material?: number;
    readonly targets?: readonly Readonly<Record<string, number>>[];
}

export interface GltfMesh {
    readonly primitives: readonly GltfPrimitive[];
}

export interface GltfMeshes {
    readonly accessors: readonly GltfAccessor[];
    readonly bufferViews: readonly GltfBufferView[];
    readonly meshes: readonly GltfMesh[];
}

export interface GltfNumbersSource {
    readonly binary: Uint8Array;
    readonly gltf: GltfMeshes;
    readonly budget: WorkBudget;
}

export interface GltfComponent {
    readonly size: number;
    readonly most: number;
    readonly isWhole: boolean;
    readonly read: (view: DataView, at: number) => number;
    readonly packed?: (bytes: ArrayBuffer) => GltfNumbers;
}

export interface GltfMetalRoughness {
    readonly baseColorFactor?: readonly number[];
    readonly baseColorTexture?: object;
    readonly metallicFactor?: number;
    readonly roughnessFactor?: number;
}

export interface GltfMaterial {
    readonly alphaMode?: string;
    readonly doubleSided?: boolean;
    readonly pbrMetallicRoughness?: GltfMetalRoughness;
}

export interface GltfJson {
    readonly extensionsRequired?: readonly string[];
    readonly materials?: readonly GltfMaterial[];
    readonly scene?: number;
    readonly scenes?: readonly GltfScene[];
    readonly nodes?: readonly GltfNode[];
}

/**
 * A unit that lengths can be in, by its name.
 */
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

export interface TriangleSource {
    readonly positions: ArrayLike<number>;
    readonly indices: ArrayLike<number>;
    readonly first?: number;
    readonly stride?: number;
}

export type RaySide = "front" | "back" | "both";

export interface RayHit {
    readonly reach: number;
    readonly triangle: number;
    readonly weights: Inputs.Base.Vector3;
}

export interface MeasuredPath {
    readonly points: readonly Inputs.Base.Point3[];
    readonly lengths: readonly number[];
    readonly total: number;
    readonly closed: boolean;
}

export interface PathPlace {
    readonly point: Inputs.Base.Point3;
    readonly direction: Inputs.Base.Vector3;
}

export interface NumberLimits {
    readonly above?: number;
    readonly atLeast?: number;
    readonly below?: number;
    readonly atMost?: number;
}

export type FoundGap = Omit<Inputs.Base.MeshClearance3, "distance">;

export interface TreeGapSettings {
    readonly matrix?: Inputs.Base.TransformMatrix | undefined;
    readonly within?: number | undefined;
    readonly before?: Pick<FoundGap, "triangle1" | "triangle2"> | undefined;
    readonly isAnyEnough?: boolean | undefined;
    readonly placedAt?: number | undefined;
}

export interface ClearanceAsked extends Pick<TreeGapSettings, "within" | "before"> {
    readonly first: TriangleTree;
    readonly second: TriangleTree;
    readonly place: Inputs.Base.TransformMatrix;
    readonly matrix: Inputs.Base.TransformMatrix;
}
