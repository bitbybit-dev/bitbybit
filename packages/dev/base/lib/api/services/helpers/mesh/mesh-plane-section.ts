import type * as Inputs from "../../../inputs";
import { between3, distance3, vectorAt } from "../geometry/vectors";
import type { PlaneChain, PlaneCrossed } from "../helper-types";

type Vec3 = Inputs.Base.Vector3;

const CORNERS = 3;
const ENDS = 2;
const NONE = -1;
const LEAST_CHAIN = 2;
const LEAST_LOOP = 3;
const SNAP_SHARE = 1e-7;
const MOST_LOOSE_ENDS = 4096;
const LEAST_TABLE_SIZE = 64;
const TABLE_ROOM = 2;
const HASH_LOW = 0x9e3779b1;
const HASH_HIGH = 0x85ebca77;
const HASH_MIX = 0xc2b2ae3d;

const bits = new Float64Array(1);
const words = new Uint32Array(bits.buffer);

const wordHashOf = (value: number): number => {
    bits[0] = value;
    return (words[0]! ^ Math.imul(words[1]!, HASH_LOW)) >>> 0;
};

const pointHashOf = ([x, y, z]: Vec3): number => Math.imul(wordHashOf(x), HASH_LOW) ^ Math.imul(wordHashOf(y), HASH_HIGH) ^ Math.imul(wordHashOf(z), HASH_MIX);

const diagonalOf = (points: readonly Vec3[]): number => {
    const least: Vec3 = [Infinity, Infinity, Infinity];
    const most: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const point of points) {
        point.forEach((value, axis) => {
            least[axis] = Math.min(least[axis]!, value);
            most[axis] = Math.max(most[axis]!, value);
        });
    }
    return points.length === 0 ? 0 : distance3(least, most);
};

class PointTable {
    readonly points: Vec3[] = [];
    private slots = new Int32Array(LEAST_TABLE_SIZE).fill(NONE);

    idOf([x, y, z]: Vec3): number {
        const point: Vec3 = [x + 0, y + 0, z + 0];
        const slot = this.slotOf(point);
        const known = this.slots[slot]!;
        if (known !== NONE) {
            return known;
        }
        this.slots[slot] = this.points.push(point) - 1;
        if (this.points.length * TABLE_ROOM > this.slots.length) {
            this.slots = new Int32Array(this.slots.length * TABLE_ROOM).fill(NONE);
            this.points.forEach((each, id) => { this.slots[this.slotOf(each)] = id; });
        }
        return this.points.length - 1;
    }

    private slotOf(point: Vec3): number {
        const mask = this.slots.length - 1;
        let slot = pointHashOf(point) & mask;
        while (this.slots[slot] !== NONE && !this.points[this.slots[slot]!]!.every((value, axis) => value === point[axis])) {
            slot = (slot + 1) & mask;
        }
        return slot;
    }
}

class ChainWalk {
    private readonly around: number[][];
    private readonly used: Uint8Array;

    constructor(private readonly ends: readonly number[], points: number) {
        this.around = Array.from({ length: points }, () => []);
        ends.forEach((point, end) => { this.around[point]!.push(Math.floor(end / ENDS)); });
        this.used = new Uint8Array(ends.length / ENDS);
    }

    chains(): PlaneChain[] {
        const chains: PlaneChain[] = [];
        this.around.forEach((segments, point) => {
            if (segments.length % ENDS === 1) {
                this.addFrom(point, chains);
            }
        });
        for (let segment = 0; segment < this.used.length; segment++) {
            while (this.used[segment] === 0) {
                this.addFrom(this.ends[segment * ENDS]!, chains);
            }
        }
        return chains;
    }

    private addFrom(start: number, chains: PlaneChain[]): void {
        const points = [start];
        let current = this.onwards(start);
        while (current !== undefined && current !== start) {
            points.push(current);
            current = this.onwards(current);
        }
        const isClosed = current === start;
        if (points.length >= (isClosed ? LEAST_LOOP : LEAST_CHAIN)) {
            chains.push({ points, isClosed });
        }
    }

    private onwards(point: number): number | undefined {
        const segment = this.around[point]!.find((each) => this.used[each] === 0);
        if (segment === undefined) {
            return undefined;
        }
        this.used[segment] = 1;
        const first = this.ends[segment * ENDS]!;
        return first === point ? this.ends[segment * ENDS + 1]! : first;
    }
}

export class PlaneCrossings {
    private readonly table = new PointTable();
    private readonly ends: number[] = [];

    get points(): readonly Vec3[] {
        return this.table.points;
    }

    join(from: Vec3, to: Vec3): void {
        const first = this.table.idOf(from);
        const second = this.table.idOf(to);
        if (first !== second) {
            this.ends.push(first, second);
        }
    }

    chains(): PlaneChain[] {
        return new ChainWalk(this.snapped(), this.points.length).chains();
    }

    private snapped(): readonly number[] {
        const loose = this.looseEnds();
        if (loose.length === 0 || loose.length > MOST_LOOSE_ENDS) {
            return this.ends;
        }
        const movedTo = this.movedLooseEnds(loose);
        const ends: number[] = [];
        for (let at = 0; at < this.ends.length; at += ENDS) {
            const first = movedTo.get(this.ends[at]!) ?? this.ends[at]!;
            const second = movedTo.get(this.ends[at + 1]!) ?? this.ends[at + 1]!;
            if (first !== second) {
                ends.push(first, second);
            }
        }
        return ends;
    }

    private looseEnds(): number[] {
        const uses = new Int32Array(this.points.length);
        for (const point of this.ends) {
            uses[point]! += 1;
        }
        return this.points.flatMap((_, point) => (uses[point]! % ENDS === 1 ? [point] : []));
    }

    private movedLooseEnds(loose: readonly number[]): Map<number, number> {
        const reach = SNAP_SHARE * diagonalOf(this.points);
        const movedTo = new Map<number, number>();
        loose.forEach((point, at) => {
            if (movedTo.has(point)) {
                return;
            }
            let nearest = NONE;
            let away = reach;
            for (const other of loose.slice(at + 1)) {
                const distance = distance3(this.points[point]!, this.points[other]!);
                if (!movedTo.has(other) && distance <= away) {
                    nearest = other;
                    away = distance;
                }
            }
            if (nearest !== NONE) {
                movedTo.set(nearest, point);
            }
        });
        return movedTo;
    }
}

const depthsOf = (positions: ArrayLike<number>, [x, y, z]: Vec3, distance: number): Float64Array => {
    const depths = new Float64Array(Math.floor(positions.length / CORNERS));
    for (let vertex = 0; vertex < depths.length; vertex++) {
        const at = vertex * CORNERS;
        depths[vertex] = x * positions[at]! + y * positions[at + 1]! + z * positions[at + 2]! - distance;
    }
    return depths;
};

export function crossPlane({ positions, indices }: PlaneCrossed, normal: Vec3, distance: number, crossings: PlaneCrossings): void {
    const depths = depthsOf(positions, normal, distance);
    const crossed = (one: number, other: number): Vec3 => {
        const [below, above] = depths[one]! > 0 ? [other, one] : [one, other];
        const depth = depths[below]!;
        return between3(vectorAt(positions, below), vectorAt(positions, above), depth / (depth - depths[above]!));
    };
    for (let at = 0; at + CORNERS <= indices.length; at += CORNERS) {
        const [a, b, c] = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
        const [first, second, third] = [depths[a]! > 0, depths[b]! > 0, depths[c]! > 0];
        if (first === second && second === third) {
            continue;
        }
        const [apex, next, last] = first === second ? [c, a, b] : first === third ? [b, c, a] : [a, b, c];
        crossings.join(crossed(apex, next), crossed(last, apex));
    }
}
