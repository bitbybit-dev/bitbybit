import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, dot3, scale3, vectorAt } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { CELLS, LEAST_LEAN, MOST_JOINED, NUMBERS_PER_POINT, SAME_DIRECTION } from "./scene-rim.constants";

function cellsOf(positions: ArrayLike<number>, count: number): (index: number) => number {
    const low: Base.Vector3 = [Infinity, Infinity, Infinity];
    let size = 0;
    for (const axis of [0, 1, 2] as const) {
        let high = -Infinity;
        for (let index = axis; index < count * NUMBERS_PER_POINT; index += NUMBERS_PER_POINT) {
            low[axis] = Math.min(low[axis], positions[index]!);
            high = Math.max(high, positions[index]!);
        }
        size = Math.max(size, high - low[axis]);
    }
    const perUnit = size > 0 ? (CELLS - 1) / size : 0;
    return (index) => {
        const point = vectorAt(positions, index);
        const [x, y, z] = [Math.round((point[0] - low[0]) * perUnit), Math.round((point[1] - low[1]) * perUnit), Math.round((point[2] - low[2]) * perUnit)];
        return (x * CELLS + y) * CELLS + z;
    };
}

function outwardOf(normals: readonly Base.Vector3[]): Base.Vector3 {
    const middle = unitOf(normals.reduce(add3)) ?? normals[0]!;
    const lean = normals.reduce((least, normal) => Math.min(least, dot3(middle, normal)), 1);
    return scale3(middle, 1 / Math.max(LEAST_LEAN, lean));
}

export function rimDirectionsOf(positions: ArrayLike<number>, normals: ArrayLike<number>): Float32Array<ArrayBuffer> {
    const count = Math.floor(Math.min(positions.length, normals.length) / NUMBERS_PER_POINT);
    if (count > MOST_JOINED) {
        return Float32Array.from(normals);
    }
    const cellOf = cellsOf(positions, count);
    const cells = Array.from({ length: count }, (_, index) => cellOf(index));
    const around = new Map<number, Base.Vector3[]>();
    cells.forEach((cell, index) => {
        const normal = unitOf(vectorAt(normals, index));
        const known = around.get(cell) ?? [];
        if (normal && !known.some((each) => dot3(each, normal) > SAME_DIRECTION)) {
            known.push(normal);
        }
        around.set(cell, known);
    });
    const outward = new Map([...around].map(([cell, known]) => [cell, known.length > 0 ? outwardOf(known) : [0, 0, 0]]));
    const directions = new Float32Array(positions.length);
    cells.forEach((cell, index) => { directions.set(outward.get(cell)!, index * NUMBERS_PER_POINT); });
    return directions;
}

export function rimPositionsOf(positions: ArrayLike<number>, directions: ArrayLike<number>, width: number): Float32Array<ArrayBuffer> {
    return Float32Array.from(positions, (value, index) => value + (directions[index] ?? 0) * width);
}
