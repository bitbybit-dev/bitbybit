import type * as Models from "./models";
import type { ManifoldMeshAttributes } from "./draw-helper-types";
import type { LookedSolidMesh, SolidLookMesh, SolidLooks, SolidLookSpan, SolidRuns } from "./draw-solid-looks-types";
import { baseLookOf } from "./draw-appearance";
import { lookedSolidMeshOf } from "./draw-look-maps";
import { mergedMeshBuffers, meshSpansOf } from "./mesh-buffers";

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

function trianglesByGroup(groups: Uint32Array, count: number): Uint32Array[] {
    const sizes = new Uint32Array(count);
    groups.forEach(group => {
        sizes[group]!++;
    });
    const triangles = Array.from(sizes, size => new Uint32Array(size));
    const written = new Uint32Array(count);
    groups.forEach((group, triangle) => {
        triangles[group]![written[group]!++] = triangle;
    });
    return triangles;
}

function verticesOf(values: Float32Array, size: number, vertices: readonly number[]): Float32Array {
    const picked = new Float32Array(vertices.length * size);
    vertices.forEach((vertex, at) => {
        for (let component = 0; component < size; component++) {
            picked[at * size + component] = values[vertex * size + component]!;
        }
    });
    return picked;
}

function groupMeshOf(mesh: ManifoldMeshAttributes, triangles: Uint32Array): ManifoldMeshAttributes {
    const kept = new Int32Array(mesh.positions.length / POSITION_SIZE).fill(-1);
    const sources: number[] = [];
    const indices = new Uint32Array(triangles.length * POSITION_SIZE);
    triangles.forEach((triangle, at) => {
        for (let corner = 0; corner < POSITION_SIZE; corner++) {
            const vertex = mesh.indices[triangle * POSITION_SIZE + corner]!;
            if (kept[vertex]! < 0) {
                kept[vertex] = sources.length;
                sources.push(vertex);
            }
            indices[at * POSITION_SIZE + corner] = kept[vertex]!;
        }
    });
    return {
        positions: verticesOf(mesh.positions, POSITION_SIZE, sources),
        normals: verticesOf(mesh.normals, POSITION_SIZE, sources),
        indices,
        ...(mesh.uvs === undefined ? {} : { uvs: verticesOf(mesh.uvs, UV_SIZE, sources) }),
    };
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
    const worn = trianglesByGroup(triangleGroupsOf(triangles, runs, looks, appearances), appearances.length);
    return appearances.flatMap((appearance, group): SolidLookMesh[] => {
        const own = worn[group]!;
        if (own.length === 0) {
            return [];
        }
        const part = own.length === triangles ? mesh : groupMeshOf(mesh, own);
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
    const spans = meshSpansOf(parts.map(part => ({ vertexCount: part.positions.length / POSITION_SIZE, indexCount: part.indices.length })));
    return { positions, normals, indices, ...(uvs === undefined ? {} : { uvs }), looks: parts.map(({ look }, at): SolidLookSpan => ({ look, ...spans[at]! })) };
}
