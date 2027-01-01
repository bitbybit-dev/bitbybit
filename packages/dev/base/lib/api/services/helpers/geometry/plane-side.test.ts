import { describe, expect, it } from "vitest";
import { sideOfPlane } from "./plane-side";

type Vec = [number, number, number];

const FLOOR: [Vec, Vec, Vec] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
const SLANTED: [Vec, Vec, Vec] = [[0.1, 0.2, 0.3], [0.7, 0.1, 0.9], [0.2, 0.8, 0.4]];

const halfway = ([ax, ay, az]: Vec, [bx, by, bz]: Vec): Vec => [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2];

describe("sideOfPlane", () => {
    it("should say above, below and in the plane", () => {
        // Act
        const sides = [1, -1, 0].map(height => sideOfPlane(FLOOR, [5, -3, height]));

        // Assert
        expect(sides).toStrictEqual([1, -1, 0]);
    });

    it("should turn its answer over with the corners", () => {
        // Act
        const side = sideOfPlane([FLOOR[0], FLOOR[2], FLOOR[1]], [0, 0, 1]);

        // Assert
        expect(side).toBe(-1);
    });

    it.each([1e-17, 1e-200, 5e-324])("should see a point that is %s above the plane, and one as far below", height => {
        // Act
        const sides = [height, -height].map(up => sideOfPlane(FLOOR, [0.3, 0.4, up]));

        // Assert
        expect(sides).toStrictEqual([1, -1]);
    });

    it("should give one answer for the same four points whichever of them is asked about", () => {
        // Arrange
        const close = Array.from({ length: 400 }, (_, at): Vec => {
            const [x, y, z] = halfway(SLANTED[at % 3]!, SLANTED[(at + 1) % 3]!);
            return [x, y, z + (at - 200) * 2 ** -55];
        });
        const [a, b, c] = SLANTED;

        // Act
        const sides = close.map(d => [sideOfPlane([a, b, c], d), -sideOfPlane([b, c, d], a), sideOfPlane([c, d, a], b), -sideOfPlane([d, a, b], c)]);

        // Assert
        sides.forEach(answers => { expect(new Set(answers.map(answer => answer + 0)).size).toBe(1); });
        expect(new Set(sides.map(([side]) => side))).toStrictEqual(new Set([-1, 1]));
    });

    it("should hold for numbers of very different sizes", () => {
        // Act
        const sides = [1, -1].map(up => sideOfPlane([[1e150, 0, 0], [0, 1e150, 0], [-1e150, -1e150, 0]], [1, 2, up * 1e-150]));

        // Assert
        expect(sides).toStrictEqual([1, -1]);
    });
});
