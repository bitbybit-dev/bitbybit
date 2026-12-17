import { isWholeNumberWithin, wholeNumberIssue } from "../geometry/input-checks";
import { MAX_NURBS_DEGREE, MAX_WEIGHT_RATIO } from "./nurbs.constants";
import type { KnotIssue, KnotVector } from "./nurbs-types";

export const degreeIssue = (degree: unknown): string | undefined => wholeNumberIssue(degree, 1, MAX_NURBS_DEGREE);

const repeatsIssue = (degree: number, periodic: boolean): string => (periodic
    ? `must be a list of whole numbers, one per knot, each from 1 to ${degree}`
    : `must be a list of whole numbers, one per knot: from 1 to ${degree + 1} at the ends and at most ${degree} between them`);

const totalIssue = (vector: KnotVector, multiplicities: readonly number[]): KnotIssue | undefined => {
    const { degree, poleCount, periodic } = vector;
    const total = multiplicities.reduce((sum, multiplicity) => sum + multiplicity, 0);
    if (!periodic) {
        return total === poleCount + degree + 1 ? undefined : { property: "multiplicities", message: `must add up to ${poleCount + degree + 1}, the ${poleCount} control points plus the degree plus one, not ${total}` };
    }
    const first = multiplicities[0]!;
    const last = multiplicities[multiplicities.length - 1]!;
    if (first !== last) {
        return { property: "multiplicities", message: `must repeat the first and the last knot equally, as a periodic curve or surface does, not ${first} and ${last} times` };
    }
    return total - last === poleCount ? undefined : { property: "multiplicities", message: `must add up to ${poleCount} without the last, the ${poleCount} control points of a periodic curve or surface, not ${total - last}` };
};

export const knotVectorIssue = (vector: KnotVector): KnotIssue | undefined => {
    const { degree, knots, multiplicities, periodic, mostKnots = Number.POSITIVE_INFINITY } = vector;
    const most = (at: number, count: number): number => (!periodic && (at === 0 || at === count - 1) ? degree + 1 : degree);
    if (!Array.isArray(multiplicities) || multiplicities.length > mostKnots || !multiplicities.every((value: unknown, at) => isWholeNumberWithin(value, 1, most(at, multiplicities.length)))) {
        return { property: "multiplicities", message: repeatsIssue(degree, periodic) };
    }
    if (knots === undefined) {
        return undefined;
    }
    if (multiplicities.length !== knots.length) {
        return { property: "multiplicities", message: `must hold one multiplicity per knot, ${knots.length}` };
    }
    for (let at = 1; at < knots.length; at++) {
        if (!(knots[at]! > knots[at - 1]!)) {
            return { property: "knots", message: "must rise from one knot to the next" };
        }
    }
    return totalIssue(vector, multiplicities);
};

export const weightsIssue = (weights: ArrayLike<number>, count: number): string | undefined => {
    if (weights.length !== count) {
        return `must hold one weight per control point, ${count}`;
    }
    let smallest = Number.POSITIVE_INFINITY;
    let largest = 0;
    for (let at = 0; at < weights.length; at++) {
        const weight = weights[at]!;
        if (!(weight > 0)) {
            return "must hold weights above zero";
        }
        smallest = Math.min(smallest, weight);
        largest = Math.max(largest, weight);
    }
    return !Number.isFinite(largest) || largest <= smallest * MAX_WEIGHT_RATIO ? undefined : `must hold weights within a ratio of ${MAX_WEIGHT_RATIO} of one another`;
};
