import type * as pc from "playcanvas";
import type { PlayCanvasSceneControlsOptions } from "../inputs/playcanvas-scene-controls-inputs";

export type Orbit = NonNullable<PlayCanvasSceneControlsOptions["orbit"]>;

export type NumberArray = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array;

export interface NumberArrayMaker {
    readonly BYTES_PER_ELEMENT: number;
    new(buffer: ArrayBufferLike, byteOffset: number, length: number): NumberArray;
}

export interface NumberKind {
    readonly Numbers: NumberArrayMaker;
    readonly most: number;
}

export interface VertexNumbers {
    readonly values: NumberArray;
    readonly first: number;
    readonly stride: number;
    readonly components: number;
    readonly perUnit: number;
    readonly type: number;
}

export interface WithMesh {
    readonly mesh: pc.Mesh;
}

export type DrawnInstance = pc.MeshInstance & WithMesh;

export interface ShellPiece {
    readonly source: DrawnInstance;
    readonly copy: pc.MeshInstance;
}
