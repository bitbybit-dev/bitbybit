import type { Base } from "../../../inputs/base-inputs";
import { sideOfPlane } from "../geometry/plane-side";
import { average3, cross3, distance3, dot3, length3, scale3, subtract3 } from "../geometry/vectors";
import type { HullEdge, HullFace, WaitingFace } from "./convex-hull-types";

type Points = readonly Base.Point3[];
type Corners = readonly [number, number, number];

const AXES = [0, 1, 2] as const;
const SAME_PLANE = 1e-9;
const FEWEST_CORNERS = 4;
const FACETS_AT_A_CORNER = 3;

const highestOf = (among: readonly number[], heightOf: (at: number) => number): number => {
    let [best, most] = [among[0]!, -Infinity];
    among.forEach(at => {
        const height = heightOf(at);
        if (height > most) {
            [best, most] = [at, height];
        }
    });
    return best;
};

const normalOf = (a: Base.Point3, b: Base.Point3, c: Base.Point3): Base.Vector3 => {
    const normal = cross3(subtract3(b, a), subtract3(c, a));
    return scale3(normal, 1 / (length3(normal) || 1));
};

const besideLine = (point: Base.Point3, start: Base.Point3, end: Base.Point3): number =>
    length3(cross3(subtract3(point, start), subtract3(end, start))) / (distance3(start, end) || 1);

const aroundOnce = (side: ReadonlyMap<number, number>): number[] => {
    const first = side.keys().next().value!;
    const outline = [first];
    for (let at = side.get(first); at !== undefined && outline.length < side.size; at = side.get(at)) {
        outline.push(at);
    }
    return outline;
};

const fannedOut = ([first, ...others]: readonly number[]): Corners[] => others.slice(1).map((at, before) => [first!, others[before]!, at]);

class HighestFirst {
    private readonly waiting: WaitingFace[] = [];

    get first(): WaitingFace | undefined {
        return this.waiting[0];
    }

    add(entry: WaitingFace): void {
        let at = this.waiting.push(entry) - 1;
        while (at > 0) {
            const above = (at - 1) >> 1;
            if (!this.isBefore(at, above)) {
                return;
            }
            this.swap(at, above);
            at = above;
        }
    }

    dropFirst(): void {
        this.swap(0, this.waiting.length - 1);
        this.waiting.pop();
        let at = 0;
        for (;;) {
            const [left, right] = [2 * at + 1, 2 * at + 2];
            const higher = this.isBefore(right, left) ? right : left;
            if (!this.isBefore(higher, at)) {
                return;
            }
            this.swap(at, higher);
            at = higher;
        }
    }

    private isBefore(one: number, other: number): boolean {
        const [a, b] = [this.waiting[one], this.waiting[other]!];
        return a !== undefined && (a.height > b.height || (a.height === b.height && a.face.order < b.face.order));
    }

    private swap(one: number, other: number): void {
        [this.waiting[one], this.waiting[other]] = [this.waiting[other]!, this.waiting[one]!];
    }
}

class Hull {
    readonly faces = new Set<HullFace>();
    private readonly faceAt = new Map<number, HullFace>();
    private readonly waiting = new HighestFirst();
    private made = 0;
    private close: number[] = [];

    constructor(private readonly points: Points, private readonly slack: number) { }

    get cornerCount(): number {
        return this.faces.size / 2 + 2;
    }

    start(all: readonly number[]): boolean {
        const a = highestOf(all, this.awayFrom(average3([...this.points])));
        const b = highestOf(all, this.awayFrom(this.points[a]!));
        const beside = (at: number): number => besideLine(this.points[at]!, this.points[a]!, this.points[b]!);
        const c = this.cornerOf(all, beside, this.points[a]!);
        const [normal, offset] = this.planeOf([a, b, c]);
        const apart = (at: number): number => Math.abs(dot3(normal, this.points[at]!) - offset);
        const d = this.cornerOf(all, apart, this.middleOf([a, b, c]));
        const side = this.sideOf([a, b, c], d);
        if (beside(c) <= this.slack || apart(d) <= this.slack || side === 0) {
            return false;
        }
        const [second, third] = side > 0 ? [c, b] : [b, c];
        this.share(all, ([[a, second, third], [a, d, second], [second, d, third], [third, d, a]] as const).map(corners => this.add(corners)));
        return true;
    }

    next(): HullFace | undefined {
        const highest = this.highestFace();
        if (highest !== undefined || this.close.length === 0) {
            return highest;
        }
        const close = this.close;
        this.close = [];
        this.share(close, [...this.faces]);
        return this.highestFace();
    }

    take(face: HullFace): void {
        const eye = face.farthest;
        const seen = this.seenFrom(eye, face);
        const rim = [...seen].flatMap(own => this.edgesOf(own).filter(edge => !seen.has(this.across(edge))));
        seen.forEach(own => { this.drop(own); });
        this.share([...seen].flatMap(({ outside }) => outside).filter(at => at !== eye), rim.map(({ from, to }) => this.add([from, to, eye])));
    }

    triangles(): Corners[] {
        const facetOf = this.facets();
        const facetsAt = new Map<number, Set<number>>();
        facetOf.forEach((facet, { corners }) => { corners.forEach(at => { facetsAt.set(at, (facetsAt.get(at) ?? new Set<number>()).add(facet)); }); });
        const isSpare = (at: number): boolean => facetsAt.get(at)!.size < FACETS_AT_A_CORNER;
        const sides = new Map<number, Map<number, number>>();
        facetOf.forEach((facet, { corners }) => { if (corners.some(isSpare)) { sides.set(facet, new Map()); } });
        facetOf.forEach((facet, face) => {
            const side = sides.get(facet);
            if (side !== undefined) {
                this.edgesOf(face).filter(edge => facetOf.get(this.across(edge)) !== facet).forEach(({ from, to }) => { side.set(from, to); });
            }
        });
        const whole = [...this.faces].filter(face => !sides.has(facetOf.get(face)!)).map(({ corners }) => corners);
        return [...whole, ...[...sides.values()].flatMap(side => fannedOut(aroundOnce(side).filter(at => !isSpare(at))))];
    }

    private facets(): Map<HullFace, number> {
        const facetOf = new Map<HullFace, number>();
        let count = 0;
        this.faces.forEach(first => {
            const facet = facetOf.has(first) ? [] : [first];
            for (const face of facet) {
                facetOf.set(face, count);
                this.edgesOf(face).forEach(edge => {
                    const other = this.across(edge);
                    if (!facetOf.has(other) && other.corners.every(at => this.sideOf(face.corners, at) === 0)) {
                        facetOf.set(other, count);
                        facet.push(other);
                    }
                });
            }
            count++;
        });
        return facetOf;
    }

    private highestFace(): HullFace | undefined {
        for (let next = this.waiting.first; next !== undefined; next = this.waiting.first) {
            if (this.faces.has(next.face) && next.face.height === next.height) {
                return next.face;
            }
            this.waiting.dropFirst();
        }
        return undefined;
    }

    private add(corners: Corners): HullFace {
        const [normal, offset] = this.planeOf(corners);
        const face: HullFace = { order: this.made++, corners, normal, offset, outside: [], farthest: -1, height: 0 };
        this.faces.add(face);
        this.edgesOf(face).forEach(({ from, to }) => { this.faceAt.set(this.keyOf(from, to), face); });
        return face;
    }

    private drop(face: HullFace): void {
        this.faces.delete(face);
        this.edgesOf(face).forEach(({ from, to }) => { this.faceAt.delete(this.keyOf(from, to)); });
    }

    private share(points: readonly number[], faces: readonly HullFace[]): void {
        points.forEach(at => {
            const face = faces.find(own => this.heightOver(own, at) > this.slack && this.sideOf(own.corners, at) > 0);
            if (face !== undefined) {
                face.outside.push(at);
            } else if (faces.some(own => this.heightOver(own, at) > -this.slack)) {
                this.close.push(at);
            }
        });
        faces.filter(({ outside }) => outside.length > 0).forEach(face => {
            face.farthest = this.cornerOf(face.outside, at => this.heightOver(face, at), this.middleOf(face.corners));
            face.height = this.heightOver(face, face.farthest);
            this.waiting.add({ face, height: face.height });
        });
    }

    private seenFrom(eye: number, face: HullFace): ReadonlySet<HullFace> {
        const seen = new Set([face]);
        for (const own of seen) {
            this.edgesOf(own).map(edge => this.across(edge)).filter(other => !seen.has(other) && this.sideOf(other.corners, eye) > 0).forEach(other => { seen.add(other); });
        }
        return seen;
    }

    private cornerOf(among: readonly number[], heightOf: (at: number) => number, from: Base.Point3): number {
        const most = heightOf(highestOf(among, heightOf));
        return highestOf(among.filter(at => heightOf(at) >= most - this.slack), this.awayFrom(from));
    }

    private awayFrom(from: Base.Point3): (at: number) => number {
        return at => distance3(this.points[at]!, from);
    }

    private middleOf(corners: Corners): Base.Point3 {
        return average3(corners.map(at => this.points[at]!));
    }

    private planeOf([a, b, c]: Corners): readonly [Base.Vector3, number] {
        const normal = normalOf(this.points[a]!, this.points[b]!, this.points[c]!);
        return [normal, dot3(normal, this.points[a]!)];
    }

    private sideOf([a, b, c]: Corners, at: number): number {
        return sideOfPlane([this.points[a]!, this.points[b]!, this.points[c]!], this.points[at]!);
    }

    private across({ from, to }: HullEdge): HullFace {
        return this.faceAt.get(this.keyOf(to, from))!;
    }

    private edgesOf({ corners: [a, b, c] }: HullFace): HullEdge[] {
        return [{ from: a, to: b }, { from: b, to: c }, { from: c, to: a }];
    }

    private keyOf(from: number, to: number): number {
        return from * this.points.length + to;
    }

    private heightOver({ normal, offset }: HullFace, at: number): number {
        return dot3(normal, this.points[at]!) - offset;
    }
}

const sizeOf = (points: Points): number => Math.max(...AXES.map(axis => {
    let [least, most] = [Infinity, -Infinity];
    points.forEach(point => { [least, most] = [Math.min(least, point[axis]), Math.max(most, point[axis])]; });
    return most - least;
}));

export const convexHullOf = (points: Points, mostCorners = Infinity): Base.IndexedMesh => {
    if (points.length < FEWEST_CORNERS) {
        return { positions: [], indices: [] };
    }
    const hull = new Hull(points, SAME_PLANE * sizeOf(points));
    if (!hull.start(Array.from(points.keys()))) {
        return { positions: [], indices: [] };
    }
    for (let next = hull.next(); next !== undefined && hull.cornerCount < mostCorners; next = hull.next()) {
        hull.take(next);
    }
    const corners = hull.triangles().flat();
    const kept = [...new Set(corners)];
    const numberOf = new Map(kept.map((at, own) => [at, own]));
    return { positions: kept.flatMap(at => points[at]!), indices: corners.map(at => numberOf.get(at)!) };
};
