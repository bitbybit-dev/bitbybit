import { describe, expect, it } from "vitest";
import { distance3 } from "./vectors";
import { truncatedOctahedron } from "./truncated-octahedron";

describe("truncatedOctahedron", () => {
    it("should have twenty-four corners with three edges each, all of one length", () => {
        // Act
        const { corners, edges } = truncatedOctahedron();

        // Assert
        const lengths = edges.map(([from, to]) => distance3(corners[from]!, corners[to]!));
        expect([corners.length, edges.length]).toEqual([24, 36]);
        expect(corners.map((_, corner) => edges.filter(edge => edge.includes(corner)).length)).toEqual(corners.map(() => 3));
        lengths.forEach(length => { expect(length).toBeCloseTo(Math.SQRT2 / (2 * Math.sqrt(3)), 12); });
    });

    it("should stand around the origin between two hexagons square to X, a distance of one apart", () => {
        // Act
        const { corners } = truncatedOctahedron();

        // Assert
        const onSide = (side: number): number => corners.filter(([x]) => Math.abs(x - side) < 1e-12).length;
        const middle = [0, 1, 2].map(axis => corners.reduce((sum, corner) => sum + corner[axis]!, 0));
        expect([onSide(-0.5), onSide(0.5), corners.filter(([x]) => Math.abs(x) > 0.5 + 1e-12).length]).toEqual([6, 6, 0]);
        middle.forEach(sum => { expect(sum).toBeCloseTo(0, 12); });
    });
});
