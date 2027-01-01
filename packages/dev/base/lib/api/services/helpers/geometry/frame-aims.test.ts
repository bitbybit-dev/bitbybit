import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { aimBetween, aimedAxes } from "./frame-aims";
import type { FrameAxes } from "./frame-axes";
import { squareFrame, WORLD_AXES } from "./frame-axes";
import { cross3, dot3, subtract3 } from "./vectors";

const SEED = 20261225;
const slanted = squareFrame([3, -2, 5], [1, 2, 3], [0, 1, 0]) as FrameAxes;

describe("aimedAxes", () => {
    it("should leave a frame alone that is neither turned, tilted nor moved", () => {
        // Act
        const { origin, x, z } = aimedAxes(slanted, { turn: 0, tilt: 0, distance: 0 });

        // Assert
        origin.forEach((value, axis) => { expect(value).toBeCloseTo(slanted.origin[axis]!, 12); });
        x.forEach((value, axis) => { expect(value).toBeCloseTo(slanted.x[axis]!, 12); });
        z.forEach((value, axis) => { expect(value).toBeCloseTo(slanted.z[axis]!, 12); });
    });

    it.each<[string, { turn: number, tilt: number, distance: number }, readonly number[], readonly number[], readonly number[]]>([
        ["a quarter turn sends the normal along X", { turn: 90, tilt: 0, distance: 2 }, [1, 0, 0], [0, 0, -1], [2, 0, 0]],
        ["a tilt sends the normal away from Y", { turn: 0, tilt: 90, distance: 3 }, [0, -1, 0], [1, 0, 0], [0, -3, 0]],
        ["the tilt is about the X axis the turn left", { turn: 90, tilt: 90, distance: 1 }, [0, -1, 0], [0, 0, -1], [0, -1, 0]],
        ["half a turn looks back", { turn: 180, tilt: 0, distance: -1 }, [0, 0, -1], [-1, 0, 0], [0, 0, 1]],
    ])("should aim the world: %s", (_, aim, normal, direction, origin) => {
        // Act
        const aimed = aimedAxes(WORLD_AXES, aim);

        // Assert
        aimed.z.forEach((value, axis) => { expect(value).toBeCloseTo(normal[axis]!, 12); });
        aimed.x.forEach((value, axis) => { expect(value).toBeCloseTo(direction[axis]!, 12); });
        aimed.origin.forEach((value, axis) => { expect(value).toBeCloseTo(origin[axis]!, 12); });
    });

    it("should give square axes with a level X axis, whose numbers `aimBetween` finds again", () => {
        // Arrange
        const angle = (most: number): fc.Arbitrary<number> => fc.double({ min: -most, max: most, noNaN: true });

        // Act & Assert
        fc.assert(fc.property(angle(179.9), angle(89), angle(50), (turn, tilt, distance) => {
            const aimed = aimedAxes(slanted, { turn, tilt, distance });
            const found = aimBetween(slanted, aimed.origin, aimed.z);
            expect(dot3(aimed.x, slanted.y)).toBeCloseTo(0, 12);
            subtract3(cross3(aimed.z, aimed.x), aimed.y).forEach((gap) => { expect(gap).toBeCloseTo(0, 12); });
            expect(found.turn).toBeCloseTo(turn, 6);
            expect(found.tilt).toBeCloseTo(tilt, 6);
            expect(found.distance).toBeCloseTo(distance, 9);
        }), { seed: SEED, numRuns: 100 });
    });
});

describe("aimBetween", () => {
    it.each<[string, number, number]>([["up", 1, -90], ["down", -1, 90]])("should not turn a frame that looks straight %s", (_, way, tilt) => {
        // Act
        const found = aimBetween(WORLD_AXES, [7, 4, 9], [0, way, 0]);

        // Assert
        expect(found).toEqual({ turn: 0, tilt, distance: 4 * way });
    });
});
