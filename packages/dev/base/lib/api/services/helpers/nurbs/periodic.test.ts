import { describe, expect, it } from "vitest";
import { curveElevated, curvePointAt, curveWithKnots } from "./curve-operations";
import { homogeneousPoints } from "./forms";
import { periodicCopies, periodicMarginFor, periodicWindow, periodicWindowKnots, periodOf, rewrapped } from "./periodic";
import { surfaceElevated, surfaceIsoCurve, surfacePointAt, surfaceRefined } from "./surface-operations";
import { expectNear, PERIODIC_CIRCLE, PERIODIC_CYLINDER, spread } from "./__test__/nurbs-samples";

const radiusOf = (point: readonly number[]): number => Math.hypot(point[0]!, point[1]!);

describe("periodic curves", () => {
    it("should lay the knots of a window of whole periods out the same way the window of points uses them", () => {
        // Act
        const knots = periodicWindowKnots(2, [0, 1, 2, 3, 4], [1, 1, 1, 1, 1], 4, 0);
        const wider = periodicWindowKnots(2, [0, 1, 2, 3, 4], [1, 1, 1, 1, 1], 4, 1);

        // Assert
        expect([...knots]).toEqual([-2, -1, 0, 1, 2, 3, 4, 5, 6]);
        expect([...wider]).toEqual([...periodicWindow(2, [0, 1, 2, 3, 4], [1, 1, 1, 1, 1], new Float64Array(4), 1, 1).knots]);
        expect(wider[0]).toBe(-6);
    });

    it("should keep every point of the periodic circle on the unit circle, starting at its first control point", () => {
        // Act
        const points = spread([0, 4], 64).map((t) => curvePointAt(PERIODIC_CIRCLE, t));

        // Assert
        points.forEach((point) => expect(radiusOf(point)).toBeCloseTo(1, 14));
        expectNear(points[0]!, [1, 0, 0], 1e-15);
        expectNear(curvePointAt(PERIODIC_CIRCLE, 1), [0, 1, 0], 1e-15);
    });

    it("should find the same point a whole period on, from either side", () => {
        // Act
        const ahead = curvePointAt(PERIODIC_CIRCLE, 5);
        const behind = curvePointAt(PERIODIC_CIRCLE, -3);

        // Assert
        expectNear(ahead, curvePointAt(PERIODIC_CIRCLE, 1), 1e-15);
        expectNear(behind, curvePointAt(PERIODIC_CIRCLE, 1), 1e-15);
    });

    it("should unwrap one period whose domain ends exactly on the first and last knots, and wrap it back to the same knots and points", () => {
        // Arrange
        const points = homogeneousPoints(PERIODIC_CIRCLE.poles, PERIODIC_CIRCLE.weights);

        // Act
        const window = periodicWindow(2, PERIODIC_CIRCLE.knots, PERIODIC_CIRCLE.multiplicities, points, 4, 0);
        const wide = periodicWindow(2, PERIODIC_CIRCLE.knots, PERIODIC_CIRCLE.multiplicities, points, 4, 2);
        const back = rewrapped(wide, periodOf(PERIODIC_CIRCLE.knots));

        // Assert
        expect([window.knots[2], window.knots[window.knots.length - 3]]).toEqual([0, 4]);
        expect(back.knots).toEqual(PERIODIC_CIRCLE.knots);
        expect(back.multiplicities).toEqual(PERIODIC_CIRCLE.multiplicities);
        expect([...back.points]).toEqual([...points]);
    });

    it("should leave enough periods on each side for the degree a curve is raised to", () => {
        // Act
        const margins = [periodicMarginFor(2, 8, 1), periodicMarginFor(5, 3, 1), periodicMarginFor(3, 2, 0)];

        // Assert
        expect(margins).toEqual([2, 4, 3]);
    });

    it("should place a copy of each value in every period inside a window, none on its ends", () => {
        // Arrange
        const window = periodicWindow(2, PERIODIC_CIRCLE.knots, PERIODIC_CIRCLE.multiplicities, homogeneousPoints(PERIODIC_CIRCLE.poles, PERIODIC_CIRCLE.weights), 4, 1);

        // Act
        const copies = periodicCopies([0.5, 4, -3.5], periodOf(PERIODIC_CIRCLE.knots), window);

        // Assert
        expect([window.knots[2], window.knots[window.knots.length - 3]]).toEqual([-4, 8]);
        expect([...copies].sort((a, b) => a - b)).toEqual([-3.5, -3.5, 0, 0.5, 0.5, 4, 4.5, 4.5]);
    });

    it("should keep the periodic circle periodic and on the circle when knots are added and when its degree is raised", () => {
        // Act
        const inserted = curveWithKnots(PERIODIC_CIRCLE, [0.5, 2.25]);
        const elevated = curveElevated(PERIODIC_CIRCLE, 4);

        // Assert
        expect(inserted.periodic).toBe(true);
        expect(inserted.knots).toEqual([0, 0.5, 1, 2, 2.25, 3, 4]);
        expect(inserted.multiplicities).toEqual([2, 1, 2, 2, 1, 2, 2]);
        expect(inserted.poles).toHaveLength(10);
        expect(elevated.periodic).toBe(true);
        expect(elevated.multiplicities).toEqual([4, 4, 4, 4, 4]);
        expect(elevated.poles).toHaveLength(16);
        spread([0, 4], 64).forEach((t) => {
            expectNear(curvePointAt(inserted, t), curvePointAt(PERIODIC_CIRCLE, t), 1e-14);
            expectNear(curvePointAt(elevated, t), curvePointAt(PERIODIC_CIRCLE, t), 1e-14);
        });
    });

    it("should add a knot on the seam of a periodic cubic and keep it periodic and unchanged", () => {
        // Arrange
        const curve = { degree: 3, poles: [[0, 0, 0], [2, 0, 1], [3, 2, 0], [1, 3, 1], [-1, 1, 0]] as [number, number, number][], knots: [0, 1, 2, 3, 4, 5], multiplicities: [1, 1, 1, 1, 1, 1], periodic: true };

        // Act
        const inserted = curveWithKnots(curve, [5, 10]);

        // Assert
        expect(inserted.knots).toEqual(curve.knots);
        expect(inserted.multiplicities).toEqual([3, 1, 1, 1, 1, 3]);
        expect(inserted.poles).toHaveLength(7);
        spread([-1, 6], 70).forEach((t) => expectNear(curvePointAt(inserted, t), curvePointAt(curve, t), 1e-14));
    });
});

describe("periodic surfaces", () => {
    it("should keep a surface periodic along U and on its cylinder when refined and raised, and leave V as it was", () => {
        // Act
        const refined = surfaceRefined(PERIODIC_CYLINDER, 11, 4);
        const elevated = surfaceElevated(PERIODIC_CYLINDER, 3, 2);

        // Assert
        expect([refined.periodicU, refined.periodicV, elevated.periodicU, elevated.periodicV]).toEqual([true, false, true, false]);
        expect([refined.poles.length, refined.poles[0]!.length]).toEqual([11, 4]);
        expect(elevated.multiplicitiesU).toEqual([3, 3, 3, 3, 3]);
        expect(elevated.multiplicitiesV).toEqual([3, 3]);
        spread([0, 4], 16).forEach((u) => spread([0, 1], 4).forEach((v) => {
            expectNear(surfacePointAt(refined, u, v), surfacePointAt(PERIODIC_CYLINDER, u, v), 1e-14);
            expectNear(surfacePointAt(elevated, u, v), surfacePointAt(PERIODIC_CYLINDER, u, v), 1e-14);
            expect(radiusOf(surfacePointAt(refined, u, v))).toBeCloseTo(1, 14);
        }));
    });

    it("should give the circle around a cylinder as a periodic iso curve", () => {
        // Act
        const ring = surfaceIsoCurve(PERIODIC_CYLINDER, 0.5, false);

        // Assert
        expect(ring.periodic).toBe(true);
        expect(ring.poles).toHaveLength(8);
        spread([0, 4], 32).forEach((t) => {
            const point = curvePointAt(ring, t);
            expect(radiusOf(point)).toBeCloseTo(1, 14);
            expect(point[2]).toBeCloseTo(1.5, 14);
        });
    });
});
