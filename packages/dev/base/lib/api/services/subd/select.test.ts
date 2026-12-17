import { describe, expect, it } from "vitest";
import { Subd } from "./subd";

const subd = new Subd();

describe("subd.select", () => {
    it("should choose faces facing up within 45 degrees and faces and points in the box from -1 to 1 when those are left out", () => {
        // Arrange
        const cage = subd.create.box({ widthSpans: 2, heightSpans: 2, lengthSpans: 2 });
        const big = subd.create.box({ width: 6, height: 6, length: 6 });

        // Act
        const up = subd.select.facesFacing({ cage });
        const inside = subd.select.facesInBox({ cage: big });
        const points = subd.select.pointsInBox({ cage: big });
        const edges = subd.select.edgesInBox({ cage });

        // Assert
        expect(up).toHaveLength(4);
        expect(subd.select.pointsOfFaces({ cage, faces: up }).map((id) => cage.points[cage.pointIds!.indexOf(id)]![1])).toEqual(Array(9).fill(1));
        expect(inside).toEqual([]);
        expect(points).toEqual([]);
        expect(edges).toHaveLength(48);
    });

    it("should give faces by tag and by id in the cage's order, and the points and edges of faces", () => {
        // Arrange
        const box = subd.create.box({});
        const cage = subd.edit.tagFaces({ cage: box, tag: "sides", faces: ["f1", "f0"] });

        // Act
        const tagged = subd.select.facesTagged({ cage, tag: "sides" });
        const byIds = subd.select.facesByIds({ cage, faces: ["f3", "f1"] });
        const points = subd.select.pointsOfFaces({ cage, faces: ["f3"] });
        const edges = subd.select.edgesOfFaces({ cage, faces: ["f3"] });

        // Assert
        expect(tagged).toEqual(["f0", "f1"]);
        expect(byIds).toEqual(["f1", "f3"]);
        expect(points).toEqual(["p2", "p3", "p6", "p7"]);
        expect(edges).toHaveLength(4);
    });

    it("should give the faces and the edges that the points given close", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act
        const faces = subd.select.facesOfPoints({ cage, points: ["p2", "p3", "p6", "p7"] });
        const edges = subd.select.edgesOfPoints({ cage, points: ["p2", "p3", "p6", "p7"] });
        const none = subd.select.facesOfPoints({ cage, points: ["p2", "p3", "p6"] });

        // Assert
        expect(faces).toEqual(["f3"]);
        expect(edges).toEqual(subd.select.edgesOfFaces({ cage, faces: ["f3"] }));
        expect(none).toEqual([]);
    });

    it("should walk loops and rings, grow by one step when no steps are given, and outline faces", () => {
        // Arrange
        const torus = subd.create.torus({});
        const plane = subd.create.plane({ widthSpans: 3, lengthSpans: 3 });

        // Act
        const loop = subd.select.edgeLoop({ cage: torus, edge: { a: "p0", b: "p1" } });
        const ring = subd.select.edgeRing({ cage: torus, edge: { a: "p0", b: "p1" } });
        const grown = subd.select.grow({ cage: plane, faces: ["f4"] });
        const outline = subd.select.boundaryOf({ cage: plane, faces: ["f4"] });

        // Assert
        expect(loop).toEqual([0, 1, 2, 3, 4, 5].map((at) => ({ a: `p${at}`, b: `p${(at + 1) % 6}` })));
        expect(ring).toEqual(Array.from({ length: 12 }, (_, at) => ({ a: `p${at * 6}`, b: `p${at * 6 + 1}` })));
        expect(grown).toEqual(["f1", "f3", "f4", "f5", "f7"]);
        expect(outline).toEqual([{ a: "p5", b: "p6" }, { a: "p6", b: "p10" }, { a: "p10", b: "p9" }, { a: "p9", b: "p5" }]);
    });

    it("should shrink faces and grow and shrink points by one step when no steps are given", () => {
        // Arrange
        const plane = subd.create.plane({ widthSpans: 3, lengthSpans: 3 });

        // Act
        const shrunk = subd.select.shrink({ cage: plane, faces: ["f1", "f3", "f4", "f5", "f7"] });
        const grown = subd.select.growPoints({ cage: plane, points: ["p5"] });
        const kept = subd.select.shrinkPoints({ cage: plane, points: ["p0", "p1", "p4", "p5"] });

        // Assert
        expect(shrunk).toEqual(["f4"]);
        expect(grown).toEqual(["p1", "p4", "p5", "p6", "p9"]);
        expect(kept).toEqual(["p0"]);
        expect(() => subd.select.growPoints({ cage: plane, points: ["p0"], steps: 1025 })).toThrow(expect.objectContaining({ property: "steps" }));
    });

    it("should refuse a tag the cage lacks and a direction with no length", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act & Assert
        expect(() => subd.select.facesTagged({ cage, tag: "lid" })).toThrow(expect.objectContaining({ property: "tag" }));
        expect(() => subd.select.facesFacing({ cage, direction: [0, 0, 0] })).toThrow(expect.objectContaining({ property: "direction" }));
    });
});
