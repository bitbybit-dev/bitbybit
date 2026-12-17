import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { newellNormal } from "../geometry/triangulation";
import { nurbsSurface, surfaceNormalAt } from "../nurbs/surface-operations";
import { checkedCage } from "./cage";
import { subdBox, subdCage, subdCylinder, subdFromGrid, subdFromIndexedMesh, subdFromPolygons, subdFromRings, subdPlane, subdSphere, subdTorus } from "./create";
import { infoOf } from "./info";
import type { SubdCage } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const ORIGIN: Point3 = [0, 0, 0];

const outwardShare = (cage: SubdCage, center: Point3): number => {
    const flat = cage.points.flat();
    const outward = cage.faces.filter((face) => {
        const normal = newellNormal(flat, face);
        const middle = [0, 1, 2].map((axis) => face.reduce((sum, point) => sum + cage.points[point]![axis]!, 0) / face.length - center[axis]!);
        return normal[0] * middle[0]! + normal[1] * middle[1]! + normal[2] * middle[2]! > 0;
    });
    return outward.length / cage.faces.length;
};

const infoOfCage = (cage: SubdCage): ReturnType<typeof infoOf> => infoOf(checkedCage(cage, "cage."));

const wavyGrid = (rows: number, columns: number): Point3[][] => Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j): Point3 => [i, Math.sin(i + 2 * j), j]));

const ring = (radius: number, height: number, turn: 1 | -1): Point3[] => Array.from({ length: 6 }, (_, k) => [radius * Math.cos((turn * 2 * Math.PI * k) / 6), height, radius * Math.sin((turn * 2 * Math.PI * k) / 6)]);

describe("making subdivision cages", () => {
    it("should check a cage given directly and fill in its ids, keeping its creases, corners, tags and symmetry", () => {
        // Arrange
        const given = {
            points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] as Point3[],
            faces: [[0, 3, 2, 1]],
            corners: ["p2"],
            tags: { top: ["f0"] },
            symmetry: { origin: ORIGIN, normal: [1, 0, 0] as Point3 },
            creases: [{ a: "p0", b: "p1", sharpness: 4 }],
        };

        // Act
        const cage = subdCage(given);

        // Assert
        expect(cage).toEqual({ ...given, pointIds: ["p0", "p1", "p2", "p3"], faceIds: ["f0"] });
        expect(cage.points).not.toBe(given.points);
    });

    it("should make a box of six sides of faces facing out, sized and centered as asked", () => {
        // Act
        const cage = subdBox([1, 2, 3], { width: 4, height: 2, length: 6 }, { widthSpans: 2, heightSpans: 1, lengthSpans: 3 });

        // Assert
        expect(cage.faces).toHaveLength(2 * (2 * 1 + 1 * 3 + 2 * 3));
        expect(Math.min(...cage.points.map((point) => point[0]))).toBe(-1);
        expect(Math.max(...cage.points.map((point) => point[2]))).toBe(6);
        expect(outwardShare(cage, [1, 2, 3])).toBe(1);
        expect(infoOfCage(cage).closed).toBe(true);
    });

    it("should make a plane across X and Z facing up along Y", () => {
        // Act
        const cage = subdPlane(ORIGIN, 4, 2, 4, 2);

        // Assert
        expect(cage.points).toHaveLength(15);
        expect(cage.faces).toHaveLength(8);
        cage.faces.forEach((face) => expect(newellNormal(cage.points.flat(), face)[1]).toBeGreaterThan(0));
    });

    it("should make a closed cylinder standing on its center, and an open one with two boundaries", () => {
        // Act
        const capped = subdCylinder([0, 1, 0], 2, 3, 6, 2, true);
        const open = subdCylinder(ORIGIN, 2, 3, 6, 2, false);

        // Assert
        expect(capped.faces).toHaveLength(6 * 2 + 2);
        expect(outwardShare(capped, [0, 2.5, 0])).toBe(1);
        expect(Math.min(...capped.points.map((point) => point[1]))).toBe(1);
        expect(infoOfCage(open).boundaryLoops).toHaveLength(2);
    });

    it("should make a sphere cage with every point at the radius from the center", () => {
        // Act
        const cage = subdSphere([1, 1, 1], 3, 2);

        // Assert
        expect(cage.faces).toHaveLength(24);
        cage.points.forEach((point) => expect(Math.hypot(point[0] - 1, point[1] - 1, point[2] - 1)).toBeCloseTo(3, 12));
        expect(outwardShare(cage, [1, 1, 1])).toBe(1);
    });

    it("should make a torus with faces facing away from the middle of its tube", () => {
        // Act
        const cage = subdTorus(ORIGIN, 5, 1, 8, 4);
        const flat = cage.points.flat();

        // Assert
        expect(cage.faces).toHaveLength(32);
        cage.faces.forEach((face) => {
            const normal = newellNormal(flat, face);
            const middle = [0, 1, 2].map((axis) => face.reduce((sum, point) => sum + cage.points[point]![axis]!, 0) / 4);
            const toAxis = Math.hypot(middle[0]!, middle[2]!);
            const tube = [middle[0]! - (5 * middle[0]!) / toAxis, middle[1]!, middle[2]! - (5 * middle[2]!) / toAxis];
            expect(normal[0] * tube[0]! + normal[1] * tube[1]! + normal[2] * tube[2]!).toBeGreaterThan(0);
        });
    });

    it("should join rings into a tube facing out whichever way the rings run", () => {
        // Act
        const forward = subdFromRings([ring(2, 0, 1), ring(2, 2, 1), ring(1, 4, 1)], true, true);
        const backward = subdFromRings([ring(2, 0, -1), ring(2, 2, -1), ring(1, 4, -1)], true, true);

        // Assert
        expect(outwardShare(forward, [0, 2, 0])).toBe(1);
        expect(outwardShare(backward, [0, 2, 0])).toBe(1);
        expect(infoOfCage(forward).closed).toBe(true);
    });

    it("should refuse rings that are too few, too short or of different lengths", () => {
        // Act & Assert
        expect(() => subdFromRings([ring(1, 0, 1)], false, false)).toThrow(/a tube needs at least 2/);
        expect(() => subdFromRings([[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]]], false, false)).toThrow(/a ring holds at least 3/);
        expect(() => subdFromRings([ring(1, 0, 1), ring(1, 1, 1).slice(1)], false, false)).toThrow(/`rings\[1\]` holds 5 points/);
        expect(() => subdFromRings([ring(1, 0, 1), [...ring(1, 1, 1).slice(1), [0, Number.NaN, 0]]], false, false)).toThrow(expect.objectContaining({ property: "rings" }));
    });

    it("should join a grid row by row into four-sided faces, numbering point k by its row and column", () => {
        // Arrange
        const grid: Point3[][] = [[[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[2, 0, 0], [2, 0, 1]]];

        // Act
        const cage = subdFromGrid(grid, false, false);

        // Assert
        expect(cage.points).toEqual([[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 1], [2, 0, 0], [2, 0, 1]]);
        expect(cage.faces).toEqual([[0, 2, 3, 1], [2, 4, 5, 3]]);
        expect(cage.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
        expect(cage.faceIds).toEqual(["f0", "f1"]);
        expect(cage.points[0]).not.toBe(grid[0]![0]);
    });

    it("should face every grid face the way a NURBS surface with the grid as its control points faces", () => {
        // Arrange
        const grid = wavyGrid(4, 5);
        const surface = nurbsSurface({ degreeU: 1, degreeV: 1, poles: grid, periodicU: false, periodicV: false });

        // Act
        const cage = subdFromGrid(grid, false, false);

        // Assert
        expect(cage.faces).toHaveLength(3 * 4);
        cage.faces.forEach((face, at) => {
            const [row, column] = [Math.floor(at / 4), at % 4];
            const facing = newellNormal(cage.points.flat(), face);
            const normal = surfaceNormalAt(surface, row + 0.5, column + 0.5);
            expect(facing[0] * normal[0] + facing[1] * normal[1] + facing[2] * normal[2]).toBeGreaterThan(0);
        });
    });

    it("should join the last row to the first when closed along U, the last column when closed along V, and both into a closed cage", () => {
        // Arrange
        const grid = wavyGrid(3, 4);

        // Act
        const aroundU = subdFromGrid(grid, true, false);
        const aroundV = subdFromGrid(grid, false, true);
        const both = subdFromGrid(grid, true, true);

        // Assert
        expect(aroundU.faces).toHaveLength(3 * 3);
        expect(aroundU.faces[6]).toEqual([8, 0, 1, 9]);
        expect(aroundV.faces).toHaveLength(2 * 4);
        expect(aroundV.faces[3]).toEqual([3, 7, 4, 0]);
        expect(infoOfCage(aroundV).boundaryLoops).toHaveLength(2);
        expect(both.faces).toHaveLength(3 * 4);
        expect(infoOfCage(both).closed).toBe(true);
        expect(infoOfCage(both).eulerCharacteristic).toBe(0);
    });

    it("should refuse a grid with too few rows or columns, rows of different lengths, a bad point or a flag that is not one", () => {
        // Arrange
        const grid = wavyGrid(2, 3);

        // Act & Assert
        expect(() => subdFromGrid([grid[0]!], false, false)).toThrow("`grid` holds 1 row; a grid needs at least 2.");
        expect(() => subdFromGrid(grid, true, false)).toThrow("`grid` holds 2 rows; a grid needs at least 3 when `closedU` joins its last row to its first.");
        expect(() => subdFromGrid(wavyGrid(3, 1), false, false)).toThrow(/`grid\[0\]` holds 1 point; a row holds at least 2, and all rows together at most 1000000\./);
        expect(() => subdFromGrid(wavyGrid(3, 2), false, true)).toThrow(/a row holds at least 3 when `closedV` joins its last column to its first/);
        expect(() => subdFromGrid([grid[0]!, grid[1]!.slice(1)], false, false)).toThrow("`grid[1]` holds 2 points; every row holds as many as the first, 3.");
        expect(() => subdFromGrid([grid[0]!, [[0, 0, 0], [1, Number.NaN, 0], [2, 0, 0]]], false, false)).toThrow(expect.objectContaining({ property: "grid" }));
        expect(() => subdFromGrid("grid", false, false)).toThrow(expect.objectContaining({ property: "grid" }));
        expect(() => subdFromGrid(grid, "yes", false)).toThrow(expect.objectContaining({ property: "closedU" }));
        expect(() => subdFromGrid(grid, false, 1)).toThrow(expect.objectContaining({ property: "closedV" }));
    });

    it("should refuse a grid of more points than a cage holds", () => {
        // Arrange
        const row: Point3[] = Array.from({ length: 1001 }, (_, at): Point3 => [at, 0, 0]);
        const grid: Point3[][] = Array.from({ length: 1000 }, () => row);

        // Act & Assert
        expect(() => subdFromGrid(grid, false, false)).toThrow(/all rows together at most 1000000/);
    });

    it("should make a cage from a closed triangle mesh, one face per triangle", () => {
        // Arrange
        const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3] };

        // Act
        const cage = subdFromIndexedMesh(mesh);

        // Assert
        expect(cage.faces).toEqual([[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]]);
        expect(cage.points[3]).toEqual([0, 0, 1]);
        expect(infoOfCage(cage).eulerCharacteristic).toBe(2);
    });

    it("should refuse a mesh that is not one, naming `mesh`", () => {
        // Act & Assert
        expect(() => subdFromIndexedMesh({ positions: [0, 0], indices: [0, 1, 2] })).toThrow(expect.objectContaining({ property: "mesh" }));
        expect(() => subdFromIndexedMesh({ positions: [0, 0, 0], indices: [0, 1] })).toThrow(/three for each triangle/);
        expect(() => subdFromIndexedMesh({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2, 0, 1, 2] })).toThrow(/opposite directions/);
        expect(() => subdFromIndexedMesh(null)).toThrow(/is not an indexed mesh/);
    });

    it("should merge the shared corners of polygons into one point", () => {
        // Arrange
        const polygons: Point3[][] = [
            [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
            [[1, 0, 0], [1, 0, 1], [2, 0, 1], [2, 0, 0.00000001]],
        ];

        // Act
        const cage = subdFromPolygons(polygons, 1e-6);

        // Assert
        expect(cage.points).toHaveLength(6);
        expect(cage.faces).toEqual([[0, 1, 2, 3], [3, 2, 4, 5]]);
    });

    it("should refuse polygons with too few corners, and sizes, spans and radii out of range, naming each", () => {
        // Arrange
        const flat: number[] = [0, 0];

        // Act & Assert
        expect(() => subdFromPolygons([[[0, 0, 0], [1, 0, 0]]], 1e-7)).toThrow(expect.objectContaining({ property: "polygons" }));
        expect(() => subdFromPolygons([], 1e-7)).toThrow(/holds no polygons/);
        expect(() => subdFromPolygons([[[0, 0, 0], [1, 0, 0], [0, 1, 0]]], 0)).toThrow(expect.objectContaining({ property: "tolerance" }));
        expect(() => subdBox(ORIGIN, { width: 0, height: 1, length: 1 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 })).toThrow(expect.objectContaining({ property: "width" }));
        expect(() => subdBox(ORIGIN, { width: 1, height: 1, length: 1 }, { widthSpans: 1, heightSpans: 65, lengthSpans: 1 })).toThrow(expect.objectContaining({ property: "heightSpans" }));
        expect(() => subdPlane(flat as Point3, 1, 1, 1, 1)).toThrow(expect.objectContaining({ property: "center" }));
        expect(() => subdCylinder(ORIGIN, 1, 1, 2, 1, true)).toThrow(expect.objectContaining({ property: "aroundSpans" }));
        expect(() => subdSphere(ORIGIN, -1, 2)).toThrow(expect.objectContaining({ property: "radius" }));
        expect(() => subdTorus(ORIGIN, 1, 1, 8, 4)).toThrow(expect.objectContaining({ property: "minorRadius" }));
    });
});
