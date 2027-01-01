import type { EdgeUses, SingleSided, WindingComponents } from "../helper-types";

const CORNERS = 3;

function cornerOf(indices: ArrayLike<number>, start: number, triangle: number, corner: number): number {
    return indices[start + triangle * CORNERS + (corner % CORNERS)]!;
}

function highestOf(indices: ArrayLike<number>, start: number, triangles: number): number {
    let highest = 0;
    for (let at = start; at < start + triangles * CORNERS; at++) {
        highest = Math.max(highest, indices[at]!);
    }
    return highest;
}

function edgeUsesOf(indices: ArrayLike<number>, start: number, triangles: number): EdgeUses {
    const stride = highestOf(indices, start, triangles) + 1;
    const uses = new Map<number, number[]>();
    for (let triangle = 0; triangle < triangles; triangle++) {
        for (let corner = 0; corner < CORNERS; corner++) {
            const a = cornerOf(indices, start, triangle, corner);
            const b = cornerOf(indices, start, triangle, corner + 1);
            if (a === b) {
                continue;
            }
            const key = a < b ? a * stride + b : b * stride + a;
            const known = uses.get(key);
            if (known === undefined) {
                uses.set(key, [triangle * CORNERS + corner]);
            } else {
                known.push(triangle * CORNERS + corner);
            }
        }
    }
    return { uses, stride };
}

/**
 * Finds which triangles of a mesh to turn over so that every edge two triangles share is run one way
 * by one and the other way by the other, and which connected piece each triangle belongs to. The
 * first triangle of each piece keeps its winding; an edge shared by more than two triangles is not
 * followed.
 * @param indices - Triangle corners, three per triangle
 * @param start - The first index of the range to read
 * @param end - The index after the range to read
 * @returns For each triangle of the range, whether to turn it over and its piece, and how many pieces there are
 */
export function windingComponents(indices: ArrayLike<number>, start = 0, end = indices.length): WindingComponents {
    const triangles = Math.max(0, Math.floor((end - start) / CORNERS));
    const flips = new Uint8Array(triangles);
    const component = new Int32Array(triangles).fill(-1);
    const { uses, stride } = edgeUsesOf(indices, start, triangles);
    const queue = new Int32Array(triangles);
    let count = 0;
    for (let seed = 0; seed < triangles; seed++) {
        if (component[seed]! >= 0) {
            continue;
        }
        component[seed] = count;
        let head = 0;
        let tail = 0;
        queue[tail++] = seed;
        while (head < tail) {
            const triangle = queue[head++]!;
            for (let corner = 0; corner < CORNERS; corner++) {
                const a = cornerOf(indices, start, triangle, corner);
                const b = cornerOf(indices, start, triangle, corner + 1);
                const shared = a === b ? undefined : uses.get(a < b ? a * stride + b : b * stride + a);
                const other = shared?.length === 2 ? shared.find((use) => Math.floor(use / CORNERS) !== triangle) : undefined;
                if (other === undefined) {
                    continue;
                }
                const neighbour = Math.floor(other / CORNERS);
                if (component[neighbour]! >= 0) {
                    continue;
                }
                const sameDirection = cornerOf(indices, start, neighbour, other % CORNERS) === a;
                flips[neighbour] = sameDirection ? 1 - flips[triangle]! : flips[triangle]!;
                component[neighbour] = count;
                queue[tail++] = neighbour;
            }
        }
        count++;
    }
    return { flips, component, count };
}

function oddPiecesAt(uses: readonly number[], component: Int32Array): number[] {
    const odd = new Set<number>();
    uses.forEach(use => {
        const piece = component[Math.floor(use / CORNERS)]!;
        if (!odd.delete(piece)) {
            odd.add(piece);
        }
    });
    return [...odd];
}

export function closedComponents(indices: ArrayLike<number>, { component, count }: Pick<WindingComponents, "component" | "count">): boolean[] {
    const isClosed = new Array<boolean>(count).fill(true);
    const waiting: number[][] = [];
    const edgesOf = Array.from({ length: count }, (): number[][] => []);
    edgeUsesOf(indices, 0, component.length).uses.forEach(uses => {
        const odd = oddPiecesAt(uses, component);
        if (odd.length > 0) {
            waiting.push(odd);
            odd.forEach(piece => { edgesOf[piece]!.push(odd); });
        }
    });
    for (const odd of waiting) {
        const still = odd.filter(piece => isClosed[piece]);
        if (still.length % 2 !== 0) {
            still.forEach(piece => {
                isClosed[piece] = false;
                edgesOf[piece]!.forEach(edge => { waiting.push(edge); });
            });
        }
    }
    return isClosed;
}

function firstsAlike(indices: ArrayLike<number>, triangles: number, points: number): Int32Array {
    const pairs = new Map<number, number>();
    const known = new Map<number, number>();
    return Int32Array.from({ length: triangles }, (_, triangle) => {
        const [low, middle, high] = [0, 1, 2].map(corner => cornerOf(indices, 0, triangle, corner)).sort((a, b) => a - b) as [number, number, number];
        const edge = low * points + middle;
        const pair = pairs.get(edge) ?? pairs.size;
        pairs.set(edge, pair);
        const key = pair * points + high;
        const first = known.get(key) ?? triangle;
        known.set(key, first);
        return first;
    });
}

function touchingGroups(indices: ArrayLike<number>, triangles: number, points: number): (triangle: number) => number {
    const leaders = Int32Array.from({ length: points }, (_, point) => point);
    const leaderOf = (point: number): number => {
        let at = point;
        while (leaders[at] !== at) {
            leaders[at] = leaders[leaders[at]!]!;
            at = leaders[at]!;
        }
        return at;
    };
    for (let triangle = 0; triangle < triangles; triangle++) {
        const leader = leaderOf(cornerOf(indices, 0, triangle, 0));
        leaders[leaderOf(cornerOf(indices, 0, triangle, 1))] = leader;
        leaders[leaderOf(cornerOf(indices, 0, triangle, 2))] = leader;
    }
    return triangle => leaderOf(cornerOf(indices, 0, triangle, 0));
}

export function singleSided(indices: ArrayLike<number>): SingleSided {
    const triangles = Math.floor(indices.length / CORNERS);
    const points = highestOf(indices, 0, triangles) + 1;
    const firsts = firstsAlike(indices, triangles, points);
    const groupOf = touchingGroups(indices, triangles, points);
    const copies = new Uint32Array(triangles);
    firsts.forEach(first => { copies[first]!++; });
    const isFlat = (triangle: number): boolean => new Set([0, 1, 2].map(corner => cornerOf(indices, 0, triangle, corner))).size < CORNERS;
    const kept = new Set<number>();
    firsts.forEach((first, triangle) => {
        if (first === triangle && copies[first]! % 2 !== 0 && !isFlat(triangle)) {
            kept.add(groupOf(triangle));
        }
    });
    const isPaired = (triangle: number): boolean => copies[firsts[triangle]!]! > 1 && !kept.has(groupOf(triangle));
    return { triangles: Array.from(firsts.keys()).filter(triangle => firsts[triangle] === triangle || !isPaired(triangle)), isPaired };
}

function twiceArea(positions: ArrayLike<number>, indices: ArrayLike<number>, start: number, triangle: number): number {
    const [a, b, c] = [0, 1, 2].map((corner) => cornerOf(indices, start, triangle, corner) * CORNERS);
    const [ux, uy, uz] = [positions[b!]! - positions[a!]!, positions[b! + 1]! - positions[a! + 1]!, positions[b! + 2]! - positions[a! + 2]!];
    const [vx, vy, vz] = [positions[c!]! - positions[a!]!, positions[c! + 1]! - positions[a! + 1]!, positions[c! + 2]! - positions[a! + 2]!];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

export function flipsAgainstMost(positions: ArrayLike<number>, indices: ArrayLike<number>, start: number, { flips, component, count }: WindingComponents): Uint8Array {
    const balance = new Float64Array(count);
    flips.forEach((flip, triangle) => {
        balance[component[triangle]!]! += flip === 1 ? -twiceArea(positions, indices, start, triangle) : twiceArea(positions, indices, start, triangle);
    });
    return flips.map((flip, triangle) => (balance[component[triangle]!]! < 0 ? 1 - flip : flip));
}

/**
 * Finds which triangles of a mesh wind against the rest of their connected piece and should be
 * turned over: within each piece, the winding most of its area already has is kept, so a few faces
 * written inside out are mended while a piece wound inward on purpose, such as the inside of a
 * hollow profile, stays as it is.
 * @param positions - Flat `x, y, z` triples
 * @param indices - Triangle corners, three per triangle
 * @param start - The first index of the range to read
 * @param end - The index after the range to read
 * @returns For each triangle of the range, 1 where it should be turned over
 */
export function windingRepairs(positions: ArrayLike<number>, indices: ArrayLike<number>, start = 0, end = indices.length): Uint8Array {
    return flipsAgainstMost(positions, indices, start, windingComponents(indices, start, end));
}
