import type * as Inputs from "../../../inputs";
import type { CompressedRows, SparseRowsBuilder } from "../geometry/sparse-rows";
import type { SurfaceForm } from "../nurbs/nurbs-types";

export type SubdCage = Inputs.Base.SubdCage;
export type SubdCrease = Inputs.Base.SubdCrease;
export type SubdEdge = Inputs.Base.SubdEdge;
export type SubdInfo = Inputs.Base.SubdInfo;
export type SubdMap = Inputs.Base.SubdMap;
export type SubdSymmetry = Inputs.Base.SubdSymmetry;
export type SubdUvs = Inputs.Base.SubdUvs;
export type SurfaceAddress = Inputs.Base.SurfaceAddress;
export type ThickenSide = "inside" | "outside" | "both";

export interface SubdTopology {
    readonly pointCount: number;
    readonly faceStart: Int32Array;
    readonly faceCorners: Int32Array;
    readonly sideEdges: Int32Array;
    readonly edgeEnds: Int32Array;
    readonly edgeFaces: Int32Array;
    readonly pointEdgeStart: Int32Array;
    readonly pointEdges: Int32Array;
    readonly pointFaceStart: Int32Array;
    readonly pointFaces: Int32Array;
}

export interface SubdLevel {
    readonly topology: SubdTopology;
    readonly sharpness: Float64Array;
    readonly held: Uint8Array;
}

export interface PointMasks {
    readonly addSmooth: (rows: SparseRowsBuilder, topology: SubdTopology, point: number, share: number) => void;
    readonly creaseCenterShare: number;
    readonly creaseNeighborShare: number;
}

export interface FaceLoops {
    readonly faceStart: Int32Array;
    readonly faceCorners: Int32Array;
}

export interface CheckedUvs {
    readonly coordinates: Float64Array;
    readonly corners: Int32Array;
}

export interface CheckedCage {
    readonly level: SubdLevel;
    readonly positions: Float64Array;
    readonly pointIds: readonly string[];
    readonly faceIds: readonly string[];
    readonly pointIndex: ReadonlyMap<string, number>;
    readonly faceIndex: ReadonlyMap<string, number>;
    readonly uvs?: CheckedUvs | undefined;
}

export interface IndexedCrease {
    readonly a: number;
    readonly b: number;
    readonly sharpness: number;
}

export interface CheckedCrease extends IndexedCrease {
    readonly edge: number;
}

export interface SubdividedPoints {
    readonly level: SubdLevel;
    readonly positions: Float64Array;
}

export interface ComposedRows {
    readonly level: SubdLevel;
    readonly rows: CompressedRows;
    readonly parents: readonly SubdTopology[];
}

export interface LimitMesh {
    readonly level: SubdLevel;
    readonly positions: Float64Array;
    readonly normals: Float64Array;
    readonly triangles: number[];
}

export interface RowsShape {
    readonly name: string;
    readonly row: string;
    readonly whole: string;
    readonly leastRows: number;
    readonly leastPoints: number;
    readonly rowsNote: string;
    readonly pointsNote: string;
}

export interface BoxSizes {
    readonly width: number;
    readonly height: number;
    readonly length: number;
}

export interface BoxSpans {
    readonly widthSpans: number;
    readonly heightSpans: number;
    readonly lengthSpans: number;
}

export interface FaceQuad {
    readonly face: number;
    readonly u: number;
    readonly v: number;
    readonly fromLevel: number;
}

export interface LocatedQuad {
    readonly face: number;
    readonly u: number;
    readonly v: number;
    readonly alongU: readonly [number, number];
}

export interface CornerUv {
    readonly key: string;
    readonly uv: Inputs.Base.Point2;
}

export interface KeptFace {
    readonly face: number;
    readonly corners: readonly number[];
}

export interface DraftUvs {
    readonly checked: CheckedCage;
    readonly source: CheckedUvs;
    readonly given: SubdUvs;
    readonly edited?: CornerUv[][] | undefined;
}

export type PointLineage =
    | { readonly kind: "point"; readonly point: number }
    | { readonly kind: "edge"; readonly a: number; readonly b: number }
    | { readonly kind: "unknown" };

export interface CageDraft {
    readonly points: Inputs.Base.Point3[];
    readonly faces: number[][];
    readonly pointIds: string[];
    readonly faceIds: string[];
    readonly creases: SubdCrease[];
    readonly corners: string[];
    readonly tags: Record<string, string[]> | undefined;
    readonly symmetry: SubdSymmetry | undefined;
    readonly pointOrigins: ReadonlyMap<string, PointLineage>;
    readonly faceOrigins: ReadonlyMap<string, number>;
    readonly uvs?: DraftUvs | undefined;
}

export interface EdgePoints {
    readonly points: Inputs.Base.Point3[];
    readonly pointIds: string[];
    readonly pointOrigins: ReadonlyMap<string, PointLineage>;
    readonly middles: Map<number, number>;
    readonly splitIds: Map<number, string>;
}

export interface EditRequest {
    readonly request: string;
    readonly property: string;
}

export interface SymmetryMove {
    readonly symmetry: Inputs.Base.TransformMatrix;
    readonly transformation: Inputs.Base.TransformMatrix;
}

export interface OrientedEdge {
    readonly a: number;
    readonly b: number;
    readonly edge: number;
}

export interface EdgeWalk {
    readonly edges: OrientedEdge[];
    readonly faces: number[];
    readonly closed: boolean;
    readonly revisits: boolean;
}

export interface SideSlot {
    readonly face: number;
    readonly slot: number;
}

export interface ThickenChoices {
    placement: ThickenSide;
    sharpness: number;
    skinNamed: string | undefined;
    rimNamed: string | undefined;
    loop: number | undefined;
}

export interface SkinPoints {
    readonly outer: Int32Array;
    readonly inner: Int32Array;
}

export interface PointCopy {
    readonly point: number;
    readonly region: number;
    readonly faces: readonly number[];
}

export interface ShellEdit {
    readonly checked: CheckedCage;
    readonly draft: CageDraft;
    readonly selected: Uint8Array;
    readonly shell: RegionShell;
}

export interface ShellPlan {
    readonly pointMark: string;
    readonly faceMark: string;
    readonly placeCopy: (copy: PointCopy) => Inputs.Base.Point3;
    readonly placeInside: (point: number, region: number) => Inputs.Base.Point3;
    readonly tag: string | undefined;
    readonly refines: boolean;
    readonly request: EditRequest;
}

export interface RegionShell {
    readonly regionOfFace: Int32Array;
    readonly regionOfPoint: Int32Array;
    readonly regionCount: number;
    readonly copyOfCorner: Int32Array;
    readonly copies: PointCopy[];
    readonly sides: SideSlot[];
}

export interface CagePlane {
    readonly origin: Inputs.Base.Point3;
    readonly normal: Inputs.Base.Vector3;
}

export interface CoarseQuadIds {
    readonly faceIds: readonly string[];
    readonly quadIds: readonly string[];
}

export interface FineLevels {
    readonly levels: readonly SubdLevel[];
    readonly positions: Float64Array;
}

export interface FineGrid {
    readonly span: number;
    readonly points: Int32Array;
    readonly cells: Int32Array;
}

export interface GridSide {
    readonly start: readonly [number, number];
    readonly along: readonly [number, number];
    readonly inward: readonly [number, number];
}

export interface PatchNet {
    readonly form: SurfaceForm;
    readonly labelsU: ReadonlyMap<number, number>;
    readonly labelsV: ReadonlyMap<number, number>;
}

export interface PointFan {
    readonly sectors: SideSlot[];
    readonly edges: number[];
}

export type CornerSmoothing =
    | { readonly kind: "ring"; readonly sectors: SideSlot[] }
    | { readonly kind: "sector"; readonly sectors: SideSlot[]; readonly angle: number; readonly endsHeld: boolean };

export interface FanPoles {
    readonly read: (sector: number, a: number, b: number) => Inputs.Base.Vector3;
    readonly write: (sector: number, a: number, b: number, value: Inputs.Base.Vector3) => void;
    readonly shift: (sector: number, a: number, b: number, by: Inputs.Base.Vector3) => void;
}

export interface EdgePoles {
    readonly first: Inputs.Base.Vector3;
    readonly second: Inputs.Base.Vector3;
    readonly outer: Inputs.Base.Vector3;
}
