import { describe, expect, it } from "vitest";
import { curveDerivativesInto, curveScratch } from "./evaluate";
import { clampedCurve, refinedCurve, reversedCurve, reversedKnots } from "./refine";
import { expectNear, spread } from "./__test__/nurbs-samples";
import type { CurveForm } from "./nurbs-types";

const BOOK_POLES = [[0, 0], [1, 2], [3, 3], [4, 1], [6, 0], [7, 2], [8, 4], [10, 3]];
const bookCurve = (): CurveForm => ({
    degree: 3,
    knots: Float64Array.from([0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 5, 5]),
    points: Float64Array.from(BOOK_POLES.flatMap(([x, y]) => [x!, y!, 1])),
    stride: 3,
});

const pointOf = (form: CurveForm, t: number): number[] => [...curveDerivativesInto(form, t, curveScratch(form.degree, form.stride, 0), new Float64Array(form.stride - 1))];

const blend = (share: number, a: number[], b: number[]): number[] => a.map((value, axis) => share * value + (1 - share) * b[axis]!);

describe("inserting knots", () => {
    it("should give the NURBS Book's control points for one knot inserted at u = 5/2 into the cubic on 0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 5, 5", () => {
        // Act
        const refined = refinedCurve(bookCurve(), [2.5]);

        // Assert
        const expected = [
            BOOK_POLES[0]!, BOOK_POLES[1]!, BOOK_POLES[2]!,
            blend(5 / 6, BOOK_POLES[3]!, BOOK_POLES[2]!),
            blend(1 / 2, BOOK_POLES[4]!, BOOK_POLES[3]!),
            blend(1 / 6, BOOK_POLES[5]!, BOOK_POLES[4]!),
            BOOK_POLES[5]!, BOOK_POLES[6]!, BOOK_POLES[7]!,
        ];
        expect([...refined.knots]).toEqual([0, 0, 0, 0, 1, 2, 2.5, 3, 4, 5, 5, 5, 5]);
        expectNear([...refined.points], expected.flatMap(([x, y]) => [x!, y!, 1]), 1e-14);
    });

    it("should insert several knots at once, an existing one among them, and keep the curve", () => {
        // Arrange
        const form = bookCurve();

        // Act
        const refined = refinedCurve(form, [4.5, 0.5, 2, 2 + 1e-14]);

        // Assert
        expect([...refined.knots]).toEqual([0, 0, 0, 0, 0.5, 1, 2, 2, 2, 3, 4, 4.5, 5, 5, 5, 5]);
        spread([0, 5]).forEach((t) => expectNear(pointOf(refined, t), pointOf(form, t), 1e-13));
    });

    it("should keep a weighted curve on unclamped knots when a knot is inserted, once, up to the degree or beside equal ones", () => {
        // Arrange
        const wavy: CurveForm = {
            degree: 3,
            knots: Float64Array.from([0, 0.5, 1, 2, 3, 3, 4, 5, 6, 7]),
            points: Float64Array.from([0, 0, 1, 1, 3, 0.5, 10, -6, 2, 8, 4, 1, 33, 0, 3, 14, 5, 1]),
            stride: 3,
        };

        // Act
        const once = refinedCurve(wavy, [2.5]);
        const thrice = refinedCurve(wavy, [3.5, 3.5, 3.5]);
        const atExisting = refinedCurve(wavy, [3]);
        const atEnds = refinedCurve(wavy, [2, 2, 4, 4]);

        // Assert
        expect([...once.knots]).toEqual([0, 0.5, 1, 2, 2.5, 3, 3, 4, 5, 6, 7]);
        expect([...atEnds.knots]).toEqual([0, 0.5, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5, 6, 7]);
        for (const refined of [once, thrice, atExisting, atEnds]) {
            expect(refined.points).toHaveLength((refined.knots.length - 4) * 3);
            spread([2, 4]).forEach((t) => expectNear(pointOf(refined, t), pointOf(wavy, t), 1e-13));
        }
    });

    it("should copy the curve when there is nothing to insert", () => {
        // Arrange
        const form = bookCurve();

        // Act
        const refined = refinedCurve(form, []);

        // Assert
        expect(refined.points).not.toBe(form.points);
        expect([...refined.points]).toEqual([...form.points]);
    });
});

describe("reversing and clamping", () => {
    it("should mirror the knots inside the domain and run the control points backwards", () => {
        // Arrange
        const form = bookCurve();

        // Act
        const reversed = reversedCurve(form);

        // Assert
        expect([...reversedKnots(3, form.knots)]).toEqual([0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 5, 5]);
        spread([0, 5]).forEach((t) => expectNear(pointOf(reversed, 5 - t), pointOf(form, t), 1e-13));
    });

    it("should clamp an unclamped curve at both ends without changing it and keep its inner knots exactly", () => {
        // Arrange
        const form: CurveForm = { degree: 2, knots: Float64Array.from([0, 1, 2, 3, 4, 5, 6]), points: Float64Array.from([0, 0, 1, 1, 2, 1, 3, 0, 1, 4, 2, 1]), stride: 3 };

        // Act
        const clamped = clampedCurve(form);

        // Assert
        expect([...clamped.knots]).toEqual([2, 2, 2, 3, 4, 4, 4]);
        expect(clamped.points.length / clamped.stride).toBe(4);
        spread([2, 4]).forEach((t) => expectNear(pointOf(clamped, t), pointOf(form, t), 1e-14));
    });
});
