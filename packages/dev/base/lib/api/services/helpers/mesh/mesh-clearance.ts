import type * as Inputs from "../../../inputs";
import type { FoundGap, TreeGapSettings, TriangleTree } from "../helper-types";
import { MATRIX_COLUMN, TRANSLATION_START } from "../geometry/matrices.constants";
import { FLAT_SHARE, LEAF_TRIANGLES, PARALLEL, POINT_SHARE, PRUNE_SLACK } from "./mesh-proximity.constants";

type Point = Inputs.Base.Point3;
type Matrix = Inputs.Base.TransformMatrix;

const AXES = 3;
const CORNERS = 3;
const TRIANGLE = 9;
const BOX = 6;
const PLANE = 5;
const DOUBT = 4;
const SECOND = AXES;
const THIRD = 2 * AXES;
const HIGHEST = AXES;
const UNMOVED: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const share = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

const between = (points: Float64Array, from: number, to: number, part: number): Point => [
    points[from]! + (points[to]! - points[from]!) * part,
    points[from + 1]! + (points[to + 1]! - points[from + 1]!) * part,
    points[from + 2]! + (points[to + 2]! - points[from + 2]!) * part,
];

const squaredApart = ([ax, ay, az]: Point, [bx, by, bz]: Point): number => (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;

const moved = new Float64Array(LEAF_TRIANGLES * TRIANGLE);
const movedBoxes = new Float64Array(LEAF_TRIANGLES * BOX);
const firstPlane = new Float64Array(PLANE);
const secondPlane = new Float64Array(PLANE);
const heights = new Float64Array(CORNERS);
const along = new Float64Array(2);

class TreePair {
    protected best = Infinity;
    protected readonly slack: number;

    constructor(protected readonly first: TriangleTree, protected readonly second: TriangleTree, private readonly matrix: Matrix, placedAt = 0) {
        let reach = placedAt;
        for (let at = 0; at < BOX; at++) {
            reach = Math.max(reach, Math.abs(first.boxes[at]!), at < AXES ? this.reachAlong(at) : 0);
        }
        this.slack = PRUNE_SLACK * reach;
    }

    isOverlapping(): boolean {
        return this.nodesApart(0, 0) === 0;
    }

    protected walk(measured: (triangle: number, other: number, slot: number) => void): void {
        const { first, second } = this;
        const waiting: number[] = [0, 0, this.nodesApart(0, 0)];
        while (waiting.length > 0) {
            const apart = waiting.pop()!;
            const j = waiting.pop()!;
            const i = waiting.pop()!;
            if (apart >= this.best) {
                continue;
            }
            const isLeaf = first.lefts[i]! < 0;
            const isOtherLeaf = second.lefts[j]! < 0;
            if (isLeaf && isOtherLeaf) {
                this.walkLeaves(i, j, measured);
                continue;
            }
            const isFirstSplit = !isLeaf && (isOtherLeaf || first.counts[i]! >= second.counts[j]!);
            const [leftI, rightI] = isFirstSplit ? [first.lefts[i]!, first.rights[i]!] : [i, i];
            const [leftJ, rightJ] = isFirstSplit ? [j, j] : [second.lefts[j]!, second.rights[j]!];
            const left = this.nodesApart(leftI, leftJ);
            const right = this.nodesApart(rightI, rightJ);
            if (left < right) {
                waiting.push(rightI, rightJ, right, leftI, leftJ, left);
            } else {
                waiting.push(leftI, leftJ, left, rightI, rightJ, right);
            }
        }
    }

    protected moveTo(slot: number, triangle: number): void {
        const { matrix: m, second: { corners } } = this;
        const from = triangle * TRIANGLE;
        const to = slot * TRIANGLE;
        for (let at = 0; at < TRIANGLE; at += AXES) {
            const x = corners[from + at]!;
            const y = corners[from + at + 1]!;
            const z = corners[from + at + 2]!;
            moved[to + at] = m[0] * x + m[4] * y + m[8] * z + m[12];
            moved[to + at + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            moved[to + at + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
        for (let axis = 0; axis < AXES; axis++) {
            const a = moved[to + axis]!;
            const b = moved[to + AXES + axis]!;
            const c = moved[to + 2 * AXES + axis]!;
            movedBoxes[slot * BOX + axis] = Math.min(a, b, c);
            movedBoxes[slot * BOX + AXES + axis] = Math.max(a, b, c);
        }
    }

    protected layPlane(points: Float64Array, at: number, plane: Float64Array): boolean {
        const ux = points[at + SECOND]! - points[at]!, uy = points[at + SECOND + 1]! - points[at + 1]!, uz = points[at + SECOND + 2]! - points[at + 2]!;
        const vx = points[at + THIRD]! - points[at]!, vy = points[at + THIRD + 1]! - points[at + 1]!, vz = points[at + THIRD + 2]! - points[at + 2]!;
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        const squared = x * x + y * y + z * z;
        const full = (ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz);
        if (!(squared > FLAT_SHARE * full)) {
            return false;
        }
        const size = Math.sqrt(squared);
        plane[0] = x / size;
        plane[1] = y / size;
        plane[2] = z / size;
        plane[3] = plane[0] * points[at]! + plane[1] * points[at + 1]! + plane[2] * points[at + 2]!;
        plane[DOUBT] = squared > PARALLEL * full ? this.slack * Math.sqrt(full) / size : Infinity;
        return true;
    }

    protected measureHeights(plane: Float64Array, points: Float64Array, at: number): number {
        for (let corner = 0; corner < CORNERS; corner++) {
            const on = at + corner * AXES;
            heights[corner] = plane[0]! * points[on]! + plane[1]! * points[on + 1]! + plane[2]! * points[on + 2]! - plane[3]!;
        }
        const low = Math.min(heights[0]!, heights[1]!, heights[2]!);
        const high = Math.max(heights[0]!, heights[1]!, heights[2]!);
        return low > 0 ? low : high < 0 ? -high : 0;
    }

    protected isOver(plane: Float64Array, face: Float64Array, at: number, [x, y, z]: Point): boolean {
        for (let side = 0; side < TRIANGLE; side += AXES) {
            const from = at + side;
            const to = at + (side + AXES) % TRIANGLE;
            const ex = face[to]! - face[from]!, ey = face[to + 1]! - face[from + 1]!, ez = face[to + 2]! - face[from + 2]!;
            const px = x - face[from]!, py = y - face[from + 1]!, pz = z - face[from + 2]!;
            if ((ey * pz - ez * py) * plane[0]! + (ez * px - ex * pz) * plane[1]! + (ex * py - ey * px) * plane[2]! < 0) {
                return false;
            }
        }
        return true;
    }

    protected sidePierces(plane: Float64Array, face: Float64Array, faceAt: number, points: Float64Array, at: number, corner: number): Point | undefined {
        const next = (corner + 1) % CORNERS;
        const here = heights[corner]!;
        const there = heights[next]!;
        if (here === there || (here < 0) === (there < 0)) {
            return undefined;
        }
        const point = between(points, at + corner * AXES, at + next * AXES, here / (here - there));
        return this.isOver(plane, face, faceAt, point) ? point : undefined;
    }

    private reachAlong(axis: number): number {
        const { matrix: m, second: { boxes } } = this;
        const farthest = (on: number): number => Math.max(Math.abs(boxes[on]!), Math.abs(boxes[AXES + on]!));
        return Math.abs(m[axis]!) * farthest(0) + Math.abs(m[MATRIX_COLUMN + axis]!) * farthest(1) + Math.abs(m[2 * MATRIX_COLUMN + axis]!) * farthest(2) + Math.abs(m[TRANSLATION_START + axis]!);
    }

    private nodesApart(i: number, j: number): number {
        const { matrix: m, slack, first: { boxes: a }, second: { boxes: b } } = this;
        const n0 = Math.abs(m[0]), n1 = Math.abs(m[1]), n2 = Math.abs(m[2]);
        const n4 = Math.abs(m[4]), n5 = Math.abs(m[5]), n6 = Math.abs(m[6]);
        const n8 = Math.abs(m[8]), n9 = Math.abs(m[9]), n10 = Math.abs(m[10]);
        const on = i * BOX;
        const at = j * BOX;
        const cx = (b[at]! + b[at + HIGHEST]!) / 2, cy = (b[at + 1]! + b[at + HIGHEST + 1]!) / 2, cz = (b[at + 2]! + b[at + HIGHEST + 2]!) / 2;
        const hx = (b[at + HIGHEST]! - b[at]!) / 2, hy = (b[at + HIGHEST + 1]! - b[at + 1]!) / 2, hz = (b[at + HIGHEST + 2]! - b[at + 2]!) / 2;
        const gx = (a[on + HIGHEST]! - a[on]!) / 2, gy = (a[on + HIGHEST + 1]! - a[on + 1]!) / 2, gz = (a[on + HIGHEST + 2]! - a[on + 2]!) / 2;
        const dx = m[0] * cx + m[4] * cy + m[8] * cz + m[12] - (a[on]! + a[on + HIGHEST]!) / 2;
        const dy = m[1] * cx + m[5] * cy + m[9] * cz + m[13] - (a[on + 1]! + a[on + HIGHEST + 1]!) / 2;
        const dz = m[2] * cx + m[6] * cy + m[10] * cz + m[14] - (a[on + 2]! + a[on + HIGHEST + 2]!) / 2;
        const x = Math.max(0, Math.abs(dx) - gx - n0 * hx - n4 * hy - n8 * hz - slack);
        const y = Math.max(0, Math.abs(dy) - gy - n1 * hx - n5 * hy - n9 * hz - slack);
        const z = Math.max(0, Math.abs(dz) - gz - n2 * hx - n6 * hy - n10 * hz - slack);
        const alongFirst = x * x + y * y + z * z;
        if (alongFirst >= this.best) {
            return alongFirst;
        }
        const u = Math.max(0, Math.abs(m[0] * dx + m[1] * dy + m[2] * dz) - hx - n0 * gx - n1 * gy - n2 * gz - slack);
        const v = Math.max(0, Math.abs(m[4] * dx + m[5] * dy + m[6] * dz) - hy - n4 * gx - n5 * gy - n6 * gz - slack);
        const w = Math.max(0, Math.abs(m[8] * dx + m[9] * dy + m[10] * dz) - hz - n8 * gx - n9 * gy - n10 * gz - slack);
        return Math.max(alongFirst, u * u + v * v + w * w);
    }

    private walkLeaves(i: number, j: number, measured: (triangle: number, other: number, slot: number) => void): void {
        const { first: { corners, starts, counts }, second, slack } = this;
        const others = second.starts[j]!;
        const count = second.counts[j]!;
        for (let slot = 0; slot < count; slot++) {
            this.moveTo(slot, others + slot);
        }
        for (let triangle = starts[i]!; triangle < starts[i]! + counts[i]!; triangle++) {
            const at = triangle * TRIANGLE;
            for (let slot = 0; slot < count; slot++) {
                let squared = 0;
                for (let axis = 0; axis < AXES; axis++) {
                    const a = corners[at + axis]!, b = corners[at + AXES + axis]!, c = corners[at + 2 * AXES + axis]!;
                    const gap = Math.max(0, movedBoxes[slot * BOX + axis]! - Math.max(a, b, c) - slack, Math.min(a, b, c) - movedBoxes[slot * BOX + AXES + axis]! - slack);
                    squared += gap * gap;
                }
                if (squared < this.best) {
                    measured(triangle, others + slot, slot);
                }
            }
        }
    }
}

class GapSearch extends TreePair {
    private found: FoundGap | undefined;

    nearest({ within = Infinity, before, isAnyEnough = false }: TreeGapSettings): Inputs.Base.MeshClearance3 | undefined {
        const { first, second } = this;
        this.best = Math.max((within + this.slack) ** 2, Number.MIN_VALUE);
        if (before !== undefined && before.triangle1 * TRIANGLE < first.corners.length && before.triangle2 * TRIANGLE < second.corners.length) {
            this.moveTo(0, before.triangle2);
            this.measure(before.triangle1, before.triangle2, 0);
        }
        this.walk((triangle, other, slot) => {
            this.measure(triangle, other, slot);
            if (isAnyEnough && this.found !== undefined) {
                this.best = 0;
            }
        });
        return this.found === undefined ? undefined : { ...this.found, distance: Math.min(Math.sqrt(this.best), within) };
    }

    private measure(triangle: number, other: number, slot: number): void {
        const { first: { corners } } = this;
        const at = triangle * TRIANGLE;
        const on = slot * TRIANGLE;
        const found = { triangle1: triangle, triangle2: other };
        const goesOn = this.measureCorners(this.layPlane(corners, at, firstPlane) ? firstPlane : undefined, corners, at, moved, on, (point2, point1) => ({ ...found, point1, point2 }))
            && this.measureCorners(this.layPlane(moved, on, secondPlane) ? secondPlane : undefined, moved, on, corners, at, (point1, point2) => ({ ...found, point1, point2 }));
        if (goesOn) {
            this.measureSides(corners, at, moved, on, found);
        }
    }

    private measureCorners(plane: Float64Array | undefined, face: Float64Array, faceAt: number, points: Float64Array, at: number, foundAt: (corner: Point, foot: Point) => FoundGap): boolean {
        if (plane === undefined) {
            return true;
        }
        const doubt = plane[DOUBT]!;
        const least = Math.max(0, this.measureHeights(plane, points, at) - doubt);
        if (least * least >= this.best) {
            return false;
        }
        for (let corner = 0; corner < CORNERS; corner++) {
            const height = heights[corner]!;
            const on = at + corner * AXES;
            if (height * height < this.best && doubt < Infinity) {
                const point: Point = [points[on]!, points[on + 1]!, points[on + 2]!];
                if (this.isOver(plane, face, faceAt, point)) {
                    this.keep(height * height, foundAt(point, [point[0] - height * plane[0]!, point[1] - height * plane[1]!, point[2] - height * plane[2]!]));
                }
            }
            const pierced = least === 0 ? this.sidePierces(plane, face, faceAt, points, at, corner) : undefined;
            if (pierced !== undefined) {
                this.keep(0, foundAt(pierced, pierced));
                return false;
            }
        }
        return true;
    }

    private measureSides(first: Float64Array, at: number, second: Float64Array, on: number, found: Pick<FoundGap, "triangle1" | "triangle2">): void {
        for (let side = 0; side < TRIANGLE; side += AXES) {
            const from = at + side;
            const to = at + (side + AXES) % TRIANGLE;
            for (let other = 0; other < TRIANGLE; other += AXES) {
                const start = on + other;
                const end = on + (other + AXES) % TRIANGLE;
                const squared = this.sidesApart(first, from, to, second, start, end);
                if (squared < this.best) {
                    this.keep(squared, { ...found, point1: between(first, from, to, along[0]!), point2: between(second, start, end, along[1]!) });
                }
            }
        }
    }

    private sidesApart(p: Float64Array, from: number, to: number, q: Float64Array, start: number, end: number): number {
        const ax = p[to]! - p[from]!, ay = p[to + 1]! - p[from + 1]!, az = p[to + 2]! - p[from + 2]!;
        const bx = q[end]! - q[start]!, by = q[end + 1]! - q[start + 1]!, bz = q[end + 2]! - q[start + 2]!;
        const rx = p[from]! - q[start]!, ry = p[from + 1]! - q[start + 1]!, rz = p[from + 2]! - q[start + 2]!;
        const a = ax * ax + ay * ay + az * az;
        const e = bx * bx + by * by + bz * bz;
        const f = bx * rx + by * ry + bz * rz;
        const point = POINT_SHARE * Math.max(a, e);
        let s = 0;
        let t: number;
        if (a <= point) {
            t = e <= point ? 0 : share(f / e);
        } else {
            const c = ax * rx + ay * ry + az * rz;
            const b = ax * bx + ay * by + az * bz;
            const denominator = a * e - b * b;
            s = e > point && denominator > PARALLEL * a * e ? share((b * f - c * e) / denominator) : e > point ? 0 : share(-c / a);
            t = e > point ? (b * s + f) / e : 0;
            if (t < 0 || t > 1) {
                t = share(t);
                s = share((b * t - c) / a);
            }
        }
        along[0] = s;
        along[1] = t;
        return (rx + ax * s - bx * t) ** 2 + (ry + ay * s - by * t) ** 2 + (rz + az * s - bz * t) ** 2;
    }

    private keep(squared: number, found: FoundGap): void {
        this.best = squared <= this.slack ** 2 ? 0 : squared;
        this.found = found;
    }
}

class CrossingSearch extends TreePair {
    lines(): Inputs.Base.Segment3[] {
        const lines: Inputs.Base.Segment3[] = [];
        this.best = Number.MIN_VALUE;
        this.walk((triangle, _other, slot) => {
            const line = this.crossing(triangle * TRIANGLE, slot * TRIANGLE);
            if (line !== undefined) {
                lines.push(line);
            }
        });
        return lines;
    }

    private crossing(at: number, on: number): Inputs.Base.Segment3 | undefined {
        const { first: { corners } } = this;
        if (!this.layPlane(corners, at, firstPlane) || !this.layPlane(moved, on, secondPlane)) {
            return undefined;
        }
        const points = [...this.pierced(firstPlane, corners, at, moved, on), ...this.pierced(secondPlane, moved, on, corners, at)];
        let line: Inputs.Base.Segment3 | undefined;
        let longest = 0;
        points.forEach((start, index) => {
            points.slice(index + 1).forEach(end => {
                const squared = squaredApart(start, end);
                if (squared > longest) {
                    longest = squared;
                    line = [start, end];
                }
            });
        });
        return line;
    }

    private pierced(plane: Float64Array, face: Float64Array, faceAt: number, points: Float64Array, at: number): Point[] {
        return this.measureHeights(plane, points, at) > 0 ? [] : Array.from({ length: CORNERS }, (_, corner) => this.sidePierces(plane, face, faceAt, points, at, corner)).filter(point => point !== undefined);
    }
}

const isEmpty = ({ starts }: TriangleTree): boolean => starts.length === 0;

export const treesOverlap = (first: TriangleTree, second: TriangleTree, matrix: Matrix): boolean => new TreePair(first, second, matrix).isOverlapping();

export const treesGap = (first: TriangleTree, second: TriangleTree, settings: TreeGapSettings = {}): Inputs.Base.MeshClearance3 | undefined =>
    (isEmpty(first) || isEmpty(second) ? undefined : new GapSearch(first, second, settings.matrix ?? UNMOVED, settings.placedAt).nearest(settings));

export const treesCrossing = (first: TriangleTree, second: TriangleTree, matrix: Matrix = UNMOVED): Inputs.Base.Segment3[] =>
    (isEmpty(first) || isEmpty(second) ? [] : new CrossingSearch(first, second, matrix).lines());
