import { describe, expect, it } from "vitest";
import { subdPointAt } from "./address";
import { subdInfo } from "./info";
import { subdLimitPoints, subdToMesh } from "./limit";
import { subdSubdivideCage } from "./subdivided-cage";
import type { SubdCage } from "./subd-types";
import { bottleCage, boxOf486, creasedEverywhere, unitCube } from "./__test__/subd-samples";

const tetrahedron = (): SubdCage => ({
    points: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
    faces: [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]],
    creases: [{ a: "p0", b: "p1", sharpness: 2.5 }, { a: "p2", b: "p3", sharpness: 10 }],
    corners: ["p3"],
});

describe("subdividing a cage", () => {
    it("should give a cage whose limit surface at each level is the original's one level finer", () => {
        // Arrange
        const samples = [bottleCage(), tetrahedron(), { ...unitCube(), corners: ["p0", "p7"], creases: [{ a: "p0", b: "p1", sharpness: 1.5 }] }];

        // Act
        const finer = samples.map((cage) => subdSubdivideCage(cage, 1));

        // Assert
        samples.forEach((cage, at) => {
            expect(subdLimitPoints(finer[at], 1).slice(0, cage.points.length)).toEqual(subdLimitPoints(cage, 2));
            expect(subdToMesh(finer[at], 2)).toEqual(subdToMesh(cage, 3));
        });
    });

    it("should name the child quads as the surface addresses name the corner quads of the original's faces", () => {
        // Arrange
        const cage = bottleCage();
        const address = { face: "f3.1", u: 0.3, v: 0.7 };

        // Act
        const finer = subdSubdivideCage(cage, 2);

        // Assert
        expect(finer.faceIds).toContain("f3.1.2");
        expect(subdPointAt(finer, { face: "f3.1.2", u: 0.3, v: 0.7 }, 1)).toEqual(subdPointAt(subdSubdivideCage(cage, 1), { face: "f3.1.2", u: 0.3, v: 0.7 }, 2));
        expect(subdPointAt(subdSubdivideCage(cage, 1), address, 2)).toEqual(subdPointAt(cage, address, 3));
    });

    it("should keep the cage's ids, name edge points after their ends and face points after their face", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { top: ["f3"] } };

        // Act
        const finer = subdSubdivideCage(cage, 1);

        // Assert
        expect(subdInfo(finer)).toMatchObject({ pointCount: 26, faceCount: 24, closed: true, quadsOnly: true });
        expect(finer.pointIds!.slice(0, 8)).toEqual(cage.pointIds);
        expect(finer.pointIds).toContain("p1-p3");
        expect(finer.pointIds!.slice(-6)).toEqual(["f0.c", "f1.c", "f2.c", "f3.c", "f4.c", "f5.c"]);
        expect(finer.faceIds!.slice(0, 4)).toEqual(["f0.0", "f0.1", "f0.2", "f0.3"]);
        expect(finer.tags).toEqual({ top: ["f3.0", "f3.1", "f3.2", "f3.3"] });
    });

    it("should split each crease in two, one sharpness lower, dropping those that reach 0 and keeping infinite ones infinite", () => {
        // Arrange
        const cage = tetrahedron();

        // Act
        const once = subdSubdivideCage(cage, 1);
        const twice = subdSubdivideCage(cage, 2);
        const many = subdSubdivideCage({ ...unitCube(), creases: creasedEverywhere(unitCube(), 0.5) }, 1);

        // Assert
        expect(once.creases).toEqual([
            { a: "p0", b: "p0-p1", sharpness: 1.5 },
            { a: "p0-p1", b: "p1", sharpness: 1.5 },
            { a: "p2", b: "p2-p3", sharpness: 10 },
            { a: "p2-p3", b: "p3", sharpness: 10 },
        ]);
        expect(twice.creases!.map((crease) => crease.sharpness)).toEqual([0.5, 0.5, 0.5, 0.5, 10, 10, 10, 10]);
        expect(once.corners).toEqual(["p3"]);
        expect(many.creases).toBeUndefined();
    });

    it("should refuse levels outside 1 to 8 and levels that would make too many points", () => {
        // Act & Assert
        expect(() => subdSubdivideCage(unitCube(), 0)).toThrow(expect.objectContaining({ property: "levels" }));
        expect(() => subdSubdivideCage(unitCube(), 1.5)).toThrow(expect.objectContaining({ property: "levels" }));
        expect(() => subdSubdivideCage(boxOf486(), 8)).toThrow(/^`levels` is 8, which makes \d+ points from this cage; at most \d+ are made, so choose a lower level\.$/);
    });
});
