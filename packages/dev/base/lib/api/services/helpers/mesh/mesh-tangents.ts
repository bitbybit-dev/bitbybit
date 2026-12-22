import type * as Inputs from "../../../inputs";
import { axesAlong, unitOf } from "../geometry/frame-axes";
import { cross3, dot3, length3, scale3, subtract3, vectorAt } from "../geometry/vectors";

type Vec3 = Inputs.Base.Vector3;

const CORNERS = 3;
const COORDINATES = 3;
const UV_SIZE = 2;
const TANGENT_SIZE = 4;
const SIGN_AT = 3;
const ORIGIN: Vec3 = [0, 0, 0];
const ALONG_X: Vec3 = [1, 0, 0];

const uvAt = (uvs: ArrayLike<number>, index: number): [number, number] => [uvs[index * UV_SIZE]!, uvs[index * UV_SIZE + 1]!];

const flattened = (vector: Vec3, normal: Vec3 | undefined): Vec3 => normal === undefined ? vector : subtract3(vector, scale3(normal, dot3(vector, normal)));

/**
 * How a point moves on a triangle as each of its texture coordinates grows by 1.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param uvs - Flat array of texture coordinates, two per point
 * @param corners - The triangle's three points by number
 * @returns The movement along u and the one along v, or undefined where the coordinates lie on one line
 */
export const uvDirections = (positions: ArrayLike<number>, uvs: ArrayLike<number>, corners: readonly [number, number, number]): [Vec3, Vec3] | undefined => {
    const [a, b, c] = corners;
    const origin = vectorAt(positions, a);
    const first = subtract3(vectorAt(positions, b), origin);
    const second = subtract3(vectorAt(positions, c), origin);
    const [ua, va] = uvAt(uvs, a);
    const [ub, vb] = uvAt(uvs, b);
    const [uc, vc] = uvAt(uvs, c);
    const [du1, dv1, du2, dv2] = [ub - ua, vb - va, uc - ua, vc - va];
    const determinant = du1 * dv2 - du2 * dv1;
    if (!(Math.abs(determinant) > 0)) {
        return undefined;
    }
    const alongU = scale3(subtract3(scale3(first, dv2), scale3(second, dv1)), 1 / determinant);
    const alongV = scale3(subtract3(scale3(second, du1), scale3(first, du2)), 1 / determinant);
    return [alongU, alongV];
};

const cornerAngle = (positions: ArrayLike<number>, at: number, next: number, last: number): number => {
    const origin = vectorAt(positions, at);
    const first = subtract3(vectorAt(positions, next), origin);
    const second = subtract3(vectorAt(positions, last), origin);
    return Math.atan2(length3(cross3(first, second)), dot3(first, second));
};

const addInto = (sums: Float64Array, vertex: number, vector: Vec3, weight: number): void => {
    const at = vertex * COORDINATES;
    sums[at] = sums[at]! + vector[0] * weight;
    sums[at + 1] = sums[at + 1]! + vector[1] * weight;
    sums[at + 2] = sums[at + 2]! + vector[2] * weight;
};

/**
 * Tangents for a mesh with normals and texture coordinates, as glTF reads them: four numbers per
 * point, a unit direction square to the point's normal along which u grows, then a sign. The
 * normal crossed with the direction, times the sign, points up the image, the way v falls, since v
 * runs down the image. Each triangle gives the directions u and v run across it; each of its
 * corners adds u's, laid flat against that corner's normal and scaled to length 1, weighted by the
 * corner's angle, and the sign follows v's directions summed the same way. A
 * point no triangle gives a direction, such as one whose triangles all have texture coordinates
 * in a line, takes the axis `axesAlong` squares to its normal and the sign 1; a point whose normal
 * has no length keeps u's direction as summed, with the sign 1.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param normals - Flat array of vertex normals, three per point
 * @param uvs - Flat array of texture coordinates, two per point
 * @param indices - Triangle indices
 * @returns Flat array of tangents [x,y,z,w,x,y,z,w,...]
 */
export function vertexTangents(positions: ArrayLike<number>, normals: ArrayLike<number>, uvs: ArrayLike<number>, indices: ArrayLike<number>): number[] {
    return Array.from(vertexTangentsInto(positions, normals, uvs, indices, new Float64Array(positions.length / COORDINATES * TANGENT_SIZE)));
}

/**
 * The tangents `vertexTangents` gives, written into a buffer the caller keeps, such as the
 * single-precision attribute a glTF writer stores. `output` holds at least four numbers per point.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param normals - Flat array of vertex normals, three per point
 * @param uvs - Flat array of texture coordinates, two per point
 * @param indices - Triangle indices
 * @param output - The buffer the tangents are written into, [x,y,z,w,...] from its start
 * @returns `output`, filled
 */
export const vertexTangentsInto = <T extends Float32Array | Float64Array>(positions: ArrayLike<number>, normals: ArrayLike<number>, uvs: ArrayLike<number>, indices: ArrayLike<number>, output: T): T => {
    const count = positions.length / COORDINATES;
    const alongSums = new Float64Array(count * COORDINATES);
    const upSums = new Float64Array(count * COORDINATES);
    const normalOf = (vertex: number): Vec3 | undefined => unitOf(vectorAt(normals, vertex));
    for (let at = 0; at + CORNERS - 1 < indices.length; at += CORNERS) {
        const corners: [number, number, number] = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
        const directions = uvDirections(positions, uvs, corners);
        if (directions === undefined) {
            continue;
        }
        const [alongU, alongV] = directions;
        corners.forEach((vertex, corner) => {
            const normal = normalOf(vertex);
            const along = unitOf(flattened(alongU, normal));
            const up = unitOf(flattened(scale3(alongV, -1), normal));
            const angle = cornerAngle(positions, vertex, corners[(corner + 1) % CORNERS]!, corners[(corner + 2) % CORNERS]!);
            if (along !== undefined) {
                addInto(alongSums, vertex, along, angle);
            }
            if (up !== undefined) {
                addInto(upSums, vertex, up, angle);
            }
        });
    }
    for (let vertex = 0; vertex < count; vertex++) {
        const normal = normalOf(vertex);
        const along = unitOf(vectorAt(alongSums, vertex));
        const tangent = along ?? (normal === undefined ? ALONG_X : axesAlong(ORIGIN, normal)!.x);
        const facing = along === undefined || normal === undefined ? 1 : dot3(cross3(normal, tangent), vectorAt(upSums, vertex));
        const at = vertex * TANGENT_SIZE;
        output[at] = tangent[0];
        output[at + 1] = tangent[1];
        output[at + 2] = tangent[2];
        output[at + SIGN_AT] = facing < 0 ? -1 : 1;
    }
    return output;
};
