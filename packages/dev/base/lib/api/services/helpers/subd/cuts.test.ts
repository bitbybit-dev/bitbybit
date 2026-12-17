import { describe, expect, it } from "vitest";
import { subdPlane } from "./create";
import { subdSplitEdges, subdConnectPoints } from "./cuts";
import { unitCube } from "./__test__/subd-samples";

describe("splitting edges", () => {
    it("should put a point on each edge at the ratio from its first point, in every face beside it, and split its crease in two", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p3", b: "p1", sharpness: 4 }] };

        // Act
        const split = subdSplitEdges(cage, [{ a: "p1", b: "p3" }, { a: "p0", b: "p4" }], 0.25);

        // Assert
        expect(split.pointIds!.slice(8)).toEqual(["p1-p3", "p0-p4"]);
        expect(split.points.slice(8)).toEqual([[-1, -0.5, 1], [-0.5, -1, -1]]);
        expect(split.faces.slice(0, 3)).toEqual([[1, 8, 3, 2, 0], [4, 6, 7, 5], [4, 5, 1, 0, 9]]);
        expect(split.faces[5]).toEqual([1, 5, 7, 3, 8]);
        expect(split.creases).toEqual([{ a: "p3", b: "p1-p3", sharpness: 4 }, { a: "p1-p3", b: "p1", sharpness: 4 }]);
    });

    it("should refuse a ratio at either end of the edge", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdSplitEdges(cage, [{ a: "p1", b: "p3" }], 1)).toThrow(expect.objectContaining({ property: "ratio" }));
        expect(() => subdSplitEdges(cage, [{ a: "p1", b: "p3" }], 0)).toThrow(expect.objectContaining({ property: "ratio" }));
    });
});

describe("connecting points across faces", () => {
    it("should cut a face in two between two of its points, the new half joining the tags of the face it came from", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { side: ["f0"] } };

        // Act
        const cut = subdConnectPoints(cage, ["p1", "p2"]);

        // Assert
        expect(cut.faces[0]).toEqual([1, 3, 2]);
        expect(cut.faces[6]).toEqual([2, 0, 1]);
        expect(cut.faceIds![6]).toBe("f0.k");
        expect(cut.tags).toEqual({ side: ["f0", "f0.k"] });
    });

    it("should cut along a path of points, across one face at a time, passing over a step along an existing edge", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const cut = subdConnectPoints(plane, ["p0", "p5", "p6", "p11"]);

        // Assert
        expect(cut.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f0.k", "f5.k"]);
        expect(cut.faces[0]).toEqual([0, 1, 5]);
        expect(cut.faces[9]).toEqual([5, 4, 0]);
        expect(cut.faces[5]).toEqual([6, 7, 11]);
        expect(cut.faces[10]).toEqual([11, 10, 6]);
    });

    it("should close a cut that ends where it starts, cutting each face it crosses once", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const cut = subdConnectPoints(plane, ["p1", "p4", "p9", "p6", "p1"]);

        // Assert
        expect(cut.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f0.k", "f3.k", "f4.k", "f1.k"]);
        expect([cut.faces[0], cut.faces[9]]).toEqual([[1, 5, 4], [4, 0, 1]]);
        expect(cut.points).toEqual(plane.points);
    });

    it("should refuse a step between points that share no face, a point named twice in a row and fewer than two points", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act & Assert
        expect(() => subdConnectPoints(plane, ["p0", "p10"])).toThrow(expect.objectContaining({ property: "ids", message: "`ids[0]` and `ids[1]`, \"p0\" and \"p10\", share no face; each step of a cut runs across one face." }));
        expect(() => subdConnectPoints(plane, ["p0", "p0"])).toThrow("`ids[1]` names \"p0\" again, right after itself; each step of a cut joins two points.");
        expect(() => subdConnectPoints(plane, ["p0"])).toThrow("`ids` is not a list of at least two point ids.");
        expect(() => subdConnectPoints(plane, ["p0", "q"])).toThrow("`ids[1]` is \"q\", which names no point of the cage.");
    });
});
