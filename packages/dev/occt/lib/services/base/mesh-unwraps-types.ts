import type { MeshBuffers } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";

/** A set of faces laid flat together, as the kernel answers it: a u and a v for every node of the mesh. */
export interface UnwrappedNodes {
    id?: string | undefined;
    faces: number[];
    seams: number[];
    coordinates: Float64Array;
    faceCharts: Int32Array;
    overlaps: Int32Array;
    chartCount: number;
    width: number;
    height: number;
}

/** A set of faces to lay flat together, checked, with the directions its pieces stand by: up, then right. */
export interface CheckedUnwrap {
    id: string | undefined;
    faces: number[] | undefined;
    exceptFaces: number[] | undefined;
    seams: number[] | undefined;
    stance: number[];
}

/** How many faces and edges a mesh has a record of. */
export interface MeshCounts {
    faces: number;
    edges: number;
}

export type NodeUnwraps = (buffers: MeshBuffers, counts: MeshCounts) => UnwrappedNodes[];
