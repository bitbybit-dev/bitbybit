import { describe, expect, it } from "vitest";
import { bezierSegments } from "./decompose";
import { curveDerivativesInto, curveScratch } from "./evaluate";
import { curveFormOf } from "./forms";
import { expectNear, spread } from "./__test__/nurbs-samples";
import type { CurveForm } from "./nurbs-types";

const pointOf = (form: CurveForm, t: number): number[] => [...curveDerivativesInto(form, t, curveScratch(form.degree, form.stride, 0), new Float64Array(form.stride - 1))];

describe("splitting into Bezier pieces", () => {
    it("should give one Bezier piece per knot span, each joining the next and following the curve over its span", () => {
        // Arrange
        const form = curveFormOf({
            degree: 3,
            poles: [[0, 0, 0], [1, 2, 0], [3, 3, 1], [4, 1, 0], [6, 0, 2], [7, 2, 0]],
            weights: [1, 2, 0.5, 1, 1.5, 1],
            knots: [0, 1, 2.5, 4],
            multiplicities: [4, 1, 1, 4],
        });

        // Act
        const segments = bezierSegments(form);

        // Assert
        expect(segments.map(({ start, end }) => [start, end])).toEqual([[0, 1], [1, 2.5], [2.5, 4]]);
        segments.forEach(({ form: piece, start, end }) => {
            expect([...piece.knots]).toEqual([start, start, start, start, end, end, end, end]);
            expect(piece.points.length).toBe(4 * 4);
            spread([start, end], 8).forEach((t) => expectNear(pointOf(piece, t), pointOf(form, t), 1e-13));
        });
        segments.slice(1).forEach(({ form: piece }, at) => expectNear([...piece.points.subarray(0, 4)], [...segments[at]!.form.points.subarray(12, 16)], 1e-14));
    });

    it("should follow each span of a curve broken at an inner knot repeated once more than the degree", () => {
        // Arrange
        const form: CurveForm = {
            degree: 2,
            knots: Float64Array.from([0, 0, 0, 1, 1, 1, 2, 3, 3, 3]),
            points: Float64Array.from([0, 0, 1, 1, 2, 1, 2, 0, 1, 5, 5, 1, 6, 7, 1, 7, 5, 1, 9, 9, 1]),
            stride: 3,
        };

        // Act
        const segments = bezierSegments(form);

        // Assert
        expect(segments.map(({ start, end }) => [start, end])).toEqual([[0, 1], [1, 2], [2, 3]]);
        expect([...segments[0]!.form.points]).toEqual([0, 0, 1, 1, 2, 1, 2, 0, 1]);
        expect([...segments[1]!.form.points.subarray(0, 6)]).toEqual([5, 5, 1, 6, 7, 1]);
        expect([...segments[2]!.form.points.subarray(3)]).toEqual([7, 5, 1, 9, 9, 1]);
    });

    it("should split only the domain of an unclamped curve", () => {
        // Arrange
        const form: CurveForm = { degree: 2, knots: Float64Array.from([0, 1, 2, 3, 4, 5, 6]), points: Float64Array.from([0, 0, 1, 1, 2, 1, 3, 0, 1, 4, 2, 1]), stride: 3 };

        // Act
        const segments = bezierSegments(form);

        // Assert
        expect(segments.map(({ start, end }) => [start, end])).toEqual([[2, 3], [3, 4]]);
    });
});
