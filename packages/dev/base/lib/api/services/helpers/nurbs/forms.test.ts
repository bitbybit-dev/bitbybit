import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { elevatedCurve } from "./elevate";
import {
    alongU,
    appliedAlongU,
    appliedAlongV,
    checkedCurve,
    checkedDegree,
    checkedKnots,
    checkedPoleCount,
    checkedSurface,
    copiedCurve,
    copiedSurface,
    curveFormOf,
    curveOf,
    homogeneousPoints,
    projectedPoles,
    spanKnots,
    surfaceFormOf,
    givenOrUniformKnots,
    parameterOn,
    poleParameters,
    transposedSurface,
    uniformKnots,
    weightsOf,
} from "./forms";
import { refinedCurve } from "./refine";
import { expectNear, QUARTER_CIRCLE, RUNS, SEED, surfaceArbitrary } from "./__test__/nurbs-samples";
import type { CurveForm, SurfaceForm } from "./nurbs-types";

type Surface = Inputs.Base.NurbsSurface;

const SURFACE: Surface = {
    degreeU: 2,
    degreeV: 1,
    poles: [[[0, 0, 0], [0, 1, 1]], [[1, 0, 2], [1, 1, 3]], [[2, 0, 4], [2, 1, 5]]],
    weights: [[1, 2], [3, 4], [5, 6]],
    knotsU: [0, 1],
    multiplicitiesU: [3, 3],
    knotsV: [0, 1],
    multiplicitiesV: [2, 2],
};

const column = (form: SurfaceForm, j: number): CurveForm => {
    const points = new Float64Array(form.countU * form.stride);
    for (let i = 0; i < form.countU; i++) {
        points.set(form.points.subarray((i * form.countV + j) * form.stride, (i * form.countV + j + 1) * form.stride), i * form.stride);
    }
    return { degree: form.degreeU, knots: form.knotsU, points, stride: form.stride };
};

describe("homogeneous control points", () => {
    it("should weigh each control point and read the points and weights back", () => {
        // Act
        const points = homogeneousPoints(QUARTER_CIRCLE.poles, QUARTER_CIRCLE.weights);

        // Assert
        expect([...points]).toEqual([1, 0, 0, 1, Math.SQRT1_2, Math.SQRT1_2, 0, Math.SQRT1_2, 0, 1, 0, 1]);
        expect(projectedPoles(points, 4)).toEqual([[1, 0, 0], [1, 1, 0], [0, 1, 0]]);
        expect(weightsOf(points, 4)).toEqual(QUARTER_CIRCLE.weights);
    });

    it("should give back weights and the periodic flag only when the curve it is like has them", () => {
        // Arrange
        const plain = { ...QUARTER_CIRCLE, weights: undefined };

        // Act
        const rational = curveOf(curveFormOf(QUARTER_CIRCLE), QUARTER_CIRCLE);
        const polynomial = curveOf(curveFormOf(plain), plain);
        const flagged = curveOf(curveFormOf(QUARTER_CIRCLE), { ...QUARTER_CIRCLE, periodic: false });

        // Assert
        expect(rational).toEqual(QUARTER_CIRCLE);
        expect("weights" in polynomial).toBe(false);
        expect("periodic" in rational).toBe(false);
        expect(flagged.periodic).toBe(false);
    });

    it("should copy curves and surfaces down to every number", () => {
        // Act
        const curve = copiedCurve({ ...QUARTER_CIRCLE, periodic: false });
        const surface = copiedSurface({ ...SURFACE, periodicU: false, periodicV: false });

        // Assert
        expect(curve).toEqual({ ...QUARTER_CIRCLE, periodic: false });
        expect(curve.poles[0]).not.toBe(QUARTER_CIRCLE.poles[0]);
        expect(surface).toEqual({ ...SURFACE, periodicU: false, periodicV: false });
        expect(surface.weights![0]).not.toBe(SURFACE.weights![0]);
    });
});

describe("surfaces as rows of curves", () => {
    it("should give the same control points for an operation along U as for that operation on each column on its own", () => {
        // Act & Assert
        fc.assert(fc.property(surfaceArbitrary({ periodicU: false, periodicV: false }), (surface) => {
            const form = surfaceFormOf(surface);
            const first = form.knotsU[form.degreeU]!;
            const last = form.knotsU[form.knotsU.length - form.degreeU - 1]!;
            const operations = [(curve: CurveForm): CurveForm => refinedCurve(curve, [first + (last - first) * 0.3, first + (last - first) * 0.6]), (curve: CurveForm): CurveForm => elevatedCurve(curve, 1)];
            operations.forEach((operation) => {
                const whole = appliedAlongU(form, operation);
                for (let j = 0; j < form.countV; j++) {
                    expect(column(whole, j).points).toEqual(operation(column(form, j)).points);
                }
            });
        }), { seed: SEED, numRuns: RUNS / 2 });
    });

    it("should read a surface along U as one curve whose points are whole rows, without copying them", () => {
        // Arrange
        const form = surfaceFormOf(SURFACE);

        // Act
        const rows = alongU(form);

        // Assert
        expect(rows.points).toBe(form.points);
        expect(rows.stride).toBe(2 * 4);
        expect(rows.degree).toBe(2);
    });

    it("should transpose a surface twice back to itself, and apply an operation along V through the transpose", () => {
        // Arrange
        const form = surfaceFormOf(SURFACE);

        // Act
        const twice = transposedSurface(transposedSurface(form));
        const alongV = appliedAlongV(form, (curve) => elevatedCurve(curve, 1));

        // Assert
        expect(twice).toEqual(form);
        expect([alongV.countU, alongV.countV, alongV.degreeV]).toEqual([3, 3, 2]);
    });
});

describe("knots spaced evenly and the knots of the domain", () => {
    it("should space knots one apart, clamped unless periodic", () => {
        // Act
        const clamped = uniformKnots(5, 3, false);
        const periodic = uniformKnots(4, 2, true);

        // Assert
        expect(clamped).toEqual({ knots: [0, 1, 2], multiplicities: [4, 1, 4] });
        expect(periodic).toEqual({ knots: [0, 1, 2, 3, 4], multiplicities: [1, 1, 1, 1, 1] });
    });

    it("should give the distinct knots inside the domain", () => {
        // Act
        const unclamped = spanKnots(2, [0, 1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1, 1], false);
        const periodic = spanKnots(2, [0, 1, 3], [2, 2, 2], true);

        // Assert
        expect(unclamped).toEqual([2, 3, 4]);
        expect(periodic).toEqual([0, 1, 3]);
    });

    it("should give each control point the average of the knots it spans, wrapped into the range of a periodic direction", () => {
        // Act
        const clamped = poleParameters(3, [0, 1, 2], [4, 1, 4], 5, false);
        const periodic = poleParameters(3, [0, 1, 2, 3, 4], [1, 1, 1, 1, 1], 4, true);
        const doubled = poleParameters(2, [0, 1, 3], [2, 2, 2], 4, true);

        // Assert
        expectNear(clamped, [0, 1 / 3, 1, 5 / 3, 2], 1e-15);
        expect(periodic).toEqual([3, 0, 1, 2]);
        expect(doubled).toEqual([0, 0.5, 1, 2]);
    });

    it("should hold each control point's parameter inside the range of an unclamped direction", () => {
        // Act
        const unclamped = poleParameters(3, [0, 1, 2, 3, 4, 5, 6, 7, 8], [1, 1, 1, 1, 1, 1, 1, 1, 1], 5, false);

        // Assert
        expect(unclamped).toEqual([3, 3, 4, 5, 5]);
    });
});

describe("checking curves and surfaces", () => {
    it("should refuse what is not a curve, control points that are not three finite numbers, and weights that do not fit", () => {
        // Act & Assert
        expect(() => checkedCurve(JSON.parse("null"), "curve.")).toThrow(new InputError("`curve` is not a NURBS curve.", "curve"));
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, poles: [[0, 0, 0], [1, 1]] as Inputs.Base.Point3[] }, "curve.")).toThrow("`curve.poles` holds 2 control points; it needs at least 3, the degree plus one.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, poles: JSON.parse("\"no\"") }, "curve.")).toThrow("`curve.poles` holds 0 control points");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, poles: [[0, 0, 0], [1, Number.NaN, 0], [2, 0, 0]] }, "curve.")).toThrow("`curve.poles` holds something other than a point at position 1; each is three finite numbers.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, weights: [1, 2] }, "curve.")).toThrow("`curve.weights` must hold one weight per control point, 3.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, weights: JSON.parse("\"no\"") }, "curve.")).toThrow("`curve.weights` must hold one weight per control point, 3.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, weights: [1, 0, 1] }, "curve.")).toThrow("`curve.weights` must hold weights above zero.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, weights: [1, Number.POSITIVE_INFINITY, 1] }, "curve.")).toThrow("`curve.weights[1]` is Infinity; a weight is a finite number above 0.");
        expect(() => checkedCurve({ ...QUARTER_CIRCLE, degree: 1, poles: [[0, 0, 0]] }, "")).toThrow("`poles` holds 1 control point; it needs at least 2, the degree plus one.");
        expect(() => checkedCurve(QUARTER_CIRCLE, "curve.")).not.toThrow();
    });

    it("should refuse what is not a surface, rows of different lengths, too few rows, and weights that do not fit the net", () => {
        // Act & Assert
        expect(() => checkedSurface(JSON.parse("null"), "surface.")).toThrow("`surface` is not a NURBS surface.");
        expect(() => checkedSurface({ ...SURFACE, poles: SURFACE.poles.slice(0, 2) }, "surface.")).toThrow("`surface.poles` holds 2 rows along U; it needs at least 3, the degree along U plus one.");
        expect(() => checkedSurface({ ...SURFACE, degreeU: 1, poles: [SURFACE.poles[0]!] }, "")).toThrow("`poles` holds 1 row along U; it needs at least 2, the degree along U plus one.");
        expect(() => checkedSurface({ ...SURFACE, poles: JSON.parse("7") }, "surface.")).toThrow("`surface.poles` holds 0 rows along U");
        expect(() => checkedSurface({ ...SURFACE, poles: [SURFACE.poles[0]!, [[1, 0, 2]], SURFACE.poles[2]!] }, "surface.")).toThrow("`surface.poles[1]` holds 1 point where the first row holds 2; every row holds the same number.");
        expect(() => checkedSurface({ ...SURFACE, poles: JSON.parse("[7, 8, 9]") }, "surface.")).toThrow("`surface.poles[0]` holds 0 control points");
        expect(() => checkedSurface({ ...SURFACE, weights: [[1, 2]] }, "surface.")).toThrow("`surface.weights` holds 1 row for 3 rows of control points; it needs one per row.");
        expect(() => checkedSurface({ ...SURFACE, weights: JSON.parse("\"no\"") }, "surface.")).toThrow("`surface.weights` holds 0 rows");
        expect(() => checkedSurface({ ...SURFACE, weights: [[1, 2], [3], [5, 6]] }, "surface.")).toThrow("`surface.weights[1]` must hold one weight per control point, 2.");
        expect(() => checkedSurface({ ...SURFACE, knotsV: [0, 0.5, 1], multiplicitiesV: [2, 1, 2] }, "surface.")).toThrow("`surface.multiplicitiesV` must add up to 4, the 2 control points plus the degree plus one, not 5.");
        expect(() => checkedSurface(SURFACE, "surface.")).not.toThrow();
    });
});

describe("checking numbers and knots", () => {
    const NAMES: [string, string, string] = ["knots", "multiplicities", "knots"];

    it("should refuse a degree or a count that is not a whole number in its range, naming the value", () => {
        // Act & Assert
        expect(() => checkedDegree(0, "degree", "degree")).toThrow(expect.objectContaining({ property: "degree", message: "`degree` must be a whole number from 1 to 25; it is 0." }));
        expect(() => checkedDegree(2.5, "degreeU", "surface")).toThrow(expect.objectContaining({ property: "surface", message: "`degreeU` must be a whole number from 1 to 25; it is 2.5." }));
        expect(() => checkedDegree(3, "degree", "degree")).not.toThrow();
    });

    it("should read a pole count left out as none, and refuse one below two", () => {
        // Act
        const counts = [checkedPoleCount(undefined, "poleCount"), checkedPoleCount(7, "poleCount")];

        // Assert
        expect(counts).toEqual([0, 7]);
        expect(() => checkedPoleCount(1, "poleCount")).toThrow("`poleCount` must be a whole number from 2 to 1000000; it is 1.");
    });

    it("should refuse knots that are too few or not finite before the shared knot rules", () => {
        // Act & Assert
        expect(() => checkedKnots(2, 3, [0], [3], false, NAMES)).toThrow("`knots` holds 1 knot; it needs at least two.");
        expect(() => checkedKnots(2, 3, JSON.parse("null"), [3], false, NAMES)).toThrow("`knots` holds 0 knots; it needs at least two.");
        expect(() => checkedKnots(2, 3, [0, Number.NaN], [3, 3], false, NAMES)).toThrow("`knots[1]` is not a finite number.");
    });

    it("should refuse knots by the shared knot rules, naming the list at fault", () => {
        // Act & Assert
        expect(() => checkedKnots(2, 3, [0, 1], [3], false, NAMES)).toThrow(new InputError("`multiplicities` must hold one multiplicity per knot, 2.", "knots"));
        expect(() => checkedKnots(2, 3, [0, 1], [3, 2.5], false, NAMES)).toThrow("`multiplicities` must be a list of whole numbers, one per knot: from 1 to 3 at the ends and at most 2 between them.");
        expect(() => checkedKnots(2, 3, [1, 1], [3, 3], false, NAMES)).toThrow("`knots` must rise from one knot to the next.");
        expect(() => checkedKnots(2, 4, [0, 1], [3, 3], false, NAMES)).toThrow("`multiplicities` must add up to 7, the 4 control points plus the degree plus one, not 6.");
        expect(() => checkedKnots(2, 4, [0, 1, 2], [1, 1, 1], true, NAMES)).toThrow("`multiplicities` must add up to 4 without the last, the 4 control points of a periodic curve or surface, not 2.");
        expect(() => checkedKnots(2, 3, [0, 1], [3, 3], false, NAMES)).not.toThrow();
        expect(() => checkedKnots(2, 4, [0, 1, 2, 3, 4], [1, 1, 1, 1, 1], true, NAMES)).not.toThrow();
    });

    it("should refuse rising knots too close to tell apart, which the operations would treat as one", () => {
        // Act & Assert
        expect(() => checkedKnots(2, 4, [0, 1e-13, 1], [3, 1, 3], false, NAMES)).toThrow(new InputError("`knots[1]` is 1e-13, too close to the knot before it, 0, to tell them apart; give one knot that repeats instead.", "knots"));
        expect(() => checkedKnots(2, 4, [0, 1e-9, 1], [3, 1, 3], false, NAMES)).not.toThrow();
    });

    it("should take the knots given, or space them evenly when both are left out, and refuse one without the other", () => {
        // Act
        const given = givenOrUniformKnots([0, 2], [2, 2], [2, 1, false], ["knots", "multiplicities"]);
        const spaced = givenOrUniformKnots(undefined, undefined, [3, 1, false], ["knots", "multiplicities"]);

        // Assert
        expect(given).toEqual({ knots: [0, 2], multiplicities: [2, 2] });
        expect(spaced).toEqual(uniformKnots(3, 1, false));
        expect(() => givenOrUniformKnots([0, 1], undefined, [2, 1, false], ["knotsU", "multiplicitiesU"])).toThrow(new InputError("`knotsU` and `multiplicitiesU` come together: give both, or leave both out for knots spaced evenly.", "multiplicitiesU"));
    });

    it("should wrap a parameter into a periodic curve's knots and pass any other through", () => {
        // Act
        const placed = [parameterOn(5, [0, 4], true), parameterOn(-1, [0, 4], true), parameterOn(4, [0, 4], true), parameterOn(5, [0, 4], false)];

        // Assert
        expect(placed).toEqual([1, 3, 0, 5]);
    });
});
