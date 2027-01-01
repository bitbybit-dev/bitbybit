import type * as Inputs from "../../../inputs";
import { flatFaceWeights } from "./flat-face-weights";
import { creasedVertices, faceNormalsOf } from "./mesh-normals";
import { weldedCorners } from "./mesh-welding";

const MIN_SHARP_ANGLE_DEGREES = 50;
const CORNERS = 3;
const COORDINATES = 3;

const withoutEmpty = (positions: Float32Array, indices: Uint32Array): Uint32Array => {
    const normals = faceNormalsOf(positions, indices);
    return indices.filter((_, corner) => {
        const start = corner - corner % CORNERS;
        return normals[start] !== 0 || normals[start + 1] !== 0 || normals[start + 2] !== 0;
    });
};

const middleWhenFar = (corners: ArrayLike<number>): readonly number[] => {
    const [least, most] = [new Float64Array(COORDINATES).fill(Infinity), new Float64Array(COORDINATES).fill(-Infinity)];
    for (let at = 0; at < corners.length; at++) {
        const axis = at % COORDINATES;
        least[axis] = Math.min(least[axis]!, corners[at]!);
        most[axis] = Math.max(most[axis]!, corners[at]!);
    }
    const size = Math.max(...most.map((value, axis) => value - least[axis]!));
    return Array.from(most, (value, axis) => {
        const middle = (value + least[axis]!) / 2;
        return Math.abs(middle) > size ? middle : 0;
    });
};

const cornersFrom = (corners: ArrayLike<number>, middle: readonly number[]): Float32Array => {
    const near = new Float32Array(corners.length);
    for (let at = 0; at < near.length; at++) {
        near[at] = corners[at]! - middle[at % COORDINATES]!;
    }
    return near;
};

const firstCorners = (indices: Uint32Array): number[] => {
    const firsts: number[] = [];
    indices.forEach((point, corner) => {
        if (point === firsts.length) {
            firsts.push(corner);
        }
    });
    return firsts;
};

export const autoSmoothed = (corners: ArrayLike<number>): Inputs.Base.IndexedMesh => {
    const welded = weldedCorners(cornersFrom(corners, middleWhenFar(corners)));
    const firsts = firstCorners(welded.indices);
    const kept = withoutEmpty(welded.positions, welded.indices);
    const { sources, normals, indices } = creasedVertices(welded.positions, kept, MIN_SHARP_ANGLE_DEGREES, flatFaceWeights(welded.positions, kept));
    const positions = Array.from(sources).flatMap(point => {
        const at = firsts[point]! * COORDINATES;
        return [corners[at]! + 0, corners[at + 1]! + 0, corners[at + 2]! + 0];
    });
    return { positions, indices: Array.from(indices), normals: Array.from(normals, Math.fround) };
};
