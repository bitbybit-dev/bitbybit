import { wrapped, wrappedIndex } from "../geometry/scalars";
import { distinctKnots, fullKnots, knotDomain, knotScale, sameKnot } from "./knots";
import { copyPoint } from "./refine";
import type { CurveForm, PeriodicDomain, WrappedKnots } from "./nurbs-types";

export const periodOf = (knots: readonly number[]): PeriodicDomain => ({ first: knots[0]!, last: knots[knots.length - 1]! });

export const periodicWindowKnots = (degree: number, knots: readonly number[], multiplicities: readonly number[], count: number, margin: number): Float64Array => {
    const period = knots[knots.length - 1]! - knots[0]!;
    const base = fullKnots(knots.slice(0, -1), multiplicities.slice(0, -1));
    const lead = degree + 1 - multiplicities[0]!;
    const firstPole = -margin * count;
    const lastPole = (margin + 1) * count - 1 + lead;
    const windowKnots = new Float64Array(lastPole - firstPole + 1 + degree + 1);
    for (let at = 0; at < windowKnots.length; at++) {
        const index = firstPole - lead + at;
        const turn = Math.floor(index / count);
        const within = wrappedIndex(index, count);
        windowKnots[at] = turn === 1 && within < multiplicities[0]! ? knots[knots.length - 1]! : base[within]! + turn * period;
    }
    return windowKnots;
};

export const periodicWindow = (degree: number, knots: readonly number[], multiplicities: readonly number[], points: Float64Array, stride: number, margin: number): CurveForm => {
    const count = points.length / stride;
    const windowKnots = periodicWindowKnots(degree, knots, multiplicities, count, margin);
    const firstPole = -margin * count;
    const poleCount = windowKnots.length - degree - 1;
    const windowPoints = new Float64Array(poleCount * stride);
    for (let at = 0; at < poleCount; at++) {
        copyPoint(points, wrappedIndex(firstPole + at, count), windowPoints, at, stride);
    }
    return { degree, knots: windowKnots, points: windowPoints, stride };
};

export const periodicMarginFor = (degree: number, count: number, extraPeriods: number): number => extraPeriods + Math.ceil((degree + 2) / count);

const firstIndexOf = (knots: Float64Array, value: number, from: number, scale: number): number => {
    for (let at = from; at < knots.length; at++) {
        if (sameKnot(knots[at]!, value, scale)) {
            return at;
        }
    }
    return knots.length;
};

export const rewrapped = (form: CurveForm, domain: PeriodicDomain): WrappedKnots => {
    const { degree, knots, points, stride } = form;
    const scale = knotScale([domain.first, domain.last]);
    const firstCopy = firstIndexOf(knots, domain.first, 0, scale);
    let repeats = 1;
    while (firstCopy + repeats < knots.length && sameKnot(knots[firstCopy + repeats]!, domain.first, scale)) {
        repeats++;
    }
    const count = firstIndexOf(knots, domain.last, firstCopy + repeats, scale) - firstCopy;
    const start = firstCopy - (degree + 1 - repeats);
    const grouped = distinctKnots(knots, firstCopy, firstCopy + count + 1);
    const wrappedKnots = [...grouped.knots];
    wrappedKnots[0] = domain.first;
    wrappedKnots[wrappedKnots.length - 1] = domain.last;
    const wrappedMultiplicities = [...grouped.multiplicities];
    wrappedMultiplicities[wrappedMultiplicities.length - 1] = repeats;
    return { knots: wrappedKnots, multiplicities: wrappedMultiplicities, points: points.slice(start * stride, (start + count) * stride) };
};

export const periodicCopies = (values: readonly number[], domain: PeriodicDomain, window: CurveForm): number[] => {
    const { degree, knots } = window;
    const period = domain.last - domain.first;
    const scale = knotScale(knots);
    const [first, last] = knotDomain(degree, knots);
    const copies: number[] = [];
    values.forEach((value) => {
        const within = wrapped(value, domain.first, domain.last);
        for (let turn = Math.ceil((first - within) / period); within + turn * period < last; turn++) {
            const copy = within + turn * period;
            if (!sameKnot(copy, first, scale) && !sameKnot(copy, last, scale)) {
                copies.push(copy);
            }
        }
    });
    return copies;
};
