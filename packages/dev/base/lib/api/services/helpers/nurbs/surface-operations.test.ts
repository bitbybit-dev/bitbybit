import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { InputError } from "../../../kernel-calls";
import { surfacePointAt, surfacePointsInto } from "./surface-operations";
import { expectNear, PERIODIC_CYLINDER, RELATIVE, RUNS, SEED, sizeOf, spread, surfaceArbitrary, surfaceRanges } from "./__test__/nurbs-samples";

const COORDINATES = 3;

describe("surface points at many parameter pairs", () => {
    it("should give at every pair the point pointAt gives there, on clamped, periodic and rational surfaces", () => {
        // Act & Assert
        fc.assert(fc.property(surfaceArbitrary(), (surface) => {
            const [rangeU, rangeV] = surfaceRanges(surface);
            const pairs = spread(rangeU, 5).flatMap((u) => spread(rangeV, 5).map((v): [number, number] => [u, v]));
            const points = surfacePointsInto(surface, pairs.flat(), new Float64Array(pairs.length * COORDINATES));
            expectNear([...points], pairs.flatMap(([u, v]) => surfacePointAt(surface, u, v)), RELATIVE * sizeOf(surface.poles.flat()));
        }), { seed: SEED, numRuns: RUNS / 2 });
    });

    it("should wrap a pair outside a periodic surface's period, fill the buffer it is given and leave the pairs as they were", () => {
        // Arrange
        const pairs = [5, 0.5, -3, 0.25, 1, 0.5];
        const given = [...pairs];
        const out = new Float64Array(pairs.length / 2 * COORDINATES);

        // Act
        const points = surfacePointsInto(PERIODIC_CYLINDER, pairs, out);

        // Assert
        expect(points).toBe(out);
        expectNear([...points.subarray(0, COORDINATES)], surfacePointAt(PERIODIC_CYLINDER, 1, 0.5), 1e-14);
        expectNear([...points.subarray(COORDINATES, 2 * COORDINATES)], surfacePointAt(PERIODIC_CYLINDER, 1, 0.25), 1e-14);
        expectNear([...points.subarray(2 * COORDINATES)], surfacePointAt(PERIODIC_CYLINDER, 1, 0.5), 1e-14);
        expect(pairs).toEqual(given);
    });

    it("should refuse a surface whose poles and knots disagree before it fills anything", () => {
        // Arrange
        const broken = { ...PERIODIC_CYLINDER, knotsU: PERIODIC_CYLINDER.knotsU.slice(1), multiplicitiesU: PERIODIC_CYLINDER.multiplicitiesU.slice(1) };
        const out = new Float64Array(COORDINATES);

        // Act & Assert
        expect(() => surfacePointsInto(broken, [0, 0], out)).toThrow(InputError);
        expect([...out]).toEqual([0, 0, 0]);
    });
});
