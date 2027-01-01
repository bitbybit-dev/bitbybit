import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { insetReach2, miters2 } from "./polygon-insets";

type Point2 = Inputs.Base.Point2;

const ring = (radius: number, sides: number, center: Point2 = [0, 0]): Point2[] => Array.from({ length: sides }, (_, side): Point2 => {
    const angle = side / sides * 2 * Math.PI;
    return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
});

const box = (width: number, height: number): Point2[] => [[0, 0], [width, 0], [width, height], [0, height]];

describe("miters2", () => {
    it("should move each corner of a square along its diagonal, so every side moves one unit in", () => {
        // Act
        const moves = miters2(box(4, 4));

        // Assert
        expect(moves).toEqual([[1, 1], [-1, 1], [-1, -1], [1, -1]]);
    });

    it("should move a point on a straight side straight in", () => {
        // Act
        const moves = miters2([[0, 0], [2, 0], [4, 0], [4, 4]]);

        // Assert
        expect(moves[1]).toEqual([expect.closeTo(0, 12), expect.closeTo(1, 12)]);
    });
});

describe("insetReach2", () => {
    it("should reach half the width of a strip and the radius of a circle", () => {
        // Act
        const strip = insetReach2([box(10, 3)]);
        const circle = insetReach2([ring(5, 48)]);

        // Assert
        expect(strip).toBeCloseTo(1.5, 12);
        expect(circle).toBeCloseTo(5 * Math.cos(Math.PI / 48), 9);
    });

    it("should stop where the narrow waist of an outline closes, not at its wide ends", () => {
        // Arrange
        const bone: Point2[] = [[0, 0], [10, 0], [10, 4], [20, 4], [20, 0], [30, 0], [30, 10], [20, 10], [20, 6], [10, 6], [10, 10], [0, 10]];

        // Act
        const reach = insetReach2([bone]);

        // Assert
        expect(reach).toBeCloseTo(1, 12);
    });

    it("should stop at the wall between an outline and its hole, whichever is thinnest", () => {
        // Arrange
        const hole = ring(3, 24, [4, 5]).reverse();

        // Act
        const reach = insetReach2([box(10, 10), hole]);

        // Assert
        expect(reach).toBeCloseTo(1 / (1 + 1 / Math.cos(Math.PI / 24)), 9);
    });
});
