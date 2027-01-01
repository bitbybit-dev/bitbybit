import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { CornerCells } from "./corner-cells";

const SEED = 20261225;
const plate = Array.from({ length: 2500 }, (_, at) => [at % 50, Math.floor(at / 50)] as const);

const lookedAt = (corners: readonly (readonly [number, number])[], [leastX, leastY, mostX, mostY]: readonly [number, number, number, number]): number[] => {
    const seen: number[] = [];
    new CornerCells(corners.map(([x]) => x), corners.map(([, y]) => y), corners.map((_, at) => at)).someIn(leastX, leastY, mostX, mostY, (corner) => {
        seen.push(corner);
        return false;
    });
    return seen;
};

describe("CornerCells", () => {
    it("should look at every corner in a box, once", () => {
        // Arrange
        const coordinate = fc.double({ min: -20, max: 20, noNaN: true });
        const corners = fc.array(fc.tuple(coordinate, coordinate), { minLength: 1, maxLength: 60 });

        // Act & Assert
        fc.assert(fc.property(corners, coordinate, coordinate, coordinate, coordinate, (given, x1, y1, x2, y2) => {
            const [leastX, mostX] = [Math.min(x1, x2), Math.max(x1, x2)];
            const [leastY, mostY] = [Math.min(y1, y2), Math.max(y1, y2)];
            const seen = lookedAt(given, [leastX, leastY, mostX, mostY]);
            const inside = given.flatMap(([x, y], at) => (x >= leastX && x <= mostX && y >= leastY && y <= mostY ? [at] : []));
            expect(new Set(seen).size).toBe(seen.length);
            expect(seen).toEqual(expect.arrayContaining(inside));
        }), { seed: SEED, numRuns: 200 });
    });

    it("should leave the corners far from the box alone", () => {
        // Act
        const seen = lookedAt(plate, [20, 20, 21, 21]);

        // Assert
        expect(seen.map((corner) => plate[corner]!).filter(([x, y]) => Math.max(Math.abs(x - 20.5), Math.abs(y - 20.5)) > 2)).toEqual([]);
    });

    it("should stop at the first corner that is found", () => {
        // Arrange
        const cells = new CornerCells([0, 0, 0], [0, 0, 0], [0, 1, 2]);
        const seen: number[] = [];

        // Act
        const isFound = cells.someIn(0, 0, 0, 0, (corner) => seen.push(corner) === 2);

        // Assert
        expect(isFound).toBe(true);
        expect(seen).toEqual([0, 1]);
    });

    it("should sort only the corners it is given", () => {
        // Arrange
        const cells = new CornerCells([0, 1, 2], [5, 5, 5], [0, 2]);

        // Act
        const isFound = cells.someIn(0, 0, 9, 9, (corner) => corner === 1);

        // Assert
        expect(isFound).toBe(false);
    });
});
