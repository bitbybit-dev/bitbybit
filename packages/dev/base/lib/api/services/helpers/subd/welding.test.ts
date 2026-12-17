import { describe, expect, it } from "vitest";
import { subdBox, subdPlane } from "./create";
import { subdInfo } from "./info";
import { subdCollapseEdges, subdDeleteFaces, subdMergePoints, subdWeldPoints } from "./welding";
import type { SubdCage } from "./subd-types";
import { unitCube } from "./__test__/subd-samples";

const twoTriangles = (): SubdCage => ({
    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    faces: [[0, 1, 2], [3, 4, 5]],
    creases: [{ a: "p3", b: "p4", sharpness: 2 }],
    corners: ["p5"],
});

describe("welding points", () => {
    it("should merge points that agree within the tolerance into the first, keeping its id and renaming creases and corners", () => {
        // Arrange
        const cage = twoTriangles();

        // Act
        const welded = subdWeldPoints(cage, undefined, 1e-7);

        // Assert
        expect(welded).toEqual({
            points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
            faces: [[0, 1, 2], [1, 3, 2]],
            pointIds: ["p0", "p1", "p2", "p4"],
            faceIds: ["f0", "f1"],
            creases: [{ a: "p1", b: "p4", sharpness: 2 }],
            corners: ["p2"],
        });
        expect(subdInfo(welded).boundaryLoops).toHaveLength(1);
    });

    it("should weld only among the points named, leaving others that agree apart", () => {
        // Arrange
        const cage = { ...twoTriangles(), points: [...twoTriangles().points, [1, 0, 0], [1, -1, 0], [2, -1, 0]], faces: [[0, 1, 2], [3, 4, 5], [6, 7, 8]] };

        // Act
        const some = subdWeldPoints(cage, ["p5", "p1", "p2", "p3"], 1e-7);
        const none = subdWeldPoints(cage, ["p0", "p1", "p2"], 1e-7);

        // Assert
        expect(some.pointIds).toEqual(["p0", "p1", "p2", "p4", "p6", "p7", "p8"]);
        expect(some.points[4]).toEqual([1, 0, 0]);
        expect(none.pointIds).toEqual(cage.points.map((_, at) => `p${at}`));
        expect(() => subdWeldPoints(cage, undefined, 1e-7)).toThrow(/^Welding the points would leave the faces around "p1" in 2 separate fans/);
    });

    it("should drop a face welded to fewer than three points, and refuse a weld that leaves no face", () => {
        // Arrange
        const strip: SubdCage = { points: [[0, 0, 0], [1, 0, 0], [1.01, 1, 0], [0, 1, 0], [1, 1, 0]], faces: [[0, 1, 4, 3], [1, 2, 4]] };

        // Act
        const welded = subdWeldPoints(strip, ["p4", "p2"], 0.1);

        // Assert
        expect(welded.faceIds).toEqual(["f0"]);
        expect(welded.pointIds).toEqual(["p0", "p1", "p2", "p3"]);
        expect(welded.points[2]).toEqual([1.01, 1, 0]);
        expect(() => subdWeldPoints(strip, undefined, 5)).toThrow(expect.objectContaining({ property: "ids", message: "Welding the points would leave no face; a cage keeps at least one." }));
        expect(() => subdWeldPoints(strip, undefined, 0)).toThrow("`tolerance` must be a finite number above 0; it is 0.");
    });
});

describe("deleting faces", () => {
    it("should remove the faces with the points no other face uses, and their tags, creases and corners", () => {
        // Arrange
        const cage = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { a: ["f0", "f1"] }, creases: [{ a: "p0", b: "p1", sharpness: 1 }, { a: "p4", b: "p5", sharpness: 1 }], corners: ["p0", "p8"] };

        // Act
        const deleted = subdDeleteFaces(cage, ["f0"]);

        // Assert
        expect(deleted.pointIds).toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]);
        expect(deleted.faceIds).toEqual(["f1", "f2", "f3"]);
        expect(deleted.tags).toEqual({ a: ["f1"] });
        expect(deleted.creases).toEqual([{ a: "p4", b: "p5", sharpness: 1 }]);
        expect(deleted.corners).toEqual(["p8"]);
    });

    it("should open a closed cage and refuse to leave no face or faces meeting only at a point", () => {
        // Arrange
        const box = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });
        const plane = subdPlane([0, 0, 0], 2, 2, 2, 2);

        // Act
        const opened = subdDeleteFaces(box, ["f3"]);

        // Assert
        expect(subdInfo(opened)).toMatchObject({ closed: false, faceCount: 5, pointCount: 8 });
        expect(() => subdDeleteFaces(plane, plane.faceIds)).toThrow("Deleting `faces` would leave no face; a cage keeps at least one.");
        expect(() => subdDeleteFaces(plane, ["f1", "f2"])).toThrow("Deleting `faces` would leave the faces around \"p4\" in 2 separate fans that meet only at that point; the cage must be one surface around each of its points.");
    });
});

describe("merging points and collapsing edges", () => {
    it("should merge the points named into the first, at their middle, turning the faces beside the edge between them into triangles", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p3", b: "p7", sharpness: 3 }], corners: ["p3"] };

        // Act
        const merged = subdMergePoints(cage, ["p1", "p3"]);

        // Assert
        expect(merged).toEqual({
            points: [[-1, -1, -1], [-1, 0, 1], [-1, 1, -1], [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1]],
            faces: [[1, 2, 0], [3, 5, 6, 4], [3, 4, 1, 0], [2, 1, 6, 5], [2, 5, 3, 0], [4, 6, 1]],
            pointIds: ["p0", "p1", "p2", "p4", "p5", "p6", "p7"],
            faceIds: ["f0", "f1", "f2", "f3", "f4", "f5"],
            creases: [{ a: "p1", b: "p7", sharpness: 3 }],
            corners: ["p1"],
        });
    });

    it("should refuse a merge that pinches the cage to a point between faces", () => {
        // Arrange
        const strip = subdPlane([0, 0, 0], 2, 1, 2, 1);

        // Act & Assert
        expect(() => subdMergePoints(strip, ["p3", "p2"])).toThrow(/^Merging `ids` would leave the faces around "p3" in 2 separate fans/);
    });

    it("should collapse each run of joined edges into its own middle, keeping the first point each run names", () => {
        // Arrange
        const cage = { ...subdPlane([0, 0, 0], 3, 3, 3, 3), creases: [{ a: "p2", b: "p6", sharpness: 2 }], corners: ["p10"] };

        // Act
        const collapsed = subdCollapseEdges(cage, [{ a: "p5", b: "p6" }, { a: "p9", b: "p10" }, { a: "p10", b: "p6" }, { a: "p1", b: "p0" }]);

        // Assert
        expect(collapsed.pointIds).toEqual(["p1", "p2", "p3", "p4", "p5", "p7", "p8", "p11", "p12", "p13", "p14", "p15"]);
        collapsed.points[collapsed.pointIds!.indexOf("p5")]!.forEach((value) => expect(value).toBeCloseTo(0, 15));
        expect(collapsed.points[0]).toEqual([-1.5, 0, -1]);
        expect(collapsed.faceIds).toEqual(["f0", "f1", "f2", "f3", "f5", "f6", "f7", "f8"]);
        expect(subdInfo(collapsed).boundaryLoops).toHaveLength(1);
        expect(collapsed.creases).toEqual([{ a: "p2", b: "p5", sharpness: 2 }]);
        expect(collapsed.corners).toEqual(["p5"]);
    });

    it("should refuse fewer than two points to merge, and a merge that would make a face visit a point twice", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 2, 1, 2, 1);

        // Act & Assert
        expect(() => subdMergePoints(cage, ["p0"])).toThrow(expect.objectContaining({ property: "ids", message: "`ids` names one point; merging joins at least 2." }));
        expect(() => subdMergePoints(cage, [])).toThrow("`ids` names no point; merging joins at least 2.");
        expect(() => subdMergePoints(cage, ["p0", "p3"])).toThrow(/^Merging `ids` would make face "f0" visit "p0" twice/);
        expect(() => subdCollapseEdges(cage, [{ a: "p0", b: "p3" }])).toThrow(/share no edge/);
    });
});
