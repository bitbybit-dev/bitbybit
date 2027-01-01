import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { closestAlongLines } from "./lines";
import type * as Inputs from "../../../inputs";
import { add3, dot3, length3, scale3, subtract3 } from "./vectors";

type Vec3 = Inputs.Base.Vector3;

const PLACES = 9;

describe("closestAlongLines", () => {
    it("should give how far along each direction the lines come nearest", () => {
        // Act
        const along = closestAlongLines([0, 0, 0], [2, 0, 0], [6, 5, 3], [0, 1, 0]);

        // Assert
        expect(along![0]).toBeCloseTo(3, PLACES);
        expect(along![1]).toBeCloseTo(-5, PLACES);
    });

    it.each([
        ["parallel lines", [1, 0, 0] as Vec3, [3, 0, 0] as Vec3],
        ["lines that run against each other", [1, 1, 0] as Vec3, [-2, -2, 0] as Vec3],
        ["a line without a direction", [0, 0, 0] as Vec3, [1, 0, 0] as Vec3],
    ])("should give nothing for %s", (_name, first, second) => {
        // Act
        const along = closestAlongLines([0, 0, 0], first, [0, 1, 0], second);

        // Assert
        expect(along).toBeUndefined();
    });

    it("should always give a bridge that is square to both lines", () => {
        const coordinate = fc.double({ min: -50, max: 50, noNaN: true });
        const vector = fc.tuple(coordinate, coordinate, coordinate);
        const direction = vector.filter((v) => length3(v) > 0.5);

        fc.assert(fc.property(vector, direction, vector, direction, (firstOrigin, firstDirection, secondOrigin, secondDirection) => {
            const cosine = dot3(firstDirection, secondDirection) / length3(firstDirection) / length3(secondDirection);
            fc.pre(Math.abs(cosine) < 0.99);
            const along = closestAlongLines(firstOrigin, firstDirection, secondOrigin, secondDirection)!;
            const bridge = subtract3(add3(secondOrigin, scale3(secondDirection, along[1])), add3(firstOrigin, scale3(firstDirection, along[0])));

            expect(dot3(bridge, firstDirection) / length3(firstDirection)).toBeCloseTo(0, 6);
            expect(dot3(bridge, secondDirection) / length3(secondDirection)).toBeCloseTo(0, 6);
        }));
    });
});
