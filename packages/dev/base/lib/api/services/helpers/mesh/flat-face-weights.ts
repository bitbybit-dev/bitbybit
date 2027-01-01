import { compressedLists } from "../geometry/compressed-lists";
import { radiansOf } from "../geometry/scalars";
import { faceNormalsOf } from "./mesh-normals";
import { CROWDED_CORNERS } from "./mesh-normals.constants";

const CORNERS = 3;
const COORDINATES = 3;
const MOST_LEAN_IN_A_FACE_DEGREES = 1;
const LEAST_COSINE = Math.cos(radiansOf(MOST_LEAN_IN_A_FACE_DEGREES));

const cornerAngle = (positions: ArrayLike<number>, at: number, next: number, last: number): number => {
    let along = 0;
    let first = 0;
    let second = 0;
    for (let axis = 0; axis < COORDINATES; axis++) {
        const place = positions[at * COORDINATES + axis]!;
        const to = positions[next * COORDINATES + axis]! - place;
        const from = positions[last * COORDINATES + axis]! - place;
        along += to * from;
        first += to * to;
        second += from * from;
    }
    const lengths = Math.sqrt(first * second);
    return lengths > 0 ? Math.acos(Math.min(1, Math.max(-1, along / lengths))) : 0;
};

export const flatFaceWeights = (positions: ArrayLike<number>, indices: ArrayLike<number>): Float64Array => {
    const normals = faceNormalsOf(positions, indices);
    const count = Math.floor(indices.length / CORNERS);
    const areas = Float64Array.from({ length: count }, (_, face) => Math.hypot(normals[face * COORDINATES]!, normals[face * COORDINATES + 1]!, normals[face * COORDINATES + 2]!));
    const [starts, around] = compressedLists(Math.floor(positions.length / COORDINATES), indices, at => Math.floor(at / CORNERS));
    const isInLine = (triangle: number, largest: number): boolean => {
        let product = 0;
        for (let axis = 0; axis < COORDINATES; axis++) {
            product += normals[triangle * COORDINATES + axis]! * normals[largest * COORDINATES + axis]!;
        }
        return areas[triangle]! > 0 && product >= LEAST_COSINE * areas[triangle]! * areas[largest]!;
    };
    const holds = (triangle: number, point: number): boolean => indices[triangle * CORNERS] === point || indices[triangle * CORNERS + 1] === point || indices[triangle * CORNERS + 2] === point;
    const fewestAround = (triangle: number, corner: number): [number, number] => {
        const first = indices[triangle * CORNERS + corner]!;
        const second = indices[triangle * CORNERS + (corner + 1) % CORNERS]!;
        return starts[first + 1]! - starts[first]! <= starts[second + 1]! - starts[second]! ? [first, second] : [second, first];
    };
    const passed = new Map<number, number>();
    const isPassedOften = (point: number, end: number): boolean => {
        if (starts[point + 1]! - starts[point]! <= CROWDED_CORNERS) {
            return false;
        }
        const edge = point * starts.length + end;
        const times = passed.get(edge) ?? 0;
        passed.set(edge, times + 1);
        return times >= CROWDED_CORNERS;
    };
    const whole = new Float64Array(count);
    const isTaken = new Uint8Array(count);
    const faceFrom = (largest: number): number[] => {
        const face = [largest];
        isTaken[largest] = 1;
        for (const triangle of face) {
            for (let corner = 0; corner < CORNERS; corner++) {
                const [point, end] = fewestAround(triangle, corner);
                if (isPassedOften(point, end)) {
                    continue;
                }
                for (let at = starts[point]!; at < starts[point + 1]!; at++) {
                    const next = around[at]!;
                    if (isTaken[next] === 0 && holds(next, end) && isInLine(next, largest)) {
                        isTaken[next] = 1;
                        face.push(next);
                    }
                }
            }
        }
        return face;
    };
    Uint32Array.from({ length: count }, (_, triangle) => triangle).sort((first, second) => areas[second]! - areas[first]! || first - second).forEach(largest => {
        if (isTaken[largest] === 0) {
            const face = faceFrom(largest);
            const area = face.reduce((sum, triangle) => sum + areas[triangle]!, 0);
            face.forEach(triangle => { whole[triangle] = area; });
        }
    });
    return Float64Array.from({ length: count * CORNERS }, (_, corner) => {
        const start = corner - corner % CORNERS;
        const [next, last] = [indices[start + (corner + 1) % CORNERS]!, indices[start + (corner + 2) % CORNERS]!];
        return whole[start / CORNERS]! * cornerAngle(positions, indices[corner]!, next, last);
    });
};
