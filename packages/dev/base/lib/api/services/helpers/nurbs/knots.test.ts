import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
    distinctKnots,
    evenlyPlacedKnots,
    fullKnots,
    heldInDomain,
    knotAverages,
    knotDomain,
    knotScale,
    multiplicityOf,
    sameKnot,
    snappedKnots,
    spanOf,
    spanSteps,
} from "./knots";
import { RUNS, SEED } from "./__test__/nurbs-samples";

const BOOK_KNOTS = [0, 0, 0, 1, 2, 3, 4, 4, 5, 5, 5];

describe("full and distinct knots", () => {
    it("should repeat each knot by its multiplicity and group the full knots back into the same knots", () => {
        // Act
        const full = fullKnots([0, 1, 2.5], [3, 1, 3]);
        const grouped = distinctKnots(full);

        // Assert
        expect([...full]).toEqual([0, 0, 0, 1, 2.5, 2.5, 2.5]);
        expect(grouped).toEqual({ knots: [0, 1, 2.5], multiplicities: [3, 1, 3] });
    });

    it("should leave out a knot whose multiplicity is missing, zero or negative", () => {
        // Act
        const full = fullKnots([0, 1, 2], [2, 0, -1]);

        // Assert
        expect([...full]).toEqual([0, 0]);
    });

    it("should group knots closer than the knot tolerance relative to the knot vector's size, and keep the first value", () => {
        // Act
        const near = distinctKnots([0, 1, 1 + 1e-14, 2]);
        const apart = distinctKnots([0, 1, 1 + 1e-9, 2]);

        // Assert
        expect(near).toEqual({ knots: [0, 1, 2], multiplicities: [1, 2, 1] });
        expect(apart.knots).toHaveLength(4);
    });

    it("should group only the knots between two indexes when asked to", () => {
        // Act
        const grouped = distinctKnots(BOOK_KNOTS, 2, 9);

        // Assert
        expect(grouped).toEqual({ knots: [0, 1, 2, 3, 4, 5], multiplicities: [1, 1, 1, 1, 2, 1] });
    });

    it("should measure a knot vector's size by its largest end or its length, and by one when all are zero", () => {
        // Act
        const sizes = [knotScale([-4, 1]), knotScale([1, 3]), knotScale([0, 0]), knotScale([])];

        // Assert
        expect(sizes).toEqual([5, 3, 1, 1]);
    });

    it("should average the degree knots after each control point's first knot", () => {
        // Act
        const averages = knotAverages(2, BOOK_KNOTS, 8);

        // Assert
        expect(averages).toEqual([0, 0.5, 1.5, 2.5, 3.5, 4, 4.5, 5]);
    });
});

describe("spans and domains", () => {
    it("should find the span of the NURBS Book's example at u = 5/2, and the last span that is not empty at the end", () => {
        // Act
        const spans = [spanOf(2, BOOK_KNOTS, 2.5), spanOf(2, BOOK_KNOTS, 5), spanOf(2, BOOK_KNOTS, 4), spanOf(2, BOOK_KNOTS, 0), spanOf(2, BOOK_KNOTS, -1), spanOf(2, BOOK_KNOTS, 7)];

        // Assert
        expect(spans).toEqual([4, 7, 7, 2, 2, 7]);
    });

    it("should give the domain the degree leaves at each end", () => {
        // Act
        const domain = knotDomain(2, BOOK_KNOTS);

        // Assert
        expect(domain).toEqual([0, 5]);
    });

    it("should hold a parameter inside the domain, the nearer end for one outside it", () => {
        // Act
        const held = [-1, 0, 2.5, 5, 7].map((t) => heldInDomain(t, 2, BOOK_KNOTS));

        // Assert
        expect(held).toEqual([0, 0, 2.5, 5, 5]);
    });

    it("should step evenly through each span by the number of pieces asked for it, from the step asked for", () => {
        // Act
        const all = spanSteps([0, 1, 3], (span) => (span === 0 ? 2 : 4));
        const inner = spanSteps([0, 1, 3], () => 2, 1);

        // Assert
        expect(all).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
        expect(inner).toEqual([0.5, 2]);
    });

    it("should count knots within the knot tolerance and tell apart knots beyond it", () => {
        // Arrange
        const scale = knotScale(BOOK_KNOTS);

        // Act
        const count = multiplicityOf(BOOK_KNOTS, 4 + 1e-13, scale);
        const near = sameKnot(3, 3 - 1e-13, scale);
        const same = sameKnot(1, 1 + 1e-11, 1);

        // Assert
        expect(count).toBe(2);
        expect(near).toBe(true);
        expect(same).toBe(false);
    });

    it("should move each knot within the tolerance of a reference knot onto it and leave the others", () => {
        // Arrange
        const knots = Float64Array.from([0, 1 + 1e-14, 1.5, 3 - 1e-14, 4]);

        // Act
        const snapped = snappedKnots(knots, [0, 1, 3], 4);

        // Assert
        expect([...snapped]).toEqual([0, 1, 1.5, 3, 4]);
    });
});

describe("evenly placed knots", () => {
    it("should place the new knots evenly inside the existing spans, the widest spans first", () => {
        // Act
        const one = evenlyPlacedKnots([0, 1, 3], 1);
        const two = evenlyPlacedKnots([0, 1, 3], 2);
        const three = evenlyPlacedKnots([0, 1, 3], 3);
        const uniform = evenlyPlacedKnots([0, 1, 2, 3], 3);
        const none = evenlyPlacedKnots([0, 1, 3], 0);

        // Assert
        expect(one).toEqual([2]);
        expect(two).toEqual([0.5, 2]);
        expect(three).toEqual([0.5, 1 + 2 / 3, 1 + 4 / 3]);
        expect(uniform).toEqual([0.5, 1.5, 2.5]);
        expect(none).toEqual([]);
    });

    it("should cut, knot by knot, the span whose pieces are widest, the earlier span on a tie", () => {
        // Arrange
        const cutsOneByOne = (knots: number[], count: number): number[] => {
            const cuts = knots.slice(1).map(() => 0);
            for (let added = 0; added < count; added++) {
                const pieces = cuts.map((cut, span) => (knots[span + 1]! - knots[span]!) / (cut + 1));
                const widest = pieces.indexOf(Math.max(...pieces));
                cuts[widest] = cuts[widest]! + 1;
            }
            return cuts.flatMap((cut, span) => Array.from({ length: cut }, (_, at) => knots[span]! + ((knots[span + 1]! - knots[span]!) * (at + 1)) / (cut + 1)));
        };
        const layout = fc.record({
            widths: fc.array(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 12 }),
            count: fc.integer({ min: 0, max: 40 }),
        });

        // Act & Assert
        fc.assert(
            fc.property(layout, ({ widths, count }) => {
                const knots = widths.reduce((placed, width) => [...placed, placed[placed.length - 1]! + width / 4], [0]);
                expect(evenlyPlacedKnots(knots, count)).toEqual(cutsOneByOne(knots, count));
            }),
            { seed: SEED, numRuns: RUNS },
        );
    });

    it("should place a hundred thousand knots in a hundred thousand spans under a ceiling only a slower kind of algorithm would cross", () => {
        // Arrange
        const knots = Array.from({ length: 100_001 }, (_, at) => at + (at % 7) / 10);
        const started = performance.now();

        // Act
        const placed = evenlyPlacedKnots(knots, 100_000);

        // Assert
        expect(performance.now() - started).toBeLessThan(5000);
        expect(placed).toHaveLength(100_000);
    });
});
