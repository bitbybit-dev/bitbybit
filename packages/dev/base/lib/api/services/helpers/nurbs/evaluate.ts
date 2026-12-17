import { binomial } from "../geometry/scalars";
import { basisDerivatives, basisScratch } from "./basis";
import { alongU } from "./forms";
import { heldInDomain, spanOf } from "./knots";
import type { BasisScratch, CurveForm, CurveScratch, SurfaceForm, SurfaceScratch } from "./nurbs-types";

export const curveScratch = (degree: number, stride: number, order: number): CurveScratch => ({
    basis: basisScratch(degree, order),
    homogeneous: new Float64Array((order + 1) * stride),
    order,
});

export const surfaceScratch = (degreeU: number, degreeV: number, stride: number, order: number): SurfaceScratch => ({
    basisU: basisScratch(degreeU, order),
    basisV: basisScratch(degreeV, order),
    rows: new Float64Array((order + 1) * (degreeV + 1) * stride),
    homogeneous: new Float64Array((order + 1) * (order + 1) * stride),
    order,
});

const curveQuotient = (homogeneous: Float64Array, order: number, stride: number, out: Float64Array): void => {
    const dimension = stride - 1;
    const weight = homogeneous[dimension]!;
    for (let k = 0; k <= order; k++) {
        for (let c = 0; c < dimension; c++) {
            let value = homogeneous[k * stride + c]!;
            for (let i = 1; i <= k; i++) {
                value -= binomial(k, i) * homogeneous[i * stride + dimension]! * out[(k - i) * dimension + c]!;
            }
            out[k * dimension + c] = value / weight;
        }
    }
};

export const homogeneousDerivativesInto = (form: CurveForm, t: number, basis: BasisScratch, out: Float64Array, offset = 0, width = form.stride): Float64Array => {
    const { degree, knots, points, stride } = form;
    const at = heldInDomain(t, degree, knots);
    const span = spanOf(degree, knots, at);
    const ders = basisDerivatives(knots, span, at, basis);
    const order = degree + 1;
    out.fill(0);
    for (let k = 0; k <= basis.order; k++) {
        for (let j = 0; j <= degree; j++) {
            const share = ders[k * order + j]!;
            const from = (span - degree + j) * stride + offset;
            for (let c = 0; c < width; c++) {
                out[k * width + c] = out[k * width + c]! + share * points[from + c]!;
            }
        }
    }
    return out;
};

export const curveDerivativesInto = (form: CurveForm, t: number, scratch: CurveScratch, out: Float64Array): Float64Array => {
    homogeneousDerivativesInto(form, t, scratch.basis, scratch.homogeneous);
    curveQuotient(scratch.homogeneous, scratch.order, form.stride, out);
    return out;
};

const surfaceQuotient = (homogeneous: Float64Array, order: number, stride: number, out: Float64Array): void => {
    const dimension = stride - 1;
    const side = order + 1;
    const weight = homogeneous[dimension]!;
    for (let k = 0; k <= order; k++) {
        for (let l = 0; l <= order - k; l++) {
            for (let c = 0; c < dimension; c++) {
                let value = homogeneous[(k * side + l) * stride + c]!;
                for (let j = 1; j <= l; j++) {
                    value -= binomial(l, j) * homogeneous[j * stride + dimension]! * out[(k * side + l - j) * dimension + c]!;
                }
                for (let i = 1; i <= k; i++) {
                    value -= binomial(k, i) * homogeneous[i * side * stride + dimension]! * out[((k - i) * side + l) * dimension + c]!;
                    let mixed = 0;
                    for (let j = 1; j <= l; j++) {
                        mixed += binomial(l, j) * homogeneous[(i * side + j) * stride + dimension]! * out[((k - i) * side + l - j) * dimension + c]!;
                    }
                    value -= binomial(k, i) * mixed;
                }
                out[(k * side + l) * dimension + c] = value / weight;
            }
        }
    }
};

export const surfaceDerivativesInto = (form: SurfaceForm, u: number, v: number, scratch: SurfaceScratch, out: Float64Array): Float64Array => {
    const { degreeV, knotsV, stride } = form;
    const { basisU, basisV, rows, homogeneous, order } = scratch;
    const atV = heldInDomain(v, degreeV, knotsV);
    const spanV = spanOf(degreeV, knotsV, atV);
    const width = (degreeV + 1) * stride;
    homogeneousDerivativesInto(alongU(form), u, basisU, rows, (spanV - degreeV) * stride, width);
    const dersV = basisDerivatives(knotsV, spanV, atV, basisV);
    const side = order + 1;
    homogeneous.fill(0);
    for (let k = 0; k <= order; k++) {
        for (let l = 0; l <= order - k; l++) {
            for (let s = 0; s <= degreeV; s++) {
                const share = dersV[l * (degreeV + 1) + s]!;
                for (let c = 0; c < stride; c++) {
                    const at = (k * side + l) * stride + c;
                    homogeneous[at] = homogeneous[at]! + share * rows[k * width + s * stride + c]!;
                }
            }
        }
    }
    surfaceQuotient(homogeneous, order, stride, out);
    return out;
};
