import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { convexHull2, longSide2 } from "./hulls";
import { cross2, rotated2 } from "./vectors";

type Point2 = Inputs.Base.Point2;

const PLATE: Point2[] = [[0, 0], [40, 0], [40, 96], [0, 96]];

const arc = (center: Point2, radius: number, from: number, to: number, steps: number): Point2[] =>
    Array.from({ length: steps + 1 }, (_, step) => {
        const angle = from + ((to - from) * step) / steps;
        return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
    });

const rounded = (width: number, height: number, radius: number): Point2[] => [
    ...arc([width - radius, radius], radius, -Math.PI / 2, 0, 12), ...arc([width - radius, height - radius], radius, 0, Math.PI / 2, 12),
    ...arc([radius, height - radius], radius, Math.PI / 2, Math.PI, 12), ...arc([radius, radius], radius, Math.PI, 1.5 * Math.PI, 12),
];

const toothed = (length: number, pitch: number, depth: number, base: number): Point2[] =>
    Array.from({ length: length / pitch }, (_, tooth): Point2[] => [[tooth * pitch, base], [(tooth + 0.5) * pitch, base + depth]]).flat().concat([[length, base]]);

const mirroredDown = (points: readonly Point2[]): Point2[] => points.map(([x, y]): Point2 => [x, -y]).reverse();

const offBy = (found: Inputs.Base.Vector2 | undefined, angle: number): number => Math.abs(cross2(found ?? [0, 0], [Math.cos(angle), Math.sin(angle)]));

describe("hulls", () => {
    it("should keep the corners points are held by, counterclockwise from the leftmost, and leave out what lies inside or on a side", () => {
        // Act
        const hull = convexHull2([[2, 1], [0, 0], [4, 3], [4, 0], [2, 0], [0, 3], [0, 0]]);

        // Assert
        expect(hull).toEqual([[0, 0], [4, 0], [4, 3], [0, 3]]);
    });

    it("should have no corners to give for no points, the ends for points on one line, and the place itself for points on one another", () => {
        // Act
        const hulls = [convexHull2([]), convexHull2([[3, 3], [1, 1], [2, 2]]), convexHull2([[4, 2], [4, 2]])];

        // Assert
        expect(hulls).toEqual([[], [[1, 1], [3, 3]], [[4, 2]]]);
    });

    it("should find the long side of a plate however it lies", () => {
        // Act
        const off = [0, 0.3, 1.2, 2.9].map((turn) => offBy(longSide2(PLATE.map((point) => rotated2(point, turn))), Math.PI / 2 + turn));

        // Assert
        expect(Math.max(...off)).toBeLessThan(1e-12);
    });

    it("should follow the straight sides of a plate with rounded corners, and not the chords of its arcs", () => {
        // Act
        const off = [[120, 80, 30], [90, 89, 20], [200, 40, 20]].map(([width, height, radius]) => offBy(longSide2(rounded(width!, height!, radius!)), 0));

        // Assert
        expect(Math.max(...off)).toBeLessThan(1e-9);
    });

    it.each<[string, Point2[]]>([
        ["a cross, whose smallest rectangle lies askew", [[0, 40], [40, 40], [40, 0], [60, 0], [60, 40], [150, 40], [150, 60], [60, 60], [60, 100], [40, 100], [40, 60], [0, 60]]],
        ["an angle with one long leg", [[0, 0], [150, 0], [150, 20], [20, 20], [20, 100], [0, 100]]],
        ["a gusset, whose longest side is the slanted one", [[0, 0], [120, 0], [0, 100]]],
        ["a plate with its corners cut", [[30, 0], [170, 0], [200, 30], [200, 90], [170, 120], [30, 120], [0, 90], [0, 30]]],
        ["a cross with round ends", [60, 40, 60, 40].flatMap((arm, quarter) => [...arc([arm, 0], 5, -Math.PI / 2, Math.PI / 2, 12), [5, 5] as Point2].map((point) => rotated2(point, (quarter * Math.PI) / 2)))],
        ["a rack, whose teeth together are longer than its back", [...toothed(200, 10, 5, 20).reverse(), [0, 0], [200, 0]]],
        ["a rack with few large teeth", [...toothed(200, 200 / 3, 33, 40).reverse(), [0, 0], [200, 0]]],
        ["a strip with teeth on both edges", [...toothed(200, 10, 3, 12).reverse(), ...mirroredDown(toothed(200, 10, 3, 12)).reverse()]],
    ])("should run along the straight sides of %s, however it lies", (_, outline) => {
        // Act
        const off = [0, 0.4, Math.PI / 4, 2].map((turn) => offBy(longSide2(outline.map((point) => rotated2(point, turn))), turn));

        // Assert
        expect(Math.max(...off)).toBeLessThan(1e-12);
    });

    it.each<[string, Point2[]]>([
        ["a diamond", [[-150, 0], [0, -30], [150, 0], [0, 30]]],
        ["a kite", [[-100, 0], [0, -30], [200, 0], [0, 30]]],
        ["a leg that tapers on both sides", [[0, -30], [700, -15], [700, 15], [0, 30]]],
        ["a tall triangle", [[0, -40], [300, 0], [0, 40]]],
    ])("should run between the two long sides of %s, which mirror each other", (_, outline) => {
        // Act
        const off = [0, 0.4, Math.PI / 4, 2].map((turn) => offBy(longSide2(outline.map((point) => rotated2(point, turn))), turn));

        // Assert
        expect(Math.max(...off)).toBeLessThan(1e-12);
    });

    it.each([3, 5, 6, 7, 8])("should follow one side of a shape with %i equal ones, which has no long way", (corners) => {
        // Arrange
        const outline = Array.from({ length: corners }, (_, at): Point2 => rotated2([50, 0], (2 * Math.PI * at) / corners));

        // Act
        const found = longSide2(outline);
        const off = outline.map((corner, at) => outline[(at + 1) % corners]!.map((value, axis) => value - corner[axis]!)).map(([x, y]) => offBy(found, Math.atan2(y!, x!)));

        // Assert
        expect(Math.min(...off, ...off.map((each) => Math.sqrt(1 - Math.min(1, each ** 2))))).toBeLessThan(1e-6);
    });

    it("should take the long side of the smallest rectangle round an outline that is all curves", () => {
        // Arrange
        const ellipse = arc([0, 0], 1, 0, 2 * Math.PI, 720).map(([x, y]) => rotated2([50 * x, 20 * y], 0.7));

        // Act
        const found = longSide2(ellipse);

        // Assert
        expect(offBy(found, 0.7)).toBeLessThan(0.01);
    });

    it("should not be turned by fine teeth cut into an outline that is all curves", () => {
        // Arrange
        const curve = arc([0, 0], 1, -0.8 * Math.PI, 0.8 * Math.PI, 360).map(([x, y]): Point2 => [50 * x, 20 * y]);
        const [x, top] = curve[curve.length - 1]!;
        const teeth = Array.from({ length: 10 }, (_, tooth): Point2[] => [[x, top - (tooth * top) / 5], [x + top / 10, top - ((tooth + 0.5) * top) / 5]]).flat().slice(1);

        // Act
        const found = longSide2([...curve, ...teeth].map((point) => rotated2(point, 0.7)));

        // Assert
        expect(offBy(found, 0.7)).toBeLessThan(0.02);
    });

    it("should take the first of two equal sides, the one nearest the x axis, for a square", () => {
        // Act
        const found = longSide2([[0, 0], [50, 0], [50, 50], [0, 50]]);

        // Assert
        expect(offBy(found, 0)).toBeLessThan(1e-12);
    });

    it("should have no long side for points that hold no two places", () => {
        // Act
        const found = [longSide2([]), longSide2([[1, 1], [1, 1]])];

        // Assert
        expect(found).toEqual([undefined, undefined]);
    });
});
