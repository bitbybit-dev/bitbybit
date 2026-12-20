import type { FaceRange } from "./draw-appearance";
import type { ImageDecal } from "./decal-text-types";

/**
 * A decal of a shape as flat arrays a renderer uploads: the triangles of its faces inside its box,
 * lifted off them, with two texture coordinates per vertex that lay its image across the box once,
 * and where the triangles of each face it covers are.
 * Experimental: its shape may still change.
 * @beta
 */
export interface DecalMesh {
    decal: ImageDecal;
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    uvs: Float32Array;
    faceRanges: FaceRange[];
}

/**
 * Where a decal sits in a mesh that holds the looks of a shape and then its decals: a start and a
 * count of its vertices and of its indices.
 * Experimental: its shape may still change.
 * @beta
 */
export interface DecalSpan {
    decal: ImageDecal;
    vertexStart: number;
    vertexCount: number;
    indexStart: number;
    indexCount: number;
}
