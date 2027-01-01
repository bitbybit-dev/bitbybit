import { add3, cross3, dot3, length3, scale3, subtract3 } from "../geometry/vectors";
import { angleOfCosine } from "../geometry/scalars";
import type * as Inputs from "../../../inputs";
import type { ClearanceAsked, TreeBox, TreePieces, TreePoint, TriangleTree } from "../helper-types";
import { movedPoint, rigidInverse } from "../geometry/matrices";
import { TRANSLATION_START } from "../geometry/matrices.constants";
import { treesGap, treesOverlap } from "./mesh-clearance";
import { CORNER_SHARE, FLAT_SHARE, LEAF_TRIANGLES, MOST_WELD_SHARE, TRIANGLE_SIDES, PARALLEL, RAY_DIRECTIONS, ROUNDING_SHARE, TIE_SHARE, WELD_SHARE } from "./mesh-proximity.constants";
import { closedComponents, flipsAgainstMost, singleSided, windingComponents } from "./mesh-orientation";
import { uniqueVectors } from "../geometry/vector-grid";

const CORNERS = 3;
const TRIANGLE = 9;
const BOX = 6;
const AXES = 3;

type Vec = Inputs.Base.Point3;
type RayDirection = (typeof RAY_DIRECTIONS)[number];

function boxOf(corners: Float64Array, order: Uint32Array, start: number, end: number, into: Float64Array, at: number): void {
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let index = start; index < end; index++) {
        const base = order[index]! * TRIANGLE;
        for (let corner = 0; corner < TRIANGLE; corner += CORNERS) {
            const x = corners[base + corner]!;
            const y = corners[base + corner + 1]!;
            const z = corners[base + corner + 2]!;
            minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
            maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
        }
    }
    into[at] = minX; into[at + 1] = minY; into[at + 2] = minZ;
    into[at + AXES] = maxX; into[at + AXES + 1] = maxY; into[at + AXES + 2] = maxZ;
}

export function triangleTree(positions: ArrayLike<number>, indices: ArrayLike<number>): TriangleTree {
    const count = Math.floor(indices.length / CORNERS);
    const source = new Float64Array(count * TRIANGLE);
    const centres = new Float64Array(count * CORNERS);
    for (let triangle = 0; triangle < count; triangle++) {
        for (let corner = 0; corner < CORNERS; corner++) {
            const vertex = indices[triangle * CORNERS + corner]! * CORNERS;
            for (let axis = 0; axis < AXES; axis++) {
                const value = positions[vertex + axis]!;
                source[triangle * TRIANGLE + corner * CORNERS + axis] = value;
                centres[triangle * CORNERS + axis] = centres[triangle * CORNERS + axis]! + value / CORNERS;
            }
        }
    }
    const order = new Uint32Array(count).map((_, index) => index);
    const boxes: number[] = [];
    const starts: number[] = [];
    const counts: number[] = [];
    const lefts: number[] = [];
    const rights: number[] = [];
    const box = new Float64Array(BOX);
    const build = (start: number, end: number): number => {
        const node = starts.length;
        boxOf(source, order, start, end, box, 0);
        boxes.push(...box);
        starts.push(start);
        counts.push(end - start);
        lefts.push(-1);
        rights.push(-1);
        if (end - start <= LEAF_TRIANGLES) {
            return node;
        }
        const extents = [box[AXES]! - box[0]!, box[AXES + 1]! - box[1]!, box[AXES + 2]! - box[2]!];
        const axis = extents.indexOf(Math.max(...extents));
        const slice = Array.from(order.subarray(start, end)).sort((a, b) => centres[a * CORNERS + axis]! - centres[b * CORNERS + axis]!);
        order.set(slice, start);
        const middle = (start + end) >> 1;
        lefts[node] = build(start, middle);
        rights[node] = build(middle, end);
        return node;
    };
    if (count > 0) {
        build(0, count);
    }
    const corners = new Float64Array(count * TRIANGLE);
    order.forEach((triangle, index) => corners.set(source.subarray(triangle * TRIANGLE, triangle * TRIANGLE + TRIANGLE), index * TRIANGLE));
    return { corners, boxes: Float64Array.from(boxes), starts: Uint32Array.from(starts), counts: Uint32Array.from(counts), lefts: Int32Array.from(lefts), rights: Int32Array.from(rights) };
}

function corner(source: Float64Array, triangle: number, index: number): Vec {
    const at = triangle * TRIANGLE + index * CORNERS;
    return [source[at]!, source[at + 1]!, source[at + 2]!];
}

function nearestOnEdges(p: Vec, corners: readonly [Vec, Vec, Vec]): Inputs.Base.TrianglePoint3 {
    let best: Inputs.Base.TrianglePoint3 | undefined;
    let bestGap = Infinity;
    for (let at = 0; at < TRIANGLE_SIDES; at++) {
        const next = (at + 1) % TRIANGLE_SIDES;
        const from = corners[at]!;
        const run = subtract3(corners[next]!, from);
        const length = dot3(run, run);
        const share = length > 0 ? Math.min(1, Math.max(0, dot3(subtract3(p, from), run) / length)) : 0;
        const point = add3(from, scale3(run, share));
        const away = subtract3(p, point);
        const gap = dot3(away, away);
        if (best === undefined || gap < bestGap) {
            const weights: Vec = [0, 0, 0];
            weights[at] = 1 - share;
            weights[next] = share;
            best = { point, weights };
            bestGap = gap;
        }
    }
    return best!;
}

export function closestOnTriangle(p: Vec, a: Vec, b: Vec, c: Vec): Inputs.Base.TrianglePoint3 {
    const ab = subtract3(b, a);
    const ac = subtract3(c, a);
    const facing = cross3(ab, ac);
    const area = dot3(facing, facing);
    if (area > FLAT_SHARE * dot3(ab, ab) * dot3(ac, ac)) {
        const foot = subtract3(p, scale3(facing, dot3(facing, subtract3(p, a)) / area));
        const u = dot3(cross3(subtract3(b, foot), subtract3(c, foot)), facing) / area;
        const v = dot3(cross3(subtract3(c, foot), subtract3(a, foot)), facing) / area;
        const w = 1 - u - v;
        if (u >= 0 && v >= 0 && w >= 0) {
            return { point: foot, weights: [u, v, w] };
        }
    }
    return nearestOnEdges(p, [a, b, c]);
}

export function pointBoxSquared(point: Vec, boxes: ArrayLike<number>, node: number): number {
    let total = 0;
    for (let axis = 0; axis < AXES; axis++) {
        const gap = Math.max(boxes[node * BOX + axis]! - point[axis]!, point[axis]! - boxes[node * BOX + AXES + axis]!, 0);
        total += gap * gap;
    }
    return total;
}

function facingNear(near: Inputs.Base.TrianglePoint3, corners: readonly [Vec, Vec, Vec]): Vec {
    const [a, b, c] = corners;
    const facing = cross3(subtract3(b, a), subtract3(c, a));
    const size = length3(facing);
    if (!(size > 0)) {
        return [0, 0, 0];
    }
    const at = near.weights.findIndex(weight => weight >= 1 - CORNER_SHARE);
    if (at < 0) {
        return scale3(facing, 1 / size);
    }
    const toNext = subtract3(corners[(at + 1) % CORNERS]!, corners[at]!);
    const toLast = subtract3(corners[(at + 2) % CORNERS]!, corners[at]!);
    return scale3(facing, angleOfCosine(dot3(toNext, toLast) / (length3(toNext) * length3(toLast))) / size);
}

export function closestOnTree(tree: TriangleTree, point: Vec): TreePoint | undefined {
    let nearest: Vec | undefined;
    let facing: Vec = [0, 0, 0];
    let bestSquared = Infinity;
    const stack = tree.starts.length === 0 ? [] : [0];
    while (stack.length > 0) {
        const node = stack.pop()!;
        if (pointBoxSquared(point, tree.boxes, node) > bestSquared * (1 + TIE_SHARE)) {
            continue;
        }
        const left = tree.lefts[node]!;
        if (left >= 0) {
            const right = tree.rights[node]!;
            const leftFirst = pointBoxSquared(point, tree.boxes, left) <= pointBoxSquared(point, tree.boxes, right);
            stack.push(leftFirst ? right : left, leftFirst ? left : right);
            continue;
        }
        for (let triangle = tree.starts[node]!; triangle < tree.starts[node]! + tree.counts[node]!; triangle++) {
            const corners: [Vec, Vec, Vec] = [corner(tree.corners, triangle, 0), corner(tree.corners, triangle, 1), corner(tree.corners, triangle, 2)];
            const near = closestOnTriangle(point, ...corners);
            const gap = subtract3(point, near.point);
            const squared = dot3(gap, gap);
            if (squared > bestSquared * (1 + TIE_SHARE)) {
                continue;
            }
            const turned = facingNear(near, corners);
            facing = squared < bestSquared * (1 - TIE_SHARE) ? turned : add3(facing, turned);
            if (squared < bestSquared) {
                bestSquared = squared;
                nearest = near.point;
            }
        }
    }
    return nearest === undefined ? undefined : { point: nearest, facing };
}

function rayTriangleHit(from: Vec, direction: Vec, a: Vec, b: Vec, c: Vec): Vec | undefined {
    const e1 = subtract3(b, a);
    const e2 = subtract3(c, a);
    const p = cross3(direction, e2);
    const determinant = dot3(e1, p);
    const facing = cross3(e1, e2);
    const facingSquared = dot3(facing, facing);
    if (facingSquared <= FLAT_SHARE * dot3(e1, e1) * dot3(e2, e2) || determinant * determinant <= PARALLEL * dot3(direction, direction) * facingSquared) {
        return undefined;
    }
    const inverse = 1 / determinant;
    const s = subtract3(from, a);
    const q = cross3(s, e1);
    return [dot3(s, p) * inverse, dot3(direction, q) * inverse, dot3(e2, q) * inverse];
}

export function treesWithin(first: TriangleTree, second: TriangleTree, limit: number): boolean {
    return treesGap(first, second, { within: limit, isAnyEnough: true }) !== undefined;
}

function rayHitsBox(origin: Vec, direction: Vec, boxes: Float64Array, node: number): boolean {
    let near = 0;
    let far = Infinity;
    for (let axis = 0; axis < AXES; axis++) {
        const low = boxes[node * BOX + axis]!;
        const high = boxes[node * BOX + AXES + axis]!;
        const from = origin[axis]!;
        const step = direction[axis]!;
        const t1 = (low - from) / step;
        const t2 = (high - from) / step;
        near = Math.max(near, Math.min(t1, t2));
        far = Math.min(far, Math.max(t1, t2));
        if (near > far) {
            return false;
        }
    }
    return true;
}

function trianglesCrossed(tree: TriangleTree, origin: Vec, [x, y, z]: RayDirection): number[] {
    const direction: Vec = [x, y, z];
    const crossed: number[] = [];
    const stack = [0];
    while (stack.length > 0) {
        const node = stack.pop()!;
        if (!rayHitsBox(origin, direction, tree.boxes, node)) {
            continue;
        }
        if (tree.lefts[node]! >= 0) {
            stack.push(tree.lefts[node]!, tree.rights[node]!);
            continue;
        }
        for (let triangle = tree.starts[node]!; triangle < tree.starts[node]! + tree.counts[node]!; triangle++) {
            const hit = rayTriangleHit(origin, direction, corner(tree.corners, triangle, 0), corner(tree.corners, triangle, 1), corner(tree.corners, triangle, 2));
            if (hit !== undefined && hit[0] >= 0 && hit[1] >= 0 && hit[0] + hit[1] <= 1 && hit[2] > 0) {
                crossed.push(triangle);
            }
        }
    }
    return crossed;
}

function sideCrossed(tree: TriangleTree, triangle: number, [x, y, z]: RayDirection): number {
    const from = corner(tree.corners, triangle, 0);
    return Math.sign(dot3([x, y, z], cross3(subtract3(corner(tree.corners, triangle, 1), from), subtract3(corner(tree.corners, triangle, 2), from))));
}

const isInsideByMost = (isInsideAlong: (direction: RayDirection) => boolean): boolean => RAY_DIRECTIONS.filter(isInsideAlong).length * 2 > RAY_DIRECTIONS.length;

export function pointInTree(tree: TriangleTree, point: Vec): boolean {
    return tree.starts.length > 0 && isInsideByMost(direction => trianglesCrossed(tree, point, direction).length % 2 === 1);
}

export function pointOnTree(tree: TriangleTree): Vec | undefined {
    return tree.corners.length === 0 ? undefined : corner(tree.corners, 0, 0);
}

function weldTolerance({ boxes }: TriangleTree): number {
    const reach = boxes.subarray(0, BOX).reduce((largest, value) => Math.max(largest, Math.abs(value)), 0);
    const size = Math.max(0, boxes[AXES]! - boxes[0]!, boxes[AXES + 1]! - boxes[1]!, boxes[AXES + 2]! - boxes[2]!);
    return Math.min(WELD_SHARE * Math.max(1, reach), Math.max(MOST_WELD_SHARE * size, ROUNDING_SHARE * reach));
}

const knownPieces = new WeakMap<TriangleTree, TreePieces>();

export function piecesOf(tree: TriangleTree): TreePieces {
    const known = knownPieces.get(tree);
    if (known !== undefined) {
        return known;
    }
    const corners = Array.from({ length: tree.corners.length / CORNERS }, (_, at) => [tree.corners[at * CORNERS]!, tree.corners[at * CORNERS + 1]!, tree.corners[at * CORNERS + 2]!]);
    const { indexes } = uniqueVectors(corners, weldTolerance(tree));
    const { triangles: counted, isPaired } = singleSided(indexes);
    const slots = counted.flatMap(triangle => [triangle * CORNERS, triangle * CORNERS + 1, triangle * CORNERS + 2]);
    const own = slots.map(slot => indexes[slot]!);
    const components = windingComponents(own);
    const isClosed = closedComponents(own, components);
    const flips = flipsAgainstMost(tree.corners, slots, 0, components);
    const triangles = corners.length / CORNERS;
    const firsts = new Int32Array(components.count).fill(-1);
    const [closed, turns, paired] = [new Uint8Array(triangles), new Int8Array(triangles), new Uint8Array(triangles)];
    components.component.forEach((piece, at) => {
        const triangle = counted[at]!;
        if (isClosed[piece]) {
            closed[triangle] = 1;
            turns[triangle] = flips[at] === 1 ? -1 : 1;
            paired[triangle] = Number(isPaired(triangle));
        }
        if (firsts[piece]! < 0) {
            firsts[piece] = triangle;
        }
    });
    const pieces = { points: Array.from(firsts, triangle => corner(tree.corners, triangle, 0)), closed, turns, paired };
    knownPieces.set(tree, pieces);
    return pieces;
}

function isHeldIn(tree: TriangleTree, point: Vec): boolean {
    if (pointBoxSquared(point, tree.boxes, 0) !== 0) {
        return false;
    }
    const { turns, paired } = piecesOf(tree);
    return isInsideByMost(direction => {
        let [layers, pairs] = [0, 0];
        for (const triangle of trianglesCrossed(tree, point, direction)) {
            if (paired[triangle] === 1) {
                pairs++;
            } else {
                layers += turns[triangle]! * sideCrossed(tree, triangle, direction);
            }
        }
        return layers !== 0 || pairs % 2 === 1;
    });
}

function pointWithinTree(tree: TriangleTree, point: Vec): boolean {
    return pointInTree(tree, point) || isHeldIn(tree, point);
}

export function treesNested(first: TriangleTree, second: TriangleTree): boolean {
    return piecesOf(second).points.some(point => pointWithinTree(first, point)) || piecesOf(first).points.some(point => pointWithinTree(second, point));
}

function heldPiece(first: TriangleTree, second: TriangleTree, matrix: Inputs.Base.TransformMatrix): Vec | undefined {
    const back = rigidInverse(matrix);
    return piecesOf(second).points.map(point => movedPoint(matrix, point)).find(point => isHeldIn(first, point)) ?? piecesOf(first).points.find(point => isHeldIn(second, movedPoint(back, point)));
}

export function clearanceOf({ first, second, place, matrix, within, before }: ClearanceAsked): Inputs.Base.MeshClearance3 | undefined {
    if (first.starts.length === 0 || second.starts.length === 0) {
        return undefined;
    }
    const placedAt = Math.max(...place.slice(TRANSLATION_START, TRANSLATION_START + AXES).map(Math.abs));
    const gap = treesGap(first, second, { matrix, within, before, placedAt });
    const held = gap?.distance === 0 || !treesOverlap(first, second, matrix) ? undefined : heldPiece(first, second, matrix);
    const found = held === undefined ? gap : { triangle1: 0, triangle2: 0, ...gap, distance: 0, point1: held, point2: held };
    return found === undefined ? undefined : { ...found, point1: movedPoint(place, found.point1), point2: movedPoint(place, found.point2) };
}

export function pointsOnTree(tree: TriangleTree, most: number): Vec[] {
    const triangles = tree.corners.length / TRIANGLE;
    const count = Math.min(Math.max(0, Math.floor(most)), triangles);
    return Array.from({ length: count }, (_, index) => corner(tree.corners, Math.floor(index * triangles / count), index % CORNERS));
}

export function sharedBoxVolume(a: TreeBox, b: TreeBox): number {
    return [0, 1, 2].reduce((volume, axis) => volume * Math.max(0, Math.min(a.max[axis]!, b.max[axis]!) - Math.max(a.min[axis]!, b.min[axis]!)), 1);
}

export function treeBox(tree: TriangleTree): TreeBox | undefined {
    return tree.starts.length === 0 ? undefined : { min: [tree.boxes[0]!, tree.boxes[1]!, tree.boxes[2]!], max: [tree.boxes[AXES]!, tree.boxes[AXES + 1]!, tree.boxes[AXES + 2]!] };
}
