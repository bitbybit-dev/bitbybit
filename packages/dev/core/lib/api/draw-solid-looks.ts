import type * as Models from "./models";
import type { ManifoldMeshAttributes } from "./draw-helper-types";
import type { LookedSolidMesh, SolidLookMesh, SolidLooks, SolidLookSpan, SolidRuns } from "./draw-solid-looks-types";
import { baseLookOf } from "./draw-appearance";
import { lookedSolidMeshOf } from "./draw-look-maps";
import { mergedMeshBuffers } from "./mesh-buffers";

const POSITION_SIZE = 3;
const UV_SIZE = 2;
const BASE_GROUP = 0;

function triangleGroupsOf(triangles: number, runs: SolidRuns, looks: SolidLooks, appearances: readonly (Models.OCCT.DesignBuiltAppearance | undefined)[]): Uint32Array {
    const groups = new Uint32Array(triangles);
    const { runIndex, runOriginalID } = runs;
    if (runIndex === undefined || runOriginalID === undefined) {
        return groups;
    }
    const groupOfOriginal = new Map(looks.parts.map(part => [part.originalID, appearances.indexOf(part.look)]));
    for (let run = 0; run < runOriginalID.length; run++) {
        const end = run + 1 < runIndex.length ? runIndex[run + 1]! : triangles * POSITION_SIZE;
        groups.fill(groupOfOriginal.get(runOriginalID[run]!) ?? BASE_GROUP, runIndex[run]! / POSITION_SIZE, end / POSITION_SIZE);
    }
    return groups;
}

function groupMeshOf(mesh: ManifoldMeshAttributes, groups: Uint32Array, group: number, triangles: number): ManifoldMeshAttributes {
    const kept = new Int32Array(mesh.positions.length / POSITION_SIZE).fill(-1);
    const sources: number[] = [];
    const indices = new Uint32Array(triangles * POSITION_SIZE);
    let written = 0;
    groups.forEach((owner, triangle) => {
        if (owner !== group) {
            return;
        }
        for (let corner = 0; corner < POSITION_SIZE; corner++) {
            const vertex = mesh.indices[triangle * POSITION_SIZE + corner]!;
            if (kept[vertex]! < 0) {
                kept[vertex] = sources.length;
                sources.push(vertex);
            }
            indices[written++] = kept[vertex]!;
        }
    });
    const positions = new Float32Array(sources.length * POSITION_SIZE);
    const normals = new Float32Array(sources.length * POSITION_SIZE);
    const uvs = mesh.uvs === undefined ? undefined : new Float32Array(sources.length * UV_SIZE);
    sources.forEach((vertex, at) => {
        positions.set(mesh.positions.subarray(vertex * POSITION_SIZE, (vertex + 1) * POSITION_SIZE), at * POSITION_SIZE);
        normals.set(mesh.normals.subarray(vertex * POSITION_SIZE, (vertex + 1) * POSITION_SIZE), at * POSITION_SIZE);
        uvs?.set(mesh.uvs!.subarray(vertex * UV_SIZE, (vertex + 1) * UV_SIZE), at * UV_SIZE);
    });
    return uvs === undefined ? { positions, normals, indices } : { positions, normals, indices, uvs };
}

/**
 * A solid's triangles split by the look each wears, one mesh per look with its own vertices, for a
 * renderer that draws each look apart. A triangle wears the look of the pair naming the original
 * solid its run came from, else the base look; a solid without runs wears the base look whole. The
 * base look comes first, then the looks in the order the pairs first name them, and a look no
 * triangle wears is left out. Each look's mesh is laid as `lookedSolidMeshOf` lays a solid's, by
 * that look, and a part with no look keeps its mesh for the plain face color.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The positions, normals, triangles and any coordinates of the solid
 * @param runs - Which original solid each run of triangles came from
 * @param looks - The base look and the look of each original's part
 * @param fallbackColor - The color of a look that gives none
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @param minSharpAngle - The angle in degrees above which an edge stays sharp, for a mesh laid here
 * @returns One mesh per look worn, with its look
 * @beta
 */
export function solidLookMeshesOf(mesh: ManifoldMeshAttributes, runs: SolidRuns, looks: SolidLooks, fallbackColor: string, leftHanded: boolean, minSharpAngle: number): SolidLookMesh[] {
    const appearances = [looks.base, ...looks.parts.map(part => part.look)];
    const triangles = mesh.indices.length / POSITION_SIZE;
    const groups = triangleGroupsOf(triangles, runs, looks, appearances);
    const counts = new Uint32Array(appearances.length);
    groups.forEach(group => {
        counts[group]!++;
    });
    return appearances.flatMap((appearance, group): SolidLookMesh[] => {
        if (counts[group] === 0) {
            return [];
        }
        const part = counts[group] === triangles ? mesh : groupMeshOf(mesh, groups, group, counts[group]!);
        if (appearance === undefined) {
            return [{ ...part, look: undefined }];
        }
        const look = baseLookOf(appearance, fallbackColor);
        return [{ ...lookedSolidMeshOf(part, look, leftHanded, minSharpAngle), look }];
    });
}

/**
 * A solid's triangles split by the look each wears, as `solidLookMeshesOf` splits them, joined into
 * one set of flat arrays look after look, with where each look's vertices and indices sit, for a
 * renderer that draws the looks as parts of one mesh. A solid that wears one look keeps its arrays.
 * The coordinates are zeros on the looks that draw no images.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The positions, normals, triangles and any coordinates of the solid
 * @param runs - Which original solid each run of triangles came from
 * @param looks - The base look and the look of each original's part
 * @param fallbackColor - The color of a look that gives none
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @param minSharpAngle - The angle in degrees above which an edge stays sharp, for a mesh laid here
 * @returns The joined mesh and the span of each look it holds
 * @beta
 */
export function lookedSolidOf(mesh: ManifoldMeshAttributes, runs: SolidRuns, looks: SolidLooks, fallbackColor: string, leftHanded: boolean, minSharpAngle: number): LookedSolidMesh {
    const parts = solidLookMeshesOf(mesh, runs, looks, fallbackColor, leftHanded, minSharpAngle);
    if (parts.length === 1) {
        const [{ look, ...only }] = parts as [SolidLookMesh];
        return { ...only, looks: [{ look, vertexStart: 0, vertexCount: only.positions.length / POSITION_SIZE, indexStart: 0, indexCount: only.indices.length }] };
    }
    const { positions, normals, indices, uvs } = mergedMeshBuffers(parts);
    let vertexStart = 0;
    let indexStart = 0;
    const spans = parts.map((part): SolidLookSpan => {
        const span = { look: part.look, vertexStart, vertexCount: part.positions.length / POSITION_SIZE, indexStart, indexCount: part.indices.length };
        vertexStart += span.vertexCount;
        indexStart += span.indexCount;
        return span;
    });
    return { positions, normals, indices, ...(uvs === undefined ? {} : { uvs }), looks: spans };
}
