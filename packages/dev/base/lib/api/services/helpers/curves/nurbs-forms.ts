import type * as Inputs from "../../../inputs";
import { bezierSegments } from "../nurbs/decompose";
import { homogeneousPoints, projectedPoles, uniformKnots, weightsOf } from "../nurbs/forms";
import { fullKnots } from "../nurbs/knots";
import { HOMOGENEOUS_STRIDE_3D } from "../nurbs/nurbs.constants";
import type { CurveForm } from "../nurbs/nurbs-types";
import { periodicWindow } from "../nurbs/periodic";
import { clampedCurve } from "../nurbs/refine";
import { vectorAt } from "../geometry/vectors";
import type { WorkBudget } from "../files/work-budget";

type Point3 = Inputs.Base.Point3;

export interface NurbsCurveForm {
    readonly degree: number;
    readonly points: readonly Point3[];
    readonly weights: readonly number[];
    readonly knots: readonly number[];
}

export interface BezierPiece {
    readonly points: readonly Point3[];
    readonly weights: readonly number[];
}

const homogeneousFormOf = (form: NurbsCurveForm): CurveForm => ({ degree: form.degree, knots: Float64Array.from(form.knots), points: homogeneousPoints(form.points, form.weights), stride: HOMOGENEOUS_STRIDE_3D });

const listedFormOf = (form: CurveForm): NurbsCurveForm => ({
    degree: form.degree,
    points: projectedPoles(form.points, form.stride),
    weights: weightsOf(form.points, form.stride),
    knots: Array.from(form.knots),
});

const pieceOf = (form: CurveForm): BezierPiece => ({ points: projectedPoles(form.points, form.stride), weights: weightsOf(form.points, form.stride) });

export const clampedUniformKnots = (pointCount: number, degree: number): number[] => {
    const uniform = uniformKnots(pointCount, degree, false);
    return Array.from(fullKnots(uniform.knots, uniform.multiplicities));
};

export const periodicUniformForm = (points: readonly Point3[], weights: readonly number[], degree: number): NurbsCurveForm => {
    const uniform = uniformKnots(points.length, degree, true);
    const listed = Float64Array.from(points.flatMap((point, at) => [...point, weights[at]!]));
    const window = periodicWindow(degree, uniform.knots, uniform.multiplicities, listed, HOMOGENEOUS_STRIDE_3D, 0);
    return {
        degree,
        points: Array.from({ length: window.points.length / window.stride }, (_, at) => vectorAt(window.points.subarray(at * window.stride), 0)),
        weights: weightsOf(window.points, window.stride),
        knots: Array.from(window.knots, (knot) => knot + degree),
    };
};

export const clampedForm = (form: NurbsCurveForm): NurbsCurveForm => listedFormOf(clampedCurve(homogeneousFormOf(form)));

export const bezierPiecesOf = (form: NurbsCurveForm, budget?: WorkBudget): BezierPiece[] => {
    const clamped = clampedCurve(homogeneousFormOf(form));
    const { degree, points, stride } = clamped;
    if (budget !== undefined && !budget.spend(((points.length / stride - degree) * (degree + 1) * (degree + 2)) / 2)) {
        return [];
    }
    return bezierSegments(clamped).map((segment) => pieceOf(segment.form));
};

export const isRationalPiece = (piece: BezierPiece): boolean => piece.weights.some(weight => weight !== piece.weights[0]);
