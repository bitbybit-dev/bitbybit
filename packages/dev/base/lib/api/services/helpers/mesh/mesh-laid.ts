import type { LaidMesh } from "../helper-types";
import { creasedVertices } from "./mesh-normals";

const COORDINATES = 3;
const UV_SIZE = 2;
const NOT_SEEN = -1;

const sharedPointIndices = (positions: ArrayLike<number>, indices: ArrayLike<number>): Uint32Array => {
    const firstAt = new Map<string, number>();
    const sharedPoint = new Int32Array(positions.length / COORDINATES).fill(NOT_SEEN);
    const shared = new Uint32Array(indices.length);
    for (let corner = 0; corner < indices.length; corner++) {
        const point = indices[corner]!;
        if (sharedPoint[point] === NOT_SEEN) {
            const place = `${positions[point * COORDINATES]},${positions[point * COORDINATES + 1]},${positions[point * COORDINATES + 2]}`;
            const first = firstAt.get(place) ?? point;
            firstAt.set(place, first);
            sharedPoint[point] = first;
        }
        shared[corner] = sharedPoint[point]!;
    }
    return shared;
};

/**
 * A mesh with texture coordinates given per corner, split into the points a renderer or a file
 * needs. Points at exactly the same place count as one, so a mesh already split along a seam
 * shades smoothly across it. The normals are creased as `creasedVertices` creases them, smooth
 * across edges flatter than `minSharpAngle`, and each creased point is split again wherever its
 * corners take different coordinates, so a seam in the image or a sharp edge gives a point per side.
 * The triangles keep the mesh's order and winding; `sources` names the mesh's point each new point
 * copies, the first one used at that place, and points no triangle uses are left out.
 */
export const laidMesh = (positions: ArrayLike<number>, indices: ArrayLike<number>, corners: ArrayLike<number>, minSharpAngle: number): LaidMesh => {
    const creased = creasedVertices(positions, sharedPointIndices(positions, indices), minSharpAngle);
    const sources: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const made: number[][] = Array.from({ length: creased.sources.length }, () => []);
    const laidIndices = new Uint32Array(creased.indices.length);
    for (let corner = 0; corner < creased.indices.length; corner++) {
        const vertex = creased.indices[corner]!;
        const u = corners[corner * UV_SIZE]!;
        const v = corners[corner * UV_SIZE + 1]!;
        const reuse = made[vertex]!.find(index => uvs[index * UV_SIZE] === u && uvs[index * UV_SIZE + 1] === v);
        if (reuse !== undefined) {
            laidIndices[corner] = reuse;
            continue;
        }
        const index = sources.length;
        sources.push(creased.sources[vertex]!);
        normals.push(creased.normals[vertex * COORDINATES]!, creased.normals[vertex * COORDINATES + 1]!, creased.normals[vertex * COORDINATES + 2]!);
        uvs.push(u, v);
        made[vertex]!.push(index);
        laidIndices[corner] = index;
    }
    const laidPositions = new Float64Array(sources.length * COORDINATES);
    sources.forEach((source, at) => {
        laidPositions[at * COORDINATES] = positions[source * COORDINATES]!;
        laidPositions[at * COORDINATES + 1] = positions[source * COORDINATES + 1]!;
        laidPositions[at * COORDINATES + 2] = positions[source * COORDINATES + 2]!;
    });
    return { positions: laidPositions, normals: Float64Array.from(normals), uvs: Float64Array.from(uvs), indices: laidIndices, sources: Uint32Array.from(sources) };
};
