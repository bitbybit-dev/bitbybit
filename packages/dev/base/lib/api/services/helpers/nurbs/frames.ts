import type * as Inputs from "../../../inputs";
import { unitOf } from "../geometry/frame-axes";
import { cross3, scale3, vectorAt } from "../geometry/vectors";
import { curveDerivativesInto, curveScratch, surfaceDerivativesInto, surfaceScratch } from "./evaluate";
import { knotDomain } from "./knots";
import { COORDINATES_3D, NORMAL_NUDGE } from "./nurbs.constants";
import type { CurveForm, SurfaceForm } from "./nurbs-types";

type Vec3 = Inputs.Base.Vector3;

export const curveTangent = (form: CurveForm, t: number): Vec3 => {
    const { degree, knots } = form;
    const derivatives = curveDerivativesInto(form, t, curveScratch(degree, form.stride, degree), new Float64Array((degree + 1) * COORDINATES_3D));
    const atEnd = t >= knotDomain(degree, knots)[1];
    for (let order = 1; order <= degree; order++) {
        const direction = unitOf(vectorAt(derivatives, order));
        if (direction !== undefined) {
            return atEnd && order % 2 === 0 ? scale3(direction, -1) : direction;
        }
    }
    return [0, 0, 0];
};

const towardsMiddle = (t: number, first: number, last: number): number => t + (t < (first + last) / 2 ? 1 : -1) * NORMAL_NUDGE * (last - first);

const surfaceAxesAt = (form: SurfaceForm, u: number, v: number): [Vec3, Vec3] => {
    const derivatives = surfaceDerivativesInto(form, u, v, surfaceScratch(form.degreeU, form.degreeV, form.stride, 1), new Float64Array(2 * 2 * COORDINATES_3D));
    return [vectorAt(derivatives, 2), vectorAt(derivatives, 1)];
};

export const surfaceAxes = (form: SurfaceForm, u: number, v: number): [Vec3, Vec3] | undefined => {
    const nudgedU = towardsMiddle(u, ...knotDomain(form.degreeU, form.knotsU));
    const nudgedV = towardsMiddle(v, ...knotDomain(form.degreeV, form.knotsV));
    for (const [atU, atV] of [[u, v], [nudgedU, nudgedV]] as const) {
        const [alongU, alongV] = surfaceAxesAt(form, atU, atV);
        const normal = unitOf(cross3(alongU, alongV));
        if (normal !== undefined) {
            return [normal, unitOf(alongU)!];
        }
    }
    return undefined;
};
