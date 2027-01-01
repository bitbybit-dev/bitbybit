import type * as Inputs from "../../../inputs";
import type { CreasedMesh, CreasedVertices } from "../helper-types";
import type { CornerGroup, CornerWeights } from "./mesh-normals-types";
import { compressedLists } from "../geometry/compressed-lists";
import { radiansOf } from "../geometry/scalars";
import { CROWDED_CORNERS, FEW_CORNERS, PACKED_CORNERS, PACKED_WIDTH, SURE_TURN } from "./mesh-normals.constants";

type Vector3 = Inputs.Base.Vector3;

const CORNERS = 3;
const COORDINATES = 3;
const Y = 1;
const Z = 2;
const ANGLE_SLACK = 1e-9;

const triangleNormalInto = (positions: ArrayLike<number>, indices: ArrayLike<number>, at: number, output: Float32Array | Float64Array, outputAt: number): void => {
    const a = indices[at]! * COORDINATES;
    const b = indices[at + 1]! * COORDINATES;
    const c = indices[at + 2]! * COORDINATES;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + Y]! - positions[a + Y]!;
    const uz = positions[b + Z]! - positions[a + Z]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + Y]! - positions[a + Y]!;
    const vz = positions[c + Z]! - positions[a + Z]!;
    output[outputAt] = uy * vz - uz * vy;
    output[outputAt + Y] = uz * vx - ux * vz;
    output[outputAt + Z] = ux * vy - uy * vx;
};

export const faceNormalsOf = (positions: ArrayLike<number>, indices: ArrayLike<number>): Float64Array => {
    const normals = new Float64Array(indices.length);
    for (let at = 0; at + CORNERS - 1 < indices.length; at += CORNERS) {
        triangleNormalInto(positions, indices, at, normals, at);
    }
    return normals;
};

/**
 * Smooth normals for a mesh that arrives without them: each point takes the sum of the normals of
 * the triangles around it, each as long as twice its triangle's area, scaled to length 1, so a large
 * triangle counts for more than a sliver and the mesh shades smoothly. A point that no triangle with
 * an area touches keeps a normal of zero.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param indices - Triangle indices
 * @returns Flat array of normals [nx,ny,nz,nx,ny,nz,...]
 */
export function computeVertexNormals(positions: ArrayLike<number>, indices: ArrayLike<number>): number[] {
    return Array.from(vertexNormalsInto(positions, indices, new Float64Array(positions.length)));
}

/**
 * The smooth normals `computeVertexNormals` gives, written into a buffer the caller keeps, so a mesh
 * whose points move every frame gets its normals with nothing allocated per triangle. `output` holds
 * at least as many numbers as `positions` and must not share memory with it.
 * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
 * @param indices - Triangle indices
 * @param output - The buffer the normals are written into, [nx,ny,nz,...] from its start
 * @returns `output`, filled
 */
export const vertexNormalsInto = <T extends Float32Array | Float64Array>(positions: ArrayLike<number>, indices: ArrayLike<number>, output: T): T => {
    output.fill(0, 0, positions.length);
    const face = new Float64Array(COORDINATES);
    for (let at = 0; at + CORNERS - 1 < indices.length; at += CORNERS) {
        triangleNormalInto(positions, indices, at, face, 0);
        for (let corner = at; corner < at + CORNERS; corner++) {
            const point = indices[corner]! * COORDINATES;
            output[point] = output[point]! + face[0]!;
            output[point + Y] = output[point + Y]! + face[Y]!;
            output[point + Z] = output[point + Z]! + face[Z]!;
        }
    }
    for (let at = 0; at + Z < positions.length; at += COORDINATES) {
        const length = Math.hypot(output[at]!, output[at + Y]!, output[at + Z]!);
        if (length > 0) {
            output[at] = output[at]! / length;
            output[at + Y] = output[at + Y]! / length;
            output[at + Z] = output[at + Z]! / length;
        }
    }
    return output;
};

const turnCosine = ({ faces, lengths }: CornerWeights, face: number, other: number): number => {
    if (!(lengths[face]! > 0 && lengths[other]! > 0)) {
        return other === face ? 1 : 0;
    }
    const [first, second] = [face * COORDINATES, other * COORDINATES];
    return (faces[first]! * faces[second]! + faces[first + Y]! * faces[second + Y]! + faces[first + Z]! * faces[second + Z]!) / (lengths[face]! * lengths[other]!);
};

const hasArea = (length: number): boolean => length > 0 && length < Infinity;

class CrowdedPoint {
    private readonly faces: Uint32Array;
    private readonly order: Uint32Array;
    private readonly units: Float64Array;
    private readonly shares: Float64Array;
    private readonly groups: CornerGroup[] = [];
    private readonly boxes: number[] = [];
    private readonly sums: number[] = [];
    private readonly unit = new Float64Array(COORDINATES);
    private readonly near: number[] = [];
    private readonly leastWidth: number;
    private readonly groupOfFace = new Map<number, number>();
    private readonly normals = new Map<number, Vector3>();
    private readonly made = new Map<string, number>();

    constructor(private readonly given: CornerWeights, corners: readonly number[]) {
        const { faces, lengths, weights } = given;
        const counted = corners.filter(corner => hasArea(lengths[Math.floor(corner / CORNERS)]!));
        this.faces = Uint32Array.from(counted, corner => Math.floor(corner / CORNERS));
        this.order = Uint32Array.from(counted.keys());
        this.units = Float64Array.from({ length: counted.length * COORDINATES }, (_, at) => this.partOf(faces, at) / lengths[this.faces[Math.floor(at / COORDINATES)]!]!);
        this.shares = Float64Array.from({ length: counted.length * COORDINATES }, (_, at) => {
            const place = Math.floor(at / COORDINATES);
            return (weights === undefined ? 1 : weights[counted[place]!]! / lengths[this.faces[place]!]!) * this.partOf(faces, at);
        });
        this.leastWidth = counted.length > PACKED_CORNERS ? PACKED_WIDTH : 0;
        if (counted.length > 0) {
            this.group(0, counted.length);
        }
    }

    normalOf(face: number): Vector3 {
        const { given: { faces, lengths, cosine }, groups, unit } = this;
        if (groups.length === 0 || (!hasArea(lengths[face]!) && cosine > 0)) {
            return [0, 0, 0];
        }
        if (!hasArea(lengths[face]!)) {
            return [this.sums[0]!, this.sums[Y]!, this.sums[Z]!];
        }
        const own = this.groupOfFace.get(face);
        const known = own === undefined ? undefined : this.normals.get(own);
        if (known !== undefined) {
            return known;
        }
        const like = own === undefined ? face : this.faces[this.order[groups[own]!.from]!]!;
        for (let axis = 0; axis < COORDINATES; axis++) {
            unit[axis] = faces[like * COORDINATES + axis]! / lengths[like]!;
        }
        this.sumNear(like, 0, 0);
        const normal: Vector3 = [this.near[0]!, this.near[Y]!, this.near[Z]!];
        if (own !== undefined) {
            this.normals.set(own, normal);
        }
        return normal;
    }

    madeBefore(normal: Vector3, next: number): number {
        const key = normal.join(" ");
        const index = this.made.get(key) ?? next;
        this.made.set(key, index);
        return index;
    }

    private partOf(faces: Float64Array, at: number): number {
        return faces[this.faces[Math.floor(at / COORDINATES)]! * COORDINATES + at % COORDINATES]!;
    }

    private group(from: number, to: number): number {
        const { groups, boxes, sums, order, units } = this;
        const own = groups.length;
        const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
        for (let at = from; at < to; at++) {
            for (let axis = 0; axis < COORDINATES; axis++) {
                const value = units[order[at]! * COORDINATES + axis]!;
                low[axis] = Math.min(low[axis]!, value);
                high[axis] = Math.max(high[axis]!, value);
            }
        }
        const widths = high.map((value, axis) => value - low[axis]!);
        const widest = Math.max(...widths);
        const isOneWay = widest <= this.leastWidth;
        groups.push({ from, to, isOneWay, halves: undefined });
        boxes.push(...low, ...high);
        sums.push(0, 0, 0);
        if (isOneWay || to - from <= FEW_CORNERS) {
            for (let at = from; at < to; at++) {
                this.addShare(at, sums, own * COORDINATES);
                if (isOneWay) {
                    this.groupOfFace.set(this.faces[order[at]!]!, own);
                }
            }
            return own;
        }
        const axis = widths.indexOf(widest);
        const middle = this.split(from, to, axis, (low[axis]! + high[axis]!) / 2, high[axis]!);
        const halves = [this.group(from, middle), this.group(middle, to)] as const;
        groups[own] = { from, to, isOneWay, halves };
        for (let along = 0; along < COORDINATES; along++) {
            sums[own * COORDINATES + along] = sums[halves[0] * COORDINATES + along]! + sums[halves[1] * COORDINATES + along]!;
        }
        return own;
    }

    private split(from: number, to: number, axis: number, middle: number, most: number): number {
        const { order, units } = this;
        let end = from;
        for (let at = from; at < to; at++) {
            const place = order[at]!;
            const value = units[place * COORDINATES + axis]!;
            if (value <= middle && value < most) {
                order[at] = order[end]!;
                order[end] = place;
                end++;
            }
        }
        return end;
    }

    private addShare(at: number, output: number[], outputAt: number): void {
        const place = this.order[at]! * COORDINATES;
        for (let axis = 0; axis < COORDINATES; axis++) {
            output[outputAt + axis] = output[outputAt + axis]! + this.shares[place + axis]!;
        }
    }

    private sumNear(face: number, group: number, output: number): void {
        const { given, groups, boxes, sums, unit, near } = this;
        const box = group * 2 * COORDINATES;
        let least = 0;
        let most = 0;
        for (let axis = 0; axis < COORDINATES; axis++) {
            const first = unit[axis]! * boxes[box + axis]!;
            const second = unit[axis]! * boxes[box + COORDINATES + axis]!;
            least += Math.min(first, second);
            most += Math.max(first, second);
        }
        const { from, to, isOneWay, halves } = groups[group]!;
        const isIn = least >= given.cosine + SURE_TURN || (most >= given.cosine - SURE_TURN && isOneWay && turnCosine(given, face, this.faces[this.order[from]!]!) >= given.cosine);
        for (let axis = 0; axis < COORDINATES; axis++) {
            near[output + axis] = isIn ? sums[group * COORDINATES + axis]! : 0;
        }
        if (isIn || isOneWay || most < given.cosine - SURE_TURN) {
            return;
        }
        if (halves === undefined) {
            for (let at = from; at < to; at++) {
                if (turnCosine(given, face, this.faces[this.order[at]!]!) >= given.cosine) {
                    this.addShare(at, near, output);
                }
            }
            return;
        }
        this.sumNear(face, halves[0], output);
        this.sumNear(face, halves[1], output + COORDINATES);
        for (let axis = 0; axis < COORDINATES; axis++) {
            near[output + axis] = near[output + axis]! + near[output + COORDINATES + axis]!;
        }
    }
}

/**
 * Normals that keep sharp edges sharp: around each point, a triangle's corner takes the
 * area-weighted sum of the normals of the triangles around that point that turn from it by less than
 * `minSharpAngle` degrees. Where corners of one point end up with different normals the point is
 * split, so a cube keeps hard edges while a cylinder's side stays smooth. Gives, for each point made,
 * the point it was made from, its normal, and the triangles over the points made; points no
 * triangle uses are left out.
 */
export const creasedVertices = (positions: ArrayLike<number>, indices: ArrayLike<number>, minSharpAngle: number, weights?: ArrayLike<number>): CreasedVertices => {
    const vertexCount = Math.floor(positions.length / COORDINATES);
    const triangleCount = Math.floor(indices.length / CORNERS);
    const weighted = faceNormalsOf(positions, indices);
    const lengths = new Float64Array(triangleCount);
    for (let face = 0; face < triangleCount; face++) {
        lengths[face] = Math.hypot(weighted[face * COORDINATES]!, weighted[face * COORDINATES + Y]!, weighted[face * COORDINATES + Z]!);
    }
    const [starts, corners] = compressedLists(vertexCount, indices, (at) => at);
    const cosine = Math.cos(radiansOf(minSharpAngle)) - ANGLE_SLACK;
    const given: CornerWeights = { faces: weighted, lengths, weights, cosine };
    const sources: number[] = [];
    const outNormals: number[] = [];
    const outIndices = new Uint32Array(triangleCount * CORNERS);
    const made: number[][] = Array.from({ length: vertexCount }, () => []);
    const crowds = new Map<number, CrowdedPoint>();
    const crowdAt = (vertex: number): CrowdedPoint | undefined => {
        const [from, to] = [starts[vertex]!, starts[vertex + 1]!];
        if (to - from <= CROWDED_CORNERS) {
            return undefined;
        }
        const crowd = crowds.get(vertex) ?? new CrowdedPoint(given, Array.from({ length: to - from }, (_, at) => corners[from + at]!));
        crowds.set(vertex, crowd);
        return crowd;
    };
    for (let corner = 0; corner < triangleCount * CORNERS; corner++) {
        const face = Math.floor(corner / CORNERS);
        const vertex = indices[corner]!;
        const crowd = crowdAt(vertex);
        let [nx, ny, nz] = crowd?.normalOf(face) ?? [0, 0, 0];
        for (let around = starts[vertex]!; crowd === undefined && around < starts[vertex + 1]!; around++) {
            const otherCorner = corners[around]!;
            const other = Math.floor(otherCorner / CORNERS);
            if (turnCosine(given, face, other) >= cosine) {
                const share = weights === undefined || lengths[other] === 0 ? 1 : weights[otherCorner]! / lengths[other]!;
                nx += share * weighted[other * COORDINATES]!;
                ny += share * weighted[other * COORDINATES + Y]!;
                nz += share * weighted[other * COORDINATES + Z]!;
            }
        }
        const length = Math.hypot(nx, ny, nz);
        if (length > 0) {
            nx /= length;
            ny /= length;
            nz /= length;
        }
        const next = sources.length;
        const index = crowd?.madeBefore([nx, ny, nz], next)
            ?? made[vertex]!.find((known) => outNormals[known * COORDINATES] === nx && outNormals[known * COORDINATES + Y] === ny && outNormals[known * COORDINATES + Z] === nz) ?? next;
        outIndices[corner] = index;
        if (index === next) {
            sources.push(vertex);
            outNormals.push(nx, ny, nz);
            made[vertex]!.push(index);
        }
    }
    return { sources: Uint32Array.from(sources), normals: Float64Array.from(outNormals), indices: outIndices };
};

export const creasedMesh = (positions: ArrayLike<number>, indices: ArrayLike<number>, minSharpAngle: number, weights?: ArrayLike<number>): CreasedMesh => {
    const creased = creasedVertices(positions, indices, minSharpAngle, weights);
    const outPositions = new Float32Array(creased.sources.length * COORDINATES);
    creased.sources.forEach((vertex, at) => {
        outPositions[at * COORDINATES] = positions[vertex * COORDINATES]!;
        outPositions[at * COORDINATES + Y] = positions[vertex * COORDINATES + Y]!;
        outPositions[at * COORDINATES + Z] = positions[vertex * COORDINATES + Z]!;
    });
    return { positions: outPositions, normals: Float32Array.from(creased.normals), indices: creased.indices };
};
