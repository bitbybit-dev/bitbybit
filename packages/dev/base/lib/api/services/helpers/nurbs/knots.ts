import { clamped } from "../geometry/scalars";
import { KNOT_TOLERANCE } from "./nurbs.constants";
import type { DistinctKnots } from "./nurbs-types";

export const fullKnots = (knots: ArrayLike<number>, multiplicities: ArrayLike<number>): Float64Array => {
    let length = 0;
    for (let at = 0; at < knots.length; at++) {
        length += Math.max(0, Math.floor(multiplicities[at] ?? 0));
    }
    const full = new Float64Array(length);
    let index = 0;
    for (let at = 0; at < knots.length; at++) {
        const times = Math.max(0, Math.floor(multiplicities[at] ?? 0));
        for (let copy = 0; copy < times; copy++) {
            full[index++] = knots[at]!;
        }
    }
    return full;
};

export const knotScale = (knots: ArrayLike<number>): number => {
    const first = knots[0] ?? 0;
    const last = knots[knots.length - 1] ?? 0;
    return Math.max(Math.abs(first), Math.abs(last), last - first) || 1;
};

export const sameKnot = (a: number, b: number, scale: number): boolean => Math.abs(a - b) <= KNOT_TOLERANCE * scale;

export const distinctKnots = (full: ArrayLike<number>, from = 0, to = full.length): DistinctKnots => {
    const scale = knotScale(full);
    const knots: number[] = [];
    const multiplicities: number[] = [];
    for (let at = from; at < to; at++) {
        const value = full[at]!;
        const previous = knots.length - 1;
        if (previous >= 0 && sameKnot(knots[previous]!, value, scale)) {
            multiplicities[previous]!++;
        } else {
            knots.push(value);
            multiplicities.push(1);
        }
    }
    return { knots, multiplicities };
};

export const knotDomain = (degree: number, knots: ArrayLike<number>): [number, number] => [knots[degree]!, knots[knots.length - degree - 1]!];

export const knotAverages = (degree: number, knots: ArrayLike<number>, count: number): number[] => Array.from({ length: count }, (_, pole) => {
    let sum = 0;
    for (let step = 1; step <= degree; step++) {
        sum += knots[pole + step]!;
    }
    return sum / degree;
});

export const heldInDomain = (t: number, degree: number, knots: ArrayLike<number>): number => clamped(t, knots[degree]!, knots[knots.length - degree - 1]!);

export const spanSteps = (knots: ArrayLike<number>, piecesIn: (span: number) => number, firstStep = 0): number[] => {
    const steps: number[] = [];
    for (let span = 0; span + 1 < knots.length; span++) {
        const start = knots[span]!;
        const width = knots[span + 1]! - start;
        const pieces = piecesIn(span);
        for (let step = firstStep; step < pieces; step++) {
            steps.push(start + (width * step) / pieces);
        }
    }
    return steps;
};

export const spanOf = (degree: number, knots: ArrayLike<number>, t: number): number => {
    const count = knots.length - degree - 1;
    if (t >= knots[count]!) {
        let span = count - 1;
        while (span > degree && !(knots[span]! < knots[span + 1]!)) {
            span--;
        }
        return span;
    }
    const at = t > knots[degree]! ? t : knots[degree]!;
    let low = degree;
    let high = count;
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (at < knots[middle]!) {
            high = middle;
        } else {
            low = middle;
        }
    }
    return low;
};

export const multiplicityOf = (knots: ArrayLike<number>, value: number, scale: number): number => {
    let count = 0;
    for (let at = 0; at < knots.length; at++) {
        if (sameKnot(knots[at]!, value, scale)) {
            count++;
        }
    }
    return count;
};

export const snappedKnots = (knots: Float64Array, reference: ArrayLike<number>, scale: number): Float64Array => {
    let at = 0;
    for (let index = 0; index < knots.length; index++) {
        const value = knots[index]!;
        while (at < reference.length && reference[at]! < value && !sameKnot(reference[at]!, value, scale)) {
            at++;
        }
        if (at < reference.length && sameKnot(reference[at]!, value, scale)) {
            knots[index] = reference[at]!;
        }
    }
    return knots;
};

const pieceOf = (knots: ArrayLike<number>, cuts: Int32Array, span: number): number => (knots[span + 1]! - knots[span]!) / (cuts[span]! + 1);

const widerFirst = (knots: ArrayLike<number>, cuts: Int32Array, a: number, b: number): boolean => {
    const pieceA = pieceOf(knots, cuts, a);
    const pieceB = pieceOf(knots, cuts, b);
    return pieceA > pieceB || (pieceA === pieceB && a < b);
};

const siftDown = (heap: Int32Array, knots: ArrayLike<number>, cuts: Int32Array, from: number): void => {
    let at = from;
    for (;;) {
        const left = 2 * at + 1;
        const right = left + 1;
        let first = at;
        if (left < heap.length && widerFirst(knots, cuts, heap[left]!, heap[first]!)) {
            first = left;
        }
        if (right < heap.length && widerFirst(knots, cuts, heap[right]!, heap[first]!)) {
            first = right;
        }
        if (first === at) {
            return;
        }
        const held = heap[at]!;
        heap[at] = heap[first]!;
        heap[first] = held;
        at = first;
    }
};

export const evenlyPlacedKnots = (knots: ArrayLike<number>, count: number): number[] => {
    const spans = knots.length - 1;
    const cuts = new Int32Array(spans);
    const heap = Int32Array.from({ length: spans }, (_, at) => at);
    for (let at = (spans >> 1) - 1; at >= 0; at--) {
        siftDown(heap, knots, cuts, at);
    }
    for (let added = 0; added < count; added++) {
        cuts[heap[0]!]!++;
        siftDown(heap, knots, cuts, 0);
    }
    return spanSteps(knots, (span) => cuts[span]! + 1, 1);
};
