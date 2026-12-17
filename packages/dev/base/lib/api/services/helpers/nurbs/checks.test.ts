import { describe, expect, it } from "vitest";
import { degreeIssue, knotVectorIssue, weightsIssue } from "./checks";
import type { KnotVector } from "./nurbs-types";

const CLAMPED: KnotVector = { degree: 2, poleCount: 3, knots: [0, 1], multiplicities: [3, 3], periodic: false };
const PERIODIC: KnotVector = { degree: 2, poleCount: 4, knots: [0, 1, 2, 3, 4], multiplicities: [1, 1, 1, 1, 1], periodic: true };

describe("degrees", () => {
    it("should hold a degree to the whole numbers from 1 to 25", () => {
        // Act
        const issues = [0, 1, 25, 26, 2.5, undefined].map((degree) => degreeIssue(degree));

        // Assert
        expect(issues).toEqual([
            "must be a whole number from 1 to 25",
            undefined,
            undefined,
            "must be a whole number from 1 to 25",
            "must be a whole number from 1 to 25",
            "must be a whole number from 1 to 25",
        ]);
    });
});

describe("knot vectors", () => {
    it("should accept clamped and periodic knots that fit their control points", () => {
        // Act
        const issues = [knotVectorIssue(CLAMPED), knotVectorIssue(PERIODIC)];

        // Assert
        expect(issues).toEqual([undefined, undefined]);
    });

    it("should name the multiplicities first when they are not whole, repeat a knot too often or are too many", () => {
        // Act
        const issues = [
            knotVectorIssue({ ...CLAMPED, multiplicities: [3, 2.5] }),
            knotVectorIssue({ ...CLAMPED, multiplicities: [4, 3] }),
            knotVectorIssue({ ...CLAMPED, poleCount: 4, knots: [0, 1, 2], multiplicities: [3, 3, 3] }),
            knotVectorIssue({ ...CLAMPED, multiplicities: null, knots: [Number.NaN] }),
            knotVectorIssue({ ...CLAMPED, mostKnots: 1 }),
        ];

        // Assert
        const repeats = { property: "multiplicities", message: "must be a list of whole numbers, one per knot: from 1 to 3 at the ends and at most 2 between them" };
        expect(issues).toEqual([repeats, repeats, repeats, repeats, repeats]);
    });

    it("should stop after the multiplicities when there are no knots to read", () => {
        // Act
        const issue = knotVectorIssue({ ...CLAMPED, knots: undefined, multiplicities: [1] });

        // Assert
        expect(issue).toBeUndefined();
    });

    it("should name one multiplicity per knot, then knots that do not rise, then a total that does not fit", () => {
        // Act
        const issues = [
            knotVectorIssue({ ...CLAMPED, multiplicities: [3] }),
            knotVectorIssue({ ...CLAMPED, knots: [1, 1] }),
            knotVectorIssue({ ...CLAMPED, knots: [1, 0] }),
            knotVectorIssue({ ...CLAMPED, poleCount: 4 }),
        ];

        // Assert
        expect(issues).toEqual([
            { property: "multiplicities", message: "must hold one multiplicity per knot, 2" },
            { property: "knots", message: "must rise from one knot to the next" },
            { property: "knots", message: "must rise from one knot to the next" },
            { property: "multiplicities", message: "must add up to 7, the 4 control points plus the degree plus one, not 6" },
        ]);
    });

    it("should accept knots closer than the knot tolerance as long as they rise", () => {
        // Act
        const issue = knotVectorIssue({ ...CLAMPED, poleCount: 4, knots: [0, 1e-13, 1], multiplicities: [3, 1, 3] });

        // Assert
        expect(issue).toBeUndefined();
    });

    it("should hold periodic knots to repeats up to the degree, equal ends and a total without the last", () => {
        // Act
        const issues = [
            knotVectorIssue({ ...PERIODIC, knots: [0, 1, 2], multiplicities: [1, 3, 1] }),
            knotVectorIssue({ ...PERIODIC, poleCount: 3, knots: [0, 1, 2], multiplicities: [1, 2, 2] }),
            knotVectorIssue({ ...PERIODIC, knots: [0, 1, 2], multiplicities: [1, 1, 1] }),
        ];

        // Assert
        expect(issues).toEqual([
            { property: "multiplicities", message: "must be a list of whole numbers, one per knot, each from 1 to 2" },
            { property: "multiplicities", message: "must repeat the first and the last knot equally, as a periodic curve or surface does, not 1 and 2 times" },
            { property: "multiplicities", message: "must add up to 4 without the last, the 4 control points of a periodic curve or surface, not 2" },
        ]);
    });
});

describe("weights", () => {
    it("should name weights that are not one per control point or not above zero", () => {
        // Act
        const issues = [weightsIssue([1, 2], 3), weightsIssue([1, 0, 2], 3), weightsIssue(Float64Array.from([1, Number.NaN, 2]), 3), weightsIssue([1, 0.5, 2], 3)];

        // Assert
        expect(issues).toEqual(["must hold one weight per control point, 3", "must hold weights above zero", "must hold weights above zero", undefined]);
    });

    it("should name weights farther apart than the ratio a curve or surface can carry", () => {
        // Act
        const issues = [weightsIssue([1e-13, 1, 0.5], 3), weightsIssue([1e-11, 1, 2], 3), weightsIssue([1e-200, 1], 2)];

        // Assert
        expect(issues).toEqual(["must hold weights within a ratio of 1000000000000 of one another", undefined, "must hold weights within a ratio of 1000000000000 of one another"]);
    });
});
