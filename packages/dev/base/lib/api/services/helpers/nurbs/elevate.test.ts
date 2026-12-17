import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { curveElevated, curvePointAt } from "./curve-operations";
import { elevatedCurve } from "./elevate";
import { curveFormOf } from "./forms";
import { distinctKnots } from "./knots";
import { surfaceElevated, surfacePointAt } from "./surface-operations";
import { curveRange, expectNear, RELATIVE, sizeOf, spread, surfaceRanges } from "./__test__/nurbs-samples";

type Curve = Inputs.Base.NurbsCurve;

const POLES: Inputs.Base.Point3[] = [[0, 0, 0], [1, 3, 1], [3, 4, -1], [5, 1, 2], [6, -2, 0], [8, 0, 3], [9, 3, -2], [11, 2, 1]];
const WEIGHTS = [1, 0.5, 2, 1.5, 0.75, 3, 1, 0.6];

const curveWithInnerKnots = (multiplicity: number, rational: boolean): Curve => {
    const count = 3 + 1 + 2 * multiplicity;
    return {
        degree: 3,
        poles: POLES.slice(0, count),
        ...(rational ? { weights: WEIGHTS.slice(0, count) } : {}),
        knots: [0, 1.25, 2.75, 4],
        multiplicities: [4, multiplicity, multiplicity, 4],
    };
};

const CASES = [1, 2].flatMap((multiplicity) => [1, 2].flatMap((elevation) => [false, true].map((rational) => ({ multiplicity, elevation, rational }))));

describe("raising the degree", () => {
    it("should give the textbook control points of a Bezier curve raised from degree 2 to 3", () => {
        // Arrange
        const form = curveFormOf({ degree: 2, poles: [[0, 0, 0], [3, 3, 0], [6, 0, 0]], knots: [0, 1], multiplicities: [3, 3] });

        // Act
        const elevated = elevatedCurve(form, 1);

        // Assert
        expect(elevated.degree).toBe(3);
        expect([...elevated.knots]).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
        expectNear([...elevated.points], [0, 0, 0, 1, 2, 2, 0, 1, 4, 2, 0, 1, 6, 0, 0, 1], 1e-15);
    });

    CASES.forEach(({ multiplicity, elevation, rational }) => {
        it(`should raise a ${rational ? "rational" : "polynomial"} cubic with inner knots repeated ${multiplicity} times by ${elevation}, each knot repeating ${elevation} more times and every point kept`, () => {
            // Arrange
            const curve = curveWithInnerKnots(multiplicity, rational);

            // Act
            const elevated = curveElevated(curve, curve.degree + elevation);

            // Assert
            const total = elevated.multiplicities.reduce((sum, value) => sum + value, 0);
            expect(elevated.degree).toBe(3 + elevation);
            expect(elevated.poles.length).toBe(total - elevated.degree - 1);
            expect(elevated.knots).toEqual(curve.knots);
            expect(elevated.multiplicities).toEqual(curve.multiplicities.map((value) => value + elevation));
            expect(elevated.weights !== undefined).toBe(rational);
            const tolerance = RELATIVE * sizeOf(curve.poles);
            spread(curveRange(curve), 48).forEach((t) => expectNear(curvePointAt(elevated, t), curvePointAt(curve, t), tolerance));
        });
    });

    it("should raise a surface along U only and along V only, each knot of that direction repeating once more and every point kept", () => {
        // Arrange
        const curve = curveWithInnerKnots(1, true);
        const surface: Inputs.Base.NurbsSurface = {
            degreeU: 3,
            degreeV: 2,
            poles: curve.poles.slice(0, 6).map((pole, i) => [0, 1, 2, 3].map((j) => [pole[0], pole[1] + j * 2, pole[2] + i * j * 0.25] as Inputs.Base.Point3)),
            weights: [0, 1, 2, 3, 4, 5].map((i) => [1, 0.5 + i * 0.1, 2, 0.8]),
            knotsU: [0, 1.25, 2.75, 4],
            multiplicitiesU: [4, 1, 1, 4],
            knotsV: [0, 0.4, 1],
            multiplicitiesV: [3, 1, 3],
        };

        // Act
        const alongU = surfaceElevated(surface, 4, 2);
        const alongV = surfaceElevated(surface, 3, 3);

        // Assert
        expect([alongU.degreeU, alongU.degreeV, alongV.degreeU, alongV.degreeV]).toEqual([4, 2, 3, 3]);
        expect(alongU.multiplicitiesU).toEqual([5, 2, 2, 5]);
        expect(alongU.multiplicitiesV).toEqual(surface.multiplicitiesV);
        expect(alongV.multiplicitiesV).toEqual([4, 2, 4]);
        expect([alongU.poles.length, alongU.poles[0]!.length, alongV.poles.length, alongV.poles[0]!.length]).toEqual([9, 4, 6, 6]);
        const tolerance = RELATIVE * sizeOf(surface.poles.flat());
        const [rangeU, rangeV] = surfaceRanges(surface);
        spread(rangeU, 12).forEach((u) => spread(rangeV, 12).forEach((v) => {
            expectNear(surfacePointAt(alongU, u, v), surfacePointAt(surface, u, v), tolerance);
            expectNear(surfacePointAt(alongV, u, v), surfacePointAt(surface, u, v), tolerance);
        }));
    });

    it("should clamp an unclamped curve before raising it", () => {
        // Arrange
        const curve: Curve = { degree: 2, poles: POLES.slice(0, 5), knots: [0, 1, 2, 3, 4, 5, 6, 7], multiplicities: [1, 1, 1, 1, 1, 1, 1, 1] };

        // Act
        const elevated = elevatedCurve(curveFormOf(curve), 1);

        // Assert
        expect(distinctKnots(elevated.knots)).toEqual({ knots: [2, 3, 4, 5], multiplicities: [4, 2, 2, 4] });
    });
});
