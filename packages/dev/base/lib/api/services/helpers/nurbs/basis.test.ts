import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { basisDerivatives, basisScratch, heldRows } from "./basis";
import { fullKnots, spanOf } from "./knots";
import { coxDeBoor, expectNear, layoutArbitrary, RUNS, SEED } from "./__test__/nurbs-samples";

const BOOK_KNOTS = [0, 0, 0, 1, 2, 3, 4, 4, 5, 5, 5];

describe("basis functions and their derivatives", () => {
    it("should give the NURBS Book's values and derivatives of the quadratic basis at u = 5/2", () => {
        // Act
        const ders = basisDerivatives(BOOK_KNOTS, 4, 2.5, basisScratch(2, 2));

        // Assert
        expectNear([...ders], [1 / 8, 6 / 8, 1 / 8, -1 / 2, 0, 1 / 2, 1, -2, 1], 1e-15);
    });

    it("should agree with the Cox-de Boor recursion and add up to one at any parameter of any knot vector", () => {
        // Act & Assert
        fc.assert(fc.property(fc.integer({ min: 1, max: 5 }).chain((degree) => layoutArbitrary(degree, false, false)), fc.double({ min: 0, max: 1, noNaN: true }), (layout, share) => {
            const knots = [...fullKnots(layout.knots, layout.multiplicities)];
            const { degree } = layout;
            const first = knots[degree]!;
            const last = knots[knots.length - degree - 1]!;
            const t = first + (last - first) * share;
            const span = spanOf(degree, knots, t);
            const values = [...basisDerivatives(knots, span, t, basisScratch(degree, 0))];
            const expected = values.map((_, j) => coxDeBoor(knots, span - degree + j, degree, t, last));
            expectNear(values, expected, 1e-13);
            expect(values.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 13);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should give zero for every derivative above the degree", () => {
        // Act
        const ders = basisDerivatives([0, 0, 1, 1], 1, 0.25, basisScratch(1, 3));

        // Assert
        expect([...ders]).toEqual([0.75, 0.25, -1, 1, 0, 0, 0, 0]);
    });
});

describe("rows held at a side", () => {
    it("should hold one row for the position, two for the tangent and three for the curvature at a clamped end", () => {
        // Arrange
        const knots = Float64Array.from([0, 0, 0, 0, 1, 2, 3, 3, 3, 3]);

        // Act
        const rows = [0, 1, 2, 3].map((order) => heldRows(3, knots, order));

        // Assert
        expect(rows).toEqual([1, 2, 3, 4]);
    });

    it("should hold every row the start of an unclamped curve depends on", () => {
        // Arrange
        const knots = Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7]);

        // Act
        const rows = [0, 1, 2].map((order) => heldRows(2, knots, order));

        // Assert
        expect(rows).toEqual([2, 2, 3]);
    });
});
