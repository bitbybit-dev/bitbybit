import { describe, expect, it } from "vitest";
import { accumulateEdge, accumulationOf, fillCoverage, outlinePolygon, pixelsOf, strokeCoverage } from "./text-image-raster";
import type { RasterPoint, RasterSize } from "./text-image-types";

const SIZE: RasterSize = { width: 16, height: 12 };

function filled(polygons: readonly (readonly RasterPoint[])[], size: RasterSize = SIZE): Float32Array {
    const accumulation = accumulationOf(size);
    for (const polygon of polygons) {
        polygon.forEach((point, index) => accumulateEdge(accumulation, size, [point, polygon[(index + 1) % polygon.length]!]));
    }
    const coverage = new Float32Array(size.width * size.height);
    fillCoverage(accumulation, size, coverage);
    return coverage;
}

function total(coverage: Float32Array): number {
    return coverage.reduce((sum, value) => sum + value, 0);
}

function at(coverage: Float32Array, column: number, row: number, size: RasterSize = SIZE): number {
    return coverage[row * size.width + column]!;
}

describe("text image raster", () => {
    it("should cover a polygon's area exactly, whatever its winding", () => {
        // Arrange
        const square: RasterPoint[] = [[2.25, 1.5], [9.75, 1.5], [9.75, 7.25], [2.25, 7.25]];
        const triangle: RasterPoint[] = [[1.3, 2.1], [14.6, 4.7], [6.2, 11.4]];

        // Act
        const coverages = [filled([square]), filled([[...square].reverse()]), filled([triangle])];

        // Assert
        expect(total(coverages[0]!)).toBeCloseTo(7.5 * 5.75, 4);
        expect(total(coverages[1]!)).toBeCloseTo(7.5 * 5.75, 4);
        expect(total(coverages[2]!)).toBeCloseTo(Math.abs((14.6 - 1.3) * (11.4 - 2.1) - (6.2 - 1.3) * (4.7 - 2.1)) / 2, 4);
    });

    it("should cover whole pixels inside, part of the edge pixels and nothing outside", () => {
        // Arrange
        const square: RasterPoint[] = [[2.5, 2], [6, 2], [6, 5], [2.5, 5]];

        // Act
        const coverage = filled([square]);

        // Assert
        expect(at(coverage, 4, 3)).toBeCloseTo(1, 6);
        expect(at(coverage, 2, 3)).toBeCloseTo(0.5, 6);
        expect(at(coverage, 1, 3)).toBe(0);
        expect(at(coverage, 6, 3)).toBeCloseTo(0, 6);
        expect(at(coverage, 4, 5)).toBeCloseTo(0, 6);
    });

    it("should leave a hole wound the other way empty", () => {
        // Arrange
        const outer: RasterPoint[] = [[1, 1], [13, 1], [13, 10], [1, 10]];
        const hole: RasterPoint[] = [[4, 3], [4, 8], [10, 8], [10, 3]];

        // Act
        const coverage = filled([outer, hole]);

        // Assert
        expect(at(coverage, 6, 5)).toBeCloseTo(0, 6);
        expect(at(coverage, 2, 5)).toBeCloseTo(1, 6);
        expect(total(coverage)).toBeCloseTo(12 * 9 - 6 * 5, 4);
    });

    it("should cover an overlap of shapes wound the same way once", () => {
        // Arrange
        const first: RasterPoint[] = [[1, 1], [8, 1], [8, 6], [1, 6]];
        const second: RasterPoint[] = [[5, 3], [12, 3], [12, 9], [5, 9]];

        // Act
        const coverage = filled([first, second]);

        // Assert
        expect(at(coverage, 6, 4)).toBe(1);
        expect(total(coverage)).toBeCloseTo(7 * 5 + 7 * 6 - 3 * 3, 4);
    });

    it("should cut a polygon at the image's edges without spilling into other rows", () => {
        // Arrange
        const wide: RasterPoint[] = [[-5, 2], [30, 2], [30, 4], [-5, 4]];

        // Act
        const coverage = filled([wide]);

        // Assert
        expect(total(coverage)).toBeCloseTo(SIZE.width * 2, 4);
        expect(at(coverage, 0, 5)).toBe(0);
        expect(at(coverage, SIZE.width - 1, 1)).toBe(0);
    });

    it("should draw a stroke solid along its middle, soft at its edge and empty beyond", () => {
        // Arrange
        const coverage = new Float32Array(SIZE.width * SIZE.height);

        // Act
        strokeCoverage(coverage, SIZE, [[3, 6.5], [12, 6.5]], 1.75);

        // Assert
        expect([5, 6, 7].map(row => at(coverage, 7, row))).toEqual([1, 1, 1]);
        expect(at(coverage, 7, 4)).toBeCloseTo(0.25, 6);
        expect(at(coverage, 7, 8)).toBeCloseTo(0.25, 6);
        expect(at(coverage, 7, 3)).toBe(0);
        expect(at(coverage, 0, 6)).toBe(0);
    });

    it("should draw a stroke of a single point as a round dot", () => {
        // Arrange
        const coverage = new Float32Array(SIZE.width * SIZE.height);

        // Act
        strokeCoverage(coverage, SIZE, [[8, 6], [8, 6]], 2);

        // Assert
        expect(at(coverage, 7, 5)).toBe(1);
        expect(at(coverage, 5, 3)).toBe(0);
    });

    it("should keep the stronger of two overlapping strokes rather than adding them", () => {
        // Arrange
        const coverage = new Float32Array(SIZE.width * SIZE.height);

        // Act
        strokeCoverage(coverage, SIZE, [[2, 6], [14, 6]], 1);
        const once = Array.from(coverage);
        strokeCoverage(coverage, SIZE, [[2, 6], [14, 6]], 1);

        // Assert
        expect(Array.from(coverage)).toEqual(once);
    });

    it("should follow an outline's lines and curves, putting an on-curve point between two off-curve ones", () => {
        // Arrange
        const contour = [{ x: 0, y: 0, onCurve: true }, { x: 10, y: 0, onCurve: false }, { x: 10, y: 10, onCurve: false }, { x: 0, y: 10, onCurve: true }];

        // Act
        const polygon = [...outlinePolygon(contour, (point): RasterPoint => [point.x, point.y])];

        // Assert
        expect(polygon[0]).toEqual([0, 0]);
        expect(polygon[polygon.length - 1]).toEqual([0, 0]);
        expect(polygon).toContainEqual([10, 5]);
        expect(polygon).toContainEqual([0, 10]);
        const bezierMiddle = [0.25 * 0 + 0.5 * 10 + 0.25 * 10, 0.25 * 0 + 0.5 * 0 + 0.25 * 5];
        expect(polygon.some(point => Math.hypot(point[0] - bezierMiddle[0]!, point[1] - bezierMiddle[1]!) < 1e-9)).toBe(true);
    });

    it("should read a contour of only off-curve points as a closed curve", () => {
        // Arrange
        const contour = [{ x: 0, y: 0, onCurve: false }, { x: 10, y: 0, onCurve: false }, { x: 10, y: 10, onCurve: false }, { x: 0, y: 10, onCurve: false }];

        // Act
        const polygon = [...outlinePolygon(contour, (point): RasterPoint => [point.x, point.y])];

        // Assert
        expect(polygon[0]).toEqual([5, 0]);
        expect(polygon[polygon.length - 1]).toEqual([5, 0]);
        expect(polygon.length).toBeGreaterThan(8);
    });

    it("should split a curve into at most 64 pieces, however far it bends", () => {
        // Arrange
        const contour = [{ x: 0, y: 0, onCurve: true }, { x: 1e7, y: 1e7, onCurve: false }, { x: 0, y: 2e7, onCurve: true }];

        // Act
        const polygon = [...outlinePolygon(contour, (point): RasterPoint => [point.x, point.y])];

        // Assert
        expect(polygon.length).toBe(1 + 64 + 1);
    });

    it("should give a contour of fewer than two points no outline", () => {
        // Arrange
        const contour = [{ x: 4, y: 4, onCurve: true }];

        // Act
        const polygon = [...outlinePolygon(contour, (point): RasterPoint => [point.x, point.y])];

        // Assert
        expect(polygon).toEqual([]);
    });

    it("should give ink its colour with the coverage as alpha over a transparent background, and blend over an opaque one", () => {
        // Arrange
        const coverage = Float32Array.of(0, 0.5, 1);
        const color = [200, 100, 0] as const;
        const background = [0, 0, 255] as const;

        // Act
        const clear = pixelsOf(coverage, { color, background, backgroundOpacity: 0 });
        const opaque = pixelsOf(coverage, { color, background, backgroundOpacity: 1 });

        // Assert
        expect(Array.from(clear)).toEqual([200, 100, 0, 0, 200, 100, 0, 128, 200, 100, 0, 255]);
        expect(Array.from(opaque)).toEqual([0, 0, 255, 255, 100, 50, 128, 255, 200, 100, 0, 255]);
    });
});
