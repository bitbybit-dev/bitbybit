import { describe, expect, it } from "vitest";
import { checkedCage } from "./cage";
import { subdBox, subdPlane } from "./create";
import { subdInfo } from "./info";
import { subdMirror, subdSymmetrize } from "./symmetry";
import { subdDeleteFaces } from "./welding";
import type { SubdCage } from "./subd-types";

const X_PLANE = { origin: [0, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] };

const halfBox = (): SubdCage => subdDeleteFaces(subdBox([1, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 }), ["f0"]);

const pointNamed = (cage: SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

describe("mirroring a cage", () => {
    it("should add a mirror image sharing the points on the plane, closing an open half into one surface", () => {
        // Arrange
        const cage = halfBox();

        // Act
        const mirrored = subdMirror(cage, X_PLANE, 0.001);

        // Assert
        expect(mirrored.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p4.m", "p5.m", "p6.m", "p7.m"]);
        expect(mirrored.faceIds).toEqual(["f1", "f2", "f3", "f4", "f5", "f1.m", "f2.m", "f3.m", "f4.m", "f5.m"]);
        expect(pointNamed(mirrored, "p7.m")).toEqual([-2, 1, 1]);
        expect(mirrored.symmetry).toEqual(X_PLANE);
        expect(subdInfo(mirrored)).toMatchObject({ closed: true, quadsOnly: true, eulerCharacteristic: 2 });
    });

    it("should mirror creases, corners and tags, keeping one of each on the plane", () => {
        // Arrange
        const cage = { ...halfBox(), creases: [{ a: "p0", b: "p1", sharpness: 2 }, { a: "p4", b: "p5", sharpness: 1 }], corners: ["p0", "p6"], tags: { top: ["f3"] } };

        // Act
        const mirrored = subdMirror(cage, X_PLANE, 0.001);

        // Assert
        expect(mirrored.creases).toEqual([{ a: "p0", b: "p1", sharpness: 2 }, { a: "p4", b: "p5", sharpness: 1 }, { a: "p4.m", b: "p5.m", sharpness: 1 }]);
        expect(mirrored.corners).toEqual(["p0", "p6", "p6.m"]);
        expect(mirrored.tags).toEqual({ top: ["f3", "f3.m"] });
    });

    it("should snap points within the tolerance onto the plane, and use the cage's own symmetry when no plane is given", () => {
        // Arrange
        const cage = { ...halfBox(), symmetry: X_PLANE };
        const nearly = { ...cage, points: cage.points.map((point) => (point[0] === 0 ? [0.0004, point[1], point[2]] : point)) };

        // Act
        const mirrored = subdMirror(nearly, undefined, 0.001);

        // Assert
        expect(mirrored.points.slice(0, 4).map((point) => point[0])).toEqual([0, 0, 0, 0]);
        expect(mirrored.points).toHaveLength(12);
        expect(() => checkedCage(mirrored, "cage.")).not.toThrow();
    });

    it("should refuse a missing plane, and a face lying in the plane", () => {
        // Arrange
        const flat = subdPlane([0, 0, 0], 2, 2, 1, 1);

        // Act & Assert
        expect(() => subdMirror(halfBox(), undefined, 0.001)).toThrow(expect.objectContaining({ property: "plane", message: "`plane` is left out and the cage has no `symmetry`; give the plane to mirror in." }));
        expect(() => subdMirror(flat, { origin: [0, 0, 0], normal: [0, 1, 0] }, 0.001)).toThrow("Mirroring the cage would mirror face \"f0\" onto itself, since it lies in the plane.");
        expect(() => subdMirror(halfBox(), X_PLANE, -1)).toThrow("`tolerance` must be a finite number above 0; it is -1.");
    });
});

describe("symmetrizing a cage", () => {
    it("should keep the side the normal points to and replace the other with its mirror image", () => {
        // Arrange
        const cage = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 2, heightSpans: 1, lengthSpans: 1 });
        const lopsided = { ...cage, points: cage.points.map((point) => (point[0] > 0 ? [point[0] * 3, point[1], point[2]] : point)) };

        // Act
        const symmetric = subdSymmetrize(lopsided, { origin: [0, 0, 0], normal: [-1, 0, 0] }, 0.001);

        // Assert
        expect(symmetric.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p0.m", "p1.m", "p2.m", "p3.m"]);
        expect(symmetric.faceIds).toEqual(["f0", "f2", "f4", "f6", "f8", "f0.m", "f2.m", "f4.m", "f6.m", "f8.m"]);
        expect(symmetric.points.slice(8)).toEqual(symmetric.points.slice(0, 4).map((point) => [-point[0], point[1], point[2]]));
        expect(symmetric.symmetry).toEqual({ origin: [0, 0, 0], normal: [-1, 0, 0] });
        expect(subdInfo(symmetric).closed).toBe(true);
    });

    it("should refuse a face that crosses the plane", () => {
        // Arrange
        const cage = subdBox([0.5, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });

        // Act & Assert
        expect(() => subdSymmetrize(cage, X_PLANE, 0.001)).toThrow("Symmetrizing the cage would cut face \"f2\", which crosses the plane; split the cage along the plane first, with an edge loop.");
    });
});
