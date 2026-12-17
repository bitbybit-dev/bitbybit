import { clamped } from "../geometry/scalars";
import { knotScale, multiplicityOf, sameKnot, snappedKnots } from "./knots";
import type { CurveForm } from "./nurbs-types";

export const copyPoint = (from: Float64Array, fromIndex: number, to: Float64Array, toIndex: number, stride: number): void => {
    to.set(from.subarray(fromIndex * stride, (fromIndex + 1) * stride), toIndex * stride);
};

export const blendInto = (points: Float64Array, target: number, other: number, share: number, stride: number): void => {
    const keep = 1 - share;
    const into = target * stride;
    const from = other * stride;
    for (let c = 0; c < stride; c++) {
        points[into + c] = share * points[into + c]! + keep * points[from + c]!;
    }
};

const timesFrom = (knots: Float64Array, from: number, value: number): number => {
    let at = from;
    while (at < knots.length && knots[at] === value) {
        at++;
    }
    return at - from;
};

export const refinedCurve = (form: CurveForm, inserted: ArrayLike<number>): CurveForm => {
    const { degree, stride } = form;
    const added = snappedKnots(Float64Array.from(inserted).sort(), form.knots, knotScale(form.knots));
    const knots = new Float64Array(form.knots.length + added.length);
    const points = new Float64Array(form.points.length + added.length * stride);
    knots.set(form.knots);
    points.set(form.points);
    let knotsLeft = form.knots.length;
    let pointsLeft = form.points.length / stride;
    for (let gap = added.length; gap > 0; gap--) {
        const value = added[gap - 1]!;
        let below = knotsLeft;
        while (below > 0 && knots[below - 1]! >= value) {
            below--;
        }
        knots.copyWithin(below + gap, below, knotsLeft);
        const doubled = clamped(below - 1, 0, pointsLeft - 1);
        points.copyWithin((doubled + gap) * stride, doubled * stride, pointsLeft * stride);
        const times = timesFrom(knots, below + gap, value);
        for (let at = below - 1; at >= below + times - degree; at--) {
            const start = knots[at]!;
            const end = knots[at + degree < below ? at + degree : at + degree + gap]!;
            blendInto(points, at, at - 1, (value - start) / (end - start), stride);
        }
        knots[below] = value;
        knotsLeft = below + 1;
        pointsLeft = doubled + 1;
    }
    return { degree, knots, points, stride };
};

export const reversedKnots = (degree: number, knots: Float64Array): Float64Array => {
    const ends = knots[degree]! + knots[knots.length - degree - 1]!;
    return Float64Array.from(knots, (_, at) => ends - knots[knots.length - 1 - at]!);
};

export const reversedCurve = (form: CurveForm): CurveForm => {
    const { degree, knots, points, stride } = form;
    const count = points.length / stride;
    const reversedPoints = new Float64Array(points.length);
    for (let at = 0; at < count; at++) {
        copyPoint(points, count - 1 - at, reversedPoints, at, stride);
    }
    return { degree, knots: reversedKnots(degree, knots), points: reversedPoints, stride };
};

const clampedStart = (form: CurveForm): CurveForm => {
    const { degree, knots } = form;
    const start = knots[degree]!;
    const scale = knotScale(knots);
    const missing = degree - multiplicityOf(knots, start, scale);
    const inserted = missing > 0 ? refinedCurve(form, new Array<number>(missing).fill(start)) : form;
    let lastAtStart = degree;
    while (sameKnot(inserted.knots[lastAtStart + 1]!, start, scale)) {
        lastAtStart++;
    }
    const from = lastAtStart - degree;
    const knotsAfter = inserted.knots.subarray(lastAtStart + 1);
    const clampedKnots = new Float64Array(degree + 1 + knotsAfter.length);
    clampedKnots.fill(start, 0, degree + 1);
    clampedKnots.set(knotsAfter, degree + 1);
    return { degree, knots: clampedKnots, points: inserted.points.slice(from * form.stride), stride: form.stride };
};

export const clampedCurve = (form: CurveForm): CurveForm => {
    const clamped = clampedStart(reversedCurve(clampedStart(reversedCurve(form))));
    return { ...clamped, knots: snappedKnots(clamped.knots, form.knots, knotScale(form.knots)) };
};
