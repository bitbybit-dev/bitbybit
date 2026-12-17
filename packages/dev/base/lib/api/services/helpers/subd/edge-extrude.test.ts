import { describe, expect, it } from "vitest";
import { subdPlane } from "./create";
import { subdExtrudeEdges } from "./edge-extrude";
import { subdInfo } from "./info";

describe("extruding edges on an open boundary", () => {
    it("should grow a strip of new faces outward in the faces beside the edges, sharing a point where two edges meet", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 1, 2, 1), tags: { top: ["f0"] } };

        // Act
        const grown = subdExtrudeEdges(plane, [{ a: "p1", b: "p3" }, { a: "p5", b: "p3" }], 0.5, undefined, "lip");

        // Assert
        expect(grown.pointIds!.slice(6)).toEqual(["p1.x", "p3.x", "p5.x"]);
        expect(grown.points.slice(6)).toEqual([[-1, 0, 1], [0, 0, 1], [1, 0, 1]]);
        expect(grown.faces.slice(2)).toEqual([[3, 1, 6, 7], [5, 3, 7, 8]]);
        expect(grown.faceIds!.slice(2)).toEqual(["f0.e1", "f1.e1"]);
        expect(grown.tags).toEqual({ top: ["f0"], lip: ["f0.e1", "f1.e1"] });
        expect(subdInfo(grown).boundaryLoops).toHaveLength(1);
    });

    it("should keep the strip as wide at a corner as along its edges, and move every new point one way when a direction is given", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 1, 2, 1);

        // Act
        const cornered = subdExtrudeEdges(plane, [{ a: "p0", b: "p1" }, { a: "p1", b: "p3" }], 0.5, undefined, undefined);
        const walled = subdExtrudeEdges(plane, [{ a: "p0", b: "p1" }], 2, [0, 1, 0], undefined);

        // Assert
        expect(cornered.points[cornered.pointIds!.indexOf("p1.x")]!.map((value) => Number(value.toFixed(12)))).toEqual([-1.5, 0, 1]);
        expect(walled.points.slice(6)).toEqual([[-1, 2, -0.5], [-1, 2, 0.5]]);
    });

    it("should refuse an edge between two faces and a direction of no length", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 1, 2, 1);

        // Act & Assert
        expect(() => subdExtrudeEdges(plane, [{ a: "p2", b: "p3" }], 1, undefined, undefined)).toThrow(expect.objectContaining({ property: "edges", message: "`edges[0]` lies between two faces; only an edge on an open boundary is extruded." }));
        expect(() => subdExtrudeEdges(plane, [{ a: "p0", b: "p1" }], 1, [0, 0, 0], undefined)).toThrow(expect.objectContaining({ property: "direction" }));
    });

    it("should grow the strip the other way for a negative distance, back over the faces or against the direction given", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const inward = subdExtrudeEdges(plane, [{ a: "p0", b: "p1" }], -1, undefined, undefined);
        const down = subdExtrudeEdges(plane, [{ a: "p0", b: "p1" }], -1, [0, 1, 0], undefined);

        // Assert
        expect(inward.points.slice(16)).toEqual([[-0.5, 0, -1.5], [-0.5, 0, -0.5]]);
        expect(inward.pointIds!.slice(16)).toEqual(["p0.x", "p1.x"]);
        expect(inward.faces.slice(9)).toEqual([[1, 0, 16, 17]]);
        expect(down.points.slice(16)).toEqual([[-1.5, -1, -1.5], [-1.5, -1, -0.5]]);
    });
});
