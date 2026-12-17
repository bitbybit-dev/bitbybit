import { distinctKnots, fullKnots } from "./knots";
import { clampedCurve, refinedCurve } from "./refine";
import type { BezierSegment, CurveForm } from "./nurbs-types";

export const bezierSegments = (form: CurveForm): BezierSegment[] => {
    const clamped = clampedCurve(form);
    const { degree, stride } = clamped;
    const grouped = distinctKnots(clamped.knots);
    const missing: number[] = [];
    for (let at = 1; at < grouped.knots.length - 1; at++) {
        for (let copy = grouped.multiplicities[at]!; copy < degree; copy++) {
            missing.push(grouped.knots[at]!);
        }
    }
    const split = refinedCurve(clamped, missing);
    return grouped.knots.slice(0, -1).map((start, at) => {
        const end = grouped.knots[at + 1]!;
        const from = at * degree * stride;
        return {
            start,
            end,
            form: { degree, knots: fullKnots([start, end], [degree + 1, degree + 1]), points: split.points.slice(from, from + (degree + 1) * stride), stride },
        };
    });
};
