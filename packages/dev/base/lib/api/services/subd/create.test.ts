import { describe, expect, it } from "vitest";
import type { Base } from "../../inputs/base-inputs";
import { InputError } from "../../kernel-calls";
import { Subd } from "./subd";

type Point3 = Base.Point3;

const subd = new Subd();

const extentOf = (points: readonly Point3[], axis: number): [number, number] => [Math.min(...points.map((point) => point[axis]!)), Math.max(...points.map((point) => point[axis]!))];

describe("subd.create", () => {
    it("should make a cube of side 2 centered on the origin from a box with every default", () => {
        // Act
        const cage = subd.create.box({});

        // Assert
        expect(cage.points).toHaveLength(8);
        expect(cage.faces).toHaveLength(6);
        expect([0, 1, 2].map((axis) => extentOf(cage.points, axis))).toEqual([[-1, 1], [-1, 1], [-1, 1]]);
        expect(cage.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
    });

    it("should size a box by width along X, height along Y and length along Z", () => {
        // Act
        const cage = subd.create.box({ center: [1, 1, 1], width: 2, height: 4, length: 6, lengthSpans: 2 });

        // Assert
        expect([0, 1, 2].map((axis) => extentOf(cage.points, axis))).toEqual([[0, 2], [-1, 3], [-2, 4]]);
        expect(cage.faces).toHaveLength(10);
    });

    it("should make a plane of side 2, a cylinder of 8 faces around and two caps, a sphere and a torus from their defaults", () => {
        // Act
        const plane = subd.create.plane({});
        const cylinder = subd.create.cylinder({});
        const sphere = subd.create.sphere({});
        const torus = subd.create.torus({});

        // Assert
        expect(plane.faces).toEqual([[0, 1, 3, 2]]);
        expect(cylinder.faces).toHaveLength(10);
        expect(extentOf(cylinder.points, 1)).toEqual([0, 2]);
        expect(sphere.faces).toHaveLength(24);
        sphere.points.forEach((point) => expect(Math.hypot(...point)).toBeCloseTo(1, 12));
        expect(torus.faces).toHaveLength(72);
    });

    it("should give the box, plane, cylinder, sphere and torus texture coordinates only when asked", () => {
        // Act
        const asked = [subd.create.box({ uvs: true }), subd.create.plane({ uvs: true }), subd.create.cylinder({ uvs: true }), subd.create.sphere({ uvs: true }), subd.create.torus({ uvs: true })];
        const plain = [subd.create.box({}), subd.create.plane({}), subd.create.cylinder({}), subd.create.sphere({}), subd.create.torus({})];

        // Assert
        expect(asked.map((cage) => cage.uvs?.coordinates.length)).toEqual([14, 4, 9 * 2 + 8 + 8, 26 + 2 * 3 + 3, 13 * 7]);
        expect(plain.some((cage) => "uvs" in cage)).toBe(false);
    });

    it("should leave the ends of a tube open unless asked to close them", () => {
        // Arrange
        const ring = (y: number): Point3[] => [[1, y, 0], [0, y, -1], [-1, y, 0], [0, y, 1]];

        // Act
        const open = subd.create.fromRings({ rings: [ring(0), ring(1)] });
        const closed = subd.create.fromRings({ rings: [ring(0), ring(1)], capStart: true, capEnd: true });

        // Assert
        expect(open.faces).toHaveLength(4);
        expect(closed.faces).toHaveLength(6);
    });

    it("should join a grid of points into an open sheet by default, and into a tube when closed along V", () => {
        // Arrange
        const grid: Point3[][] = [0, 1, 2].map((i) => [0, 1, 2, 3].map((j): Point3 => [Math.cos(j * Math.PI / 2), i, Math.sin(j * Math.PI / 2)]));

        // Act
        const sheet = subd.create.fromGrid({ grid });
        const tube = subd.create.fromGrid({ grid, closedV: true });

        // Assert
        expect(sheet.points).toHaveLength(12);
        expect(sheet.faces).toHaveLength(2 * 3);
        expect(sheet.faces[0]).toEqual([0, 4, 5, 1]);
        expect(tube.faces).toHaveLength(2 * 4);
        expect(tube.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7"]);
        expect(subd.create.fromGrid({ grid, closedU: true, closedV: true }).faces).toHaveLength(3 * 4);
        expect(() => subd.create.fromGrid({ grid: [grid[0]!] })).toThrow(expect.objectContaining({ property: "grid" }));
    });

    it("should check a cage given directly and make cages from meshes and polygons", () => {
        // Act
        const cage = subd.create.cage({ points: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [[0, 2, 1]], pointIds: ["a", "b", "c"] });
        const fromMesh = subd.create.fromIndexedMesh({ mesh: { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], indices: [0, 2, 1] } });
        const fromPolygons = subd.create.fromPolygons({ polygons: [[[0, 0, 0], [0, 0, 1], [1, 0, 0]], [[1, 0, 0], [0, 0, 1], [1, 0, 1 + 1e-9]]] });

        // Assert
        expect(cage.pointIds).toEqual(["a", "b", "c"]);
        expect(cage.faceIds).toEqual(["f0"]);
        expect(fromMesh.faces).toEqual([[0, 2, 1]]);
        expect(fromPolygons.points).toHaveLength(4);
    });

    it("should refuse values out of range, naming the property", () => {
        // Act & Assert
        expect(() => subd.create.box({ widthSpans: 0 })).toThrow(expect.objectContaining({ property: "widthSpans" }));
        expect(() => subd.create.box({ height: -1 })).toThrow(expect.objectContaining({ property: "height" }));
        expect(() => subd.create.plane({ lengthSpans: 1.5 })).toThrow(expect.objectContaining({ property: "lengthSpans" }));
        expect(() => subd.create.cylinder({ aroundSpans: 2 })).toThrow(expect.objectContaining({ property: "aroundSpans" }));
        expect(() => subd.create.sphere({ spans: 65 })).toThrow(expect.objectContaining({ property: "spans" }));
        expect(() => subd.create.torus({ minorRadius: 3 })).toThrow(expect.objectContaining({ property: "minorRadius" }));
        expect(() => subd.create.fromRings({ rings: [] })).toThrow(expect.objectContaining({ property: "rings" }));
        expect(() => subd.create.fromPolygons({ polygons: [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]], tolerance: 0 })).toThrow(expect.objectContaining({ property: "tolerance" }));
        expect(() => subd.create.cage({ points: [[0, 0, 0]], faces: [[0, 0, 0]] })).toThrow(InputError);
        expect(() => subd.create.fromIndexedMesh({ mesh: { positions: [], indices: [] } })).toThrow(expect.objectContaining({ property: "mesh" }));
    });
});
