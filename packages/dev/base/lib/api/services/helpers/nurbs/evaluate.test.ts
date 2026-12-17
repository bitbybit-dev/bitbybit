import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { basisScratch } from "./basis";
import { curveDerivativesInto, curveScratch, homogeneousDerivativesInto, surfaceDerivativesInto, surfaceScratch } from "./evaluate";
import { curveFormOf, surfaceFormOf } from "./forms";
import { curveArbitrary, curveRange, expectNear, oracleCurvePoint, oracleSurfacePoint, QUARTER_CIRCLE, RELATIVE, RUNS, SEED, sizeOf, spread, surfaceArbitrary, surfaceRanges } from "./__test__/nurbs-samples";
import type { CurveForm } from "./nurbs-types";

const pointOf = (form: CurveForm, t: number): number[] => [...curveDerivativesInto(form, t, curveScratch(form.degree, form.stride, 0), new Float64Array(form.stride - 1))];

describe("evaluating curves", () => {
    it("should keep every point of the rational quarter circle on the unit circle, its middle at 45 degrees", () => {
        // Arrange
        const form = curveFormOf(QUARTER_CIRCLE);

        // Act
        const radii = spread([0, 1]).map((t) => Math.hypot(...pointOf(form, t)));
        const middle = pointOf(form, 0.5);

        // Assert
        radii.forEach((radius) => expect(radius).toBeCloseTo(1, 14));
        expectNear(middle, [Math.SQRT1_2, Math.SQRT1_2, 0], 1e-15);
    });

    it("should agree with the Cox-de Boor sum of weighted control points for any clamped or unclamped curve", () => {
        // Act & Assert
        fc.assert(fc.property(fc.oneof(curveArbitrary({ periodic: false }), curveArbitrary({ periodic: false, clamped: false })), (curve) => {
            const form = curveFormOf(curve);
            const tolerance = RELATIVE * sizeOf(curve.poles);
            spread(curveRange(curve)).forEach((t) => expectNear(pointOf(form, t), oracleCurvePoint(curve, t), tolerance));
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should hold a parameter outside the domain at the nearer end", () => {
        // Arrange
        const form = curveFormOf(QUARTER_CIRCLE);

        // Act
        const before = pointOf(form, -3);
        const after = pointOf(form, 7);

        // Assert
        expectNear(before, [1, 0, 0], 1e-15);
        expectNear(after, [0, 1, 0], 1e-15);
    });

    it("should evaluate a planar curve written as two coordinates and a weight", () => {
        // Arrange
        const form: CurveForm = { degree: 2, knots: Float64Array.from([0, 0, 0, 1, 1, 1]), points: Float64Array.from([1, 0, 1, Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2, 0, 1, 1]), stride: 3 };

        // Act
        const derivatives = curveDerivativesInto(form, 0.5, curveScratch(2, 3, 1), new Float64Array(4));

        // Assert
        expectNear([...derivatives].slice(0, 2), [Math.SQRT1_2, Math.SQRT1_2], 1e-15);
        expect(derivatives[0]! * derivatives[2]! + derivatives[1]! * derivatives[3]!).toBeCloseTo(0, 14);
    });

    it("should write into the array it is given and return that array", () => {
        // Arrange
        const form = curveFormOf(QUARTER_CIRCLE);
        const out = new Float64Array(3);
        const scratch = curveScratch(2, form.stride, 0);

        // Act
        const first = curveDerivativesInto(form, 0, scratch, out);
        const second = curveDerivativesInto(form, 1, scratch, out);

        // Assert
        expect(first).toBe(out);
        expect(second).toBe(out);
        expectNear([...out], [0, 1, 0], 1e-15);
    });

    it("should combine the weighted control points without dividing by the weight", () => {
        // Arrange
        const form = curveFormOf(QUARTER_CIRCLE);

        // Act
        const combined = homogeneousDerivativesInto(form, 0.5, basisScratch(2, 0), new Float64Array(4));

        // Assert
        const weight = 0.25 + 0.5 * Math.SQRT1_2 + 0.25;
        expectNear([...combined], [0.25 + 0.5 * Math.SQRT1_2, 0.25 + 0.5 * Math.SQRT1_2, 0, weight], 1e-15);
    });
});

describe("evaluating surfaces", () => {
    it("should agree with the Cox-de Boor sum of weighted control points for any surface that does not close", () => {
        // Act & Assert
        fc.assert(fc.property(surfaceArbitrary({ periodicU: false, periodicV: false }), (surface) => {
            const form = surfaceFormOf(surface);
            const scratch = surfaceScratch(form.degreeU, form.degreeV, form.stride, 0);
            const out = new Float64Array(3);
            const tolerance = RELATIVE * sizeOf(surface.poles.flat());
            const [rangeU, rangeV] = surfaceRanges(surface);
            spread(rangeU, 6).forEach((u) => spread(rangeV, 6).forEach((v) => expectNear([...surfaceDerivativesInto(form, u, v, scratch, out)], oracleSurfacePoint(surface, u, v), tolerance)));
        }), { seed: SEED, numRuns: RUNS / 2 });
    });

    it("should give the bilinear patch through four corners and its constant twist", () => {
        // Arrange
        const form = surfaceFormOf({
            degreeU: 1,
            degreeV: 1,
            poles: [[[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 1]]],
            knotsU: [0, 1],
            multiplicitiesU: [2, 2],
            knotsV: [0, 1],
            multiplicitiesV: [2, 2],
        });

        // Act
        const out = surfaceDerivativesInto(form, 0.5, 0.25, surfaceScratch(1, 1, form.stride, 2), new Float64Array(9 * 3));

        // Assert
        expectNear([...out.subarray(0, 3)], [0.5, 0.25, 0.125], 1e-15);
        expectNear([...out.subarray(3, 6)], [0, 1, 0.5], 1e-15);
        expectNear([...out.subarray(9, 12)], [1, 0, 0.25], 1e-15);
        expectNear([...out.subarray(12, 15)], [0, 0, 1], 1e-15);
    });
});
