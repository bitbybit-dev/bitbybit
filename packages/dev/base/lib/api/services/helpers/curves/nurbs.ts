import type * as Inputs from "../../../inputs";
import { vectorAt } from "../geometry/vectors";
import { curveDerivativesInto, curveScratch, surfaceDerivativesInto, surfaceScratch } from "../nurbs/evaluate";
import { homogeneousNet, homogeneousPoints } from "../nurbs/forms";
import { fullKnots, heldInDomain, spanOf } from "../nurbs/knots";
import { COORDINATES_3D, HOMOGENEOUS_STRIDE_3D } from "../nurbs/nurbs.constants";
import type { CurveForm, SurfaceForm } from "../nurbs/nurbs-types";

type Point3 = Inputs.Base.Point3;

interface SpanWindow {
    readonly span: number;
    readonly from: number;
    readonly t: number;
    readonly knots: Float64Array;
}

export const expandedKnots = (knots: readonly number[], multiplicities: readonly number[]): number[] => Array.from(fullKnots(knots, multiplicities));

const spanWindow = (degree: number, knots: readonly number[], parameter: number): SpanWindow => {
    const t = heldInDomain(parameter, degree, knots);
    const span = spanOf(degree, knots, t);
    return { span, from: span - degree, t, knots: Float64Array.from(knots.slice(span - degree, span + degree + 2)) };
};

export const nurbsCurvePoint = (degree: number, points: readonly Point3[], weights: readonly number[] | undefined, knots: readonly number[], t: number): Point3 => {
    const window = spanWindow(degree, knots, t);
    const to = window.span + 1;
    const local: CurveForm = { degree, knots: window.knots, points: homogeneousPoints(points.slice(window.from, to), weights?.slice(window.from, to)), stride: HOMOGENEOUS_STRIDE_3D };
    return vectorAt(curveDerivativesInto(local, window.t, curveScratch(degree, HOMOGENEOUS_STRIDE_3D, 0), new Float64Array(COORDINATES_3D)), 0);
};

export const nurbsSurfacePoint = (
    degrees: readonly [number, number],
    net: readonly (readonly Point3[])[],
    weights: readonly (readonly number[])[] | undefined,
    knots: readonly [readonly number[], readonly number[]],
    u: number,
    v: number,
): Point3 => {
    const [degreeU, degreeV] = degrees;
    const alongU = spanWindow(degreeU, knots[0], u);
    const alongV = spanWindow(degreeV, knots[1], v);
    const columns = (row: readonly Point3[]): Point3[] => row.slice(alongV.from, alongV.span + 1);
    const local: SurfaceForm = {
        degreeU,
        degreeV,
        knotsU: alongU.knots,
        knotsV: alongV.knots,
        points: homogeneousNet(net.slice(alongU.from, alongU.span + 1).map(columns), weights?.slice(alongU.from, alongU.span + 1).map((row) => row.slice(alongV.from, alongV.span + 1))),
        countU: degreeU + 1,
        countV: degreeV + 1,
        stride: HOMOGENEOUS_STRIDE_3D,
    };
    return vectorAt(surfaceDerivativesInto(local, alongU.t, alongV.t, surfaceScratch(degreeU, degreeV, HOMOGENEOUS_STRIDE_3D, 0), new Float64Array(COORDINATES_3D)), 0);
};
