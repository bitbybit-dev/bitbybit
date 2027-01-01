import type * as Inputs from "../../../inputs";
import type { GlbPrimitive, GltfNode } from "../helper-types";

export interface MeshFileLook {
    readonly color: string;
    readonly metallic: number;
    readonly roughness: number;
    readonly opacity: number;
    readonly isTwoSided: boolean;
}

export interface MeshFilePart {
    readonly names: readonly string[];
    readonly look: MeshFileLook | undefined;
    readonly mesh: Inputs.Base.IndexedMesh;
}

export interface GltfPlacedNode {
    readonly node: GltfNode;
    readonly names: readonly string[];
    readonly matrix: Inputs.Base.TransformMatrix;
}

export interface GltfCorners {
    readonly primitive: GlbPrimitive;
    readonly corners: number | undefined;
}

export interface GltfWaitingNode {
    readonly index: number;
    readonly names: readonly string[];
    readonly matrix: Inputs.Base.TransformMatrix;
}

export interface MeshFilePiece {
    readonly names: readonly string[];
    readonly look: MeshFileLook | undefined;
    readonly matrix: Inputs.Base.TransformMatrix;
    readonly positions: ArrayLike<number>;
    readonly normals: ArrayLike<number> | undefined;
    readonly triangles: readonly number[];
}

export type MeshFileShape = Pick<MeshFilePiece, "positions" | "normals" | "triangles">;

export interface CornerValues {
    readonly values: ArrayLike<number>;
    readonly indexes: readonly number[];
}

export interface FaceCorners {
    readonly corners: readonly number[];
    readonly sizes?: readonly number[] | undefined;
}

export interface ColladaFaces {
    readonly material: string | undefined;
    readonly read: MeshFileShape | undefined;
}

export interface ColladaStand {
    readonly name: string | undefined;
    readonly matrix: Inputs.Base.TransformMatrix;
    readonly inner: readonly Inputs.Text.XmlElement[];
}

export interface ColladaDrawing {
    readonly shape: MeshFileShape;
    readonly look: MeshFileLook | undefined;
}

export interface ColladaNode {
    readonly element: Inputs.Text.XmlElement;
    readonly names: readonly string[];
    readonly above: Inputs.Base.TransformMatrix;
    readonly depth: number;
}

export interface ObjGroup {
    readonly names: readonly string[];
    readonly sizes: number[];
    readonly corners: number[];
    readonly normals: number[];
}
