import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { checkedNumber, checkedWhole, checkedWithin } from "../geometry/input-checks";
import { wrapped } from "../geometry/scalars";
import { vectorAt } from "../geometry/vectors";
import { counted } from "../text/wording";
import { bezierSegments } from "./decompose";
import { elevatedCurve } from "./elevate";
import { curveDerivativesInto, curveScratch } from "./evaluate";
import {
    checkedCurve,
    checkedCurvePoles,
    checkedDegree,
    checkedPoleCount,
    copiedCurve,
    curveFormOf,
    curveOf,
    givenOrUniformKnots,
    parameterOn,
    poleParameters,
    spanKnots,
} from "./forms";
import { curveTangent } from "./frames";
import { distinctKnots, evenlyPlacedKnots, fullKnots, knotDomain, knotScale, multiplicityOf, sameKnot, spanSteps } from "./knots";
import { COORDINATES_3D, MAX_DERIVATIVE_ORDER, MAX_NURBS_POLES, MAX_NURBS_SAMPLES, MAX_SEGMENTS_PER_SPAN } from "./nurbs.constants";
import { periodicCopies, periodOf } from "./periodic";
import { clampedCurve, refinedCurve, reversedCurve } from "./refine";
import type { CurveForm, CurveParts } from "./nurbs-types";

type Curve = Inputs.Base.NurbsCurve;
type Point3 = Inputs.Base.Point3;
type Vec3 = Inputs.Base.Vector3;

export const nurbsCurve = (parts: CurveParts): Curve => {
    checkedCurvePoles(parts.degree, parts.poles, "");
    const spaced = givenOrUniformKnots(parts.knots, parts.multiplicities, [parts.poles.length, parts.degree, parts.periodic], ["knots", "multiplicities"]);
    const curve: Curve = { degree: parts.degree, poles: parts.poles, weights: parts.weights, knots: spaced.knots, multiplicities: spaced.multiplicities, periodic: parts.periodic };
    checkedCurve(curve, "");
    return copiedCurve(curve);
};

export const curveDerivativesAt = (curve: Curve, parameter: number, order: number): Vec3[] => {
    checkedCurve(curve, "curve.");
    checkedNumber(parameter, "parameter");
    checkedWhole(order, "order", 0, MAX_DERIVATIVE_ORDER);
    const form = curveFormOf(curve);
    const out = new Float64Array((order + 1) * COORDINATES_3D);
    curveDerivativesInto(form, parameterOn(parameter, curve.knots, curve.periodic), curveScratch(curve.degree, form.stride, order), out);
    return Array.from({ length: order + 1 }, (_, k) => vectorAt(out, k));
};

export const curvePointAt = (curve: Curve, parameter: number): Point3 => curveDerivativesAt(curve, parameter, 0)[0]!;

export const curveTangentAt = (curve: Curve, parameter: number): Vec3 => {
    checkedCurve(curve, "curve.");
    checkedNumber(parameter, "parameter");
    return curveTangent(curveFormOf(curve), parameterOn(parameter, curve.knots, curve.periodic));
};

export const curveToPolyline = (curve: Curve, segmentsPerSpan: number): Inputs.Base.Polyline3 => {
    checkedCurve(curve, "curve.");
    checkedWhole(segmentsPerSpan, "segmentsPerSpan", 1, MAX_SEGMENTS_PER_SPAN);
    const spans = spanKnots(curve.degree, curve.knots, curve.multiplicities, curve.periodic);
    const periodic = curve.periodic === true;
    const count = (spans.length - 1) * segmentsPerSpan + (periodic ? 0 : 1);
    if (count > MAX_NURBS_SAMPLES) {
        throw new InputError(`\`segmentsPerSpan\` of ${segmentsPerSpan} asks for ${count} points; at most ${MAX_NURBS_SAMPLES} are made.`, "segmentsPerSpan");
    }
    const form = curveFormOf(curve);
    const scratch = curveScratch(curve.degree, form.stride, 0);
    const out = new Float64Array(COORDINATES_3D);
    const steps = spanSteps(spans, () => segmentsPerSpan);
    if (!periodic) {
        steps.push(spans[spans.length - 1]!);
    }
    const points = steps.map((t): Point3 => vectorAt(curveDerivativesInto(form, t, scratch, out), 0));
    return { points, isClosed: periodic };
};

export const curveControlPolyline = (curve: Curve): Inputs.Base.Polyline3 => {
    checkedCurve(curve, "curve.");
    return { points: copiedCurve(curve).poles, isClosed: curve.periodic === true };
};

export const curvePoleParameters = (curve: Curve): number[] => {
    checkedCurve(curve, "curve.");
    return poleParameters(curve.degree, curve.knots, curve.multiplicities, curve.poles.length, curve.periodic);
};

const checkedInsertions = (curve: Curve, values: number[]): void => {
    if (!Array.isArray(values)) {
        throw new InputError("`knots` is not a list of numbers.", "knots");
    }
    const periodic = curve.periodic === true;
    const full = fullKnots(curve.knots, curve.multiplicities);
    const scale = knotScale(full);
    const [first, last] = periodic ? [curve.knots[0]!, curve.knots[curve.knots.length - 1]!] : knotDomain(curve.degree, full);
    values.forEach((value, at) => {
        checkedWithin(value, "knots", {}, `knots[${at}]`);
        if (!periodic && (value <= first || value >= last || sameKnot(value, first, scale) || sameKnot(value, last, scale))) {
            throw new InputError(`\`knots[${at}]\` is ${value}; a knot is added inside the curve's range, between ${first} and ${last}.`, "knots");
        }
    });
    const placed = values.map((value) => (periodic ? wrapped(value, first, last) : value)).sort((a, b) => a - b);
    const grouped = distinctKnots(placed);
    grouped.knots.forEach((value, at) => {
        const times = multiplicityOf(full, value, scale) + grouped.multiplicities[at]!;
        if (times > curve.degree) {
            throw new InputError(`\`knots\` would make the knot ${value} repeat ${times} times; inside a curve of degree ${curve.degree} a knot repeats at most ${counted(curve.degree, "time")}.`, "knots");
        }
    });
    if (curve.poles.length + values.length > MAX_NURBS_POLES) {
        throw new InputError(`\`knots\` adds ${values.length} knots; a curve holds at most ${MAX_NURBS_POLES} control points.`, "knots");
    }
};

export const curveWithKnots = (curve: Curve, knots: number[]): Curve => {
    checkedCurve(curve, "curve.");
    checkedInsertions(curve, knots);
    const form = curveFormOf(curve, 0);
    const inserted = curve.periodic === true ? periodicCopies(knots, periodOf(curve.knots), form) : knots;
    return curveOf(refinedCurve(form, inserted), curve);
};

export const curveElevated = (curve: Curve, degree: number): Curve => {
    checkedCurve(curve, "curve.");
    checkedDegree(degree, "degree", "degree");
    const times = degree - curve.degree;
    if (times <= 0) {
        return copiedCurve(curve);
    }
    return curveOf(elevatedCurve(curveFormOf(curve, times), times), curve);
};

export const reversedNurbsCurve = (curve: Curve): Curve => curveOf(reversedCurve(curveFormOf(curve, 0)), curve);

export const curveReversed = (curve: Curve): Curve => {
    checkedCurve(curve, "curve.");
    return reversedNurbsCurve(curve);
};

export const curveClamped = (curve: Curve): Curve => {
    checkedCurve(curve, "curve.");
    return curveOf(clampedCurve(curveFormOf(curve)), { ...curve, periodic: curve.periodic === undefined ? undefined : false });
};

export const curveBezierSegments = (curve: Curve): Curve[] => {
    checkedCurve(curve, "curve.");
    const like: Curve = { ...curve, periodic: undefined };
    return bezierSegments(curveFormOf(curve)).map((segment) => curveOf(segment.form, like));
};

export const refinedAlong = (curve: CurveForm, knots: readonly number[], periodic: boolean | undefined, added: number): CurveForm => {
    const values = evenlyPlacedKnots(knots, added);
    return refinedCurve(curve, periodic === true ? periodicCopies(values, periodOf(knots), curve) : values);
};

export const curveRefined = (curve: Curve, poleCount: number | undefined): Curve => {
    checkedCurve(curve, "curve.");
    const added = checkedPoleCount(poleCount, "poleCount") - curve.poles.length;
    if (added <= 0) {
        return copiedCurve(curve);
    }
    const knots = spanKnots(curve.degree, curve.knots, curve.multiplicities, curve.periodic);
    return curveOf(refinedAlong(curveFormOf(curve, 0), knots, curve.periodic, added), curve);
};
