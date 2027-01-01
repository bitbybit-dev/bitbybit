import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { weldedCorners } from "./mesh-welding";

const SQUARE = Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0);

const cornersOf = ({ positions, indices }: ReturnType<typeof weldedCorners>): number[] => [...indices].flatMap(point => [...positions.subarray(point * 3, point * 3 + 3)]);

describe("weldedCorners", () => {
    it("should store a point that two triangles share once, where it first appears", () => {
        // Act
        const { positions, indices } = weldedCorners(SQUARE);

        // Assert
        expect([...positions]).toEqual([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
        expect([...indices]).toEqual([0, 1, 2, 0, 2, 3]);
    });

    it("should take zero and minus zero for the same number", () => {
        // Act
        const { positions, indices } = weldedCorners(Float32Array.of(0, 1, 0, -0, 1, -0));

        // Assert
        expect([...positions]).toEqual([0, 1, 0]);
        expect([...indices]).toEqual([0, 0]);
    });

    it("should keep points apart that differ in a single coordinate, however little", () => {
        // Arrange
        const next = Math.fround(1 + 2 ** -23);

        // Act
        const { indices } = weldedCorners(Float32Array.of(1, 1, 1, next, 1, 1, 1, next, 1, 1, 1, next));

        // Assert
        expect([...indices]).toEqual([0, 1, 2, 3]);
    });

    it("should give nothing for no corners", () => {
        // Act
        const { positions, indices } = weldedCorners(new Float32Array(0));

        // Assert
        expect([positions.length, indices.length]).toEqual([0, 0]);
    });

    it("should keep every corner where it was and no point twice, whatever the corners are", () => {
        const coordinate = fc.constantFrom(-2, -1, -0.5, 0, 0.5, 1, 2);
        fc.assert(fc.property(fc.array(fc.tuple(coordinate, coordinate, coordinate), { maxLength: 200 }), points => {
            // Act
            const welded = weldedCorners(Float32Array.from(points.flat()));

            // Assert
            expect(cornersOf(welded)).toEqual(points.flat());
            expect(welded.positions).toHaveLength(new Set(points.map(String)).size * 3);
        }));
    });
});
