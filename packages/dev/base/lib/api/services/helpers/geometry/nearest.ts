import type * as Inputs from "../../../inputs";
import type { NearestMembers, PointTree } from "../helper-types";
import { distance3 } from "./vectors";

type Point3 = Inputs.Base.Point3;

const LEAF_POINTS = 8;

const AXES = 3;

const isFinitePoint = (point: Point3): boolean => Number.isFinite(point[0]) && Number.isFinite(point[1]) && Number.isFinite(point[2]);

const widestAxis = (points: readonly Point3[], order: Uint32Array, start: number, end: number): number => {
    let widest = 0;
    let span = -1;
    for (let axis = 0; axis < AXES; axis++) {
        let least = Infinity;
        let most = -Infinity;
        for (let at = start; at < end; at++) {
            const value = points[order[at]!]![axis]!;
            least = Math.min(least, value);
            most = Math.max(most, value);
        }
        if (most - least > span) {
            span = most - least;
            widest = axis;
        }
    }
    return widest;
};

const swap = (order: Uint32Array, first: number, second: number): void => {
    const kept = order[first]!;
    order[first] = order[second]!;
    order[second] = kept;
};

const selectNth = (points: readonly Point3[], order: Uint32Array, start: number, end: number, nth: number, axis: number): void => {
    let low = start;
    let high = end - 1;
    while (high > low) {
        const pivot = points[order[(low + high) >> 1]!]![axis]!;
        let up = low;
        let down = high;
        while (up <= down) {
            while (points[order[up]!]![axis]! < pivot) {
                up++;
            }
            while (points[order[down]!]![axis]! > pivot) {
                down--;
            }
            if (up <= down) {
                swap(order, up, down);
                up++;
                down--;
            }
        }
        if (nth <= down) {
            high = down;
        } else if (nth >= up) {
            low = up;
        } else {
            return;
        }
    }
};

const pointTree = (points: readonly Point3[]): PointTree => {
    const order = Uint32Array.from(points.flatMap((point, index) => (isFinitePoint(point) ? [index] : [])));
    const axes: number[] = [];
    const splits: number[] = [];
    const split = (node: number, start: number, end: number): void => {
        if (end - start <= LEAF_POINTS) {
            return;
        }
        const axis = widestAxis(points, order, start, end);
        const middle = (start + end) >> 1;
        selectNth(points, order, start, end, middle, axis);
        axes[node] = axis;
        splits[node] = points[order[middle]!]![axis]!;
        split(2 * node + 1, start, middle);
        split(2 * node + 2, middle, end);
    };
    split(0, 0, order.length);
    return { points, order, axes, splits };
};

const visitWithin = (tree: PointTree, query: Point3, limit: () => number, visit: (index: number, distance: number) => void): void => {
    const { points, order, axes, splits } = tree;
    const walk = (node: number, start: number, end: number): void => {
        if (end - start <= LEAF_POINTS) {
            for (let at = start; at < end; at++) {
                const index = order[at]!;
                visit(index, distance3(query, points[index]!));
            }
            return;
        }
        const axis = axes[node]!;
        const middle = (start + end) >> 1;
        const gap = query[axis]! - splits[node]!;
        const left = (): void => walk(2 * node + 1, start, middle);
        const right = (): void => walk(2 * node + 2, middle, end);
        const [near, far] = gap < 0 ? [left, right] : [right, left];
        near();
        if (Math.abs(gap) <= limit()) {
            far();
        }
    };
    walk(0, 0, order.length);
};

const nearestIn = (tree: PointTree, point: Point3, radius: number, tolerance: number): NearestMembers | undefined => {
    if (!isFinitePoint(point) || !(radius > 0)) {
        return undefined;
    }
    let best = radius;
    let found = false;
    visitWithin(tree, point, () => best, (_index, distance) => {
        if (distance < best) {
            best = distance;
            found = true;
        }
    });
    if (!found) {
        return undefined;
    }
    const reach = best + tolerance;
    const members: number[] = [];
    visitWithin(tree, point, () => reach, (index, distance) => {
        if (distance <= reach) {
            members.push(index);
        }
    });
    return { distance: best, members: members.sort((first, second) => first - second) };
};

export const nearestWithin = (points: readonly Point3[], members: readonly Point3[], radius: number, tolerance: number): (NearestMembers | undefined)[] => {
    const tree = pointTree(members);
    return points.map((point) => nearestIn(tree, point, radius, tolerance));
};
