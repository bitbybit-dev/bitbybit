import { describe, expect, it } from "vitest";
import { subdPlane } from "./create";
import { subdDissolveEdges } from "./dissolve";
import { subdInsertEdgeLoop } from "./loops";
import type { SubdCage, SubdCrease } from "./subd-types";
import { unitCube } from "./__test__/subd-samples";

const fromLowest = (corners: readonly number[]): number[] => {
    const start = corners.indexOf(Math.min(...corners));
    return [...corners.slice(start), ...corners.slice(0, start)];
};

const pairsOf = (creases: readonly SubdCrease[] | undefined): string[] => (creases ?? []).map((crease) => `${[crease.a, crease.b].sort().join(" ")} ${crease.sharpness}`);

const loopEdges = (cage: SubdCage, before: SubdCage): { a: string; b: string }[] => {
    const added = new Set(cage.pointIds!.filter((id) => !before.pointIds!.includes(id)));
    return cage.faces.flatMap((corners) => corners.map((point, at) => ({ a: cage.pointIds![point]!, b: cage.pointIds![corners[(at + 1) % corners.length]!]! })))
        .filter((edge) => added.has(edge.a) && added.has(edge.b) && edge.a < edge.b);
};

describe("dissolving edges", () => {
    it("should join the two faces beside an edge into one, under the id of the earlier face", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const joined = subdDissolveEdges(plane, [{ a: "p5", b: "p6" }]);

        // Assert
        expect(joined.faceIds).toEqual(["f0", "f1", "f2", "f3", "f5", "f6", "f7", "f8"]);
        expect(joined.faces[1]).toEqual([1, 2, 6, 10, 9, 5]);
        expect(joined.points).toEqual(plane.points);
    });

    it("should take an inserted edge loop away, with the points it left inside the cage, and carry a crease across them", () => {
        // Arrange
        const cube = { ...unitCube(), creases: [{ a: "p2", b: "p3", sharpness: 5 }] };
        const looped = subdInsertEdgeLoop(cube, { a: "p0", b: "p1" }, 0.3);

        // Act
        const back = subdDissolveEdges(looped, loopEdges(looped, cube));

        // Assert
        expect(loopEdges(looped, cube)).toHaveLength(4);
        expect(back.pointIds).toEqual(cube.pointIds);
        expect(back.points).toEqual(cube.points);
        expect(back.faceIds).toEqual(cube.faceIds);
        expect(back.faces.map(fromLowest)).toEqual(cube.faces.map(fromLowest));
        expect(pairsOf(back.creases)).toEqual(pairsOf(cube.creases));
    });

    it("should keep a point that stays on the open boundary with two edges, since it shapes the boundary", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 1, 2, 1);

        // Act
        const joined = subdDissolveEdges(plane, [{ a: "p2", b: "p3" }]);

        // Assert
        expect(joined.faces).toEqual([[0, 1, 3, 5, 4, 2]]);
        expect(joined.pointIds).toEqual(plane.pointIds);
    });

    it("should refuse an edge on the open boundary, a face with a hole and a face passing a point twice", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 3, 3, 3, 3);
        const ring = [["p1", "p5"], ["p2", "p6"], ["p6", "p7"], ["p10", "p11"], ["p10", "p14"], ["p9", "p13"], ["p8", "p9"], ["p4", "p5"]].map(([a, b]) => ({ a: a!, b: b! }));

        // Act & Assert
        expect(() => subdDissolveEdges(plane, [{ a: "p0", b: "p1" }])).toThrow(expect.objectContaining({ property: "edges", message: "`edges[0]` lies on an open boundary, with one face beside it; dissolving an edge joins the two faces beside it." }));
        expect(() => subdDissolveEdges(plane, ring)).toThrow("Dissolving `edges` would join the faces around \"f0\" into one with a hole in it; a face has one outline.");
        expect(() => subdDissolveEdges(plane, [{ a: "p1", b: "p5" }, { a: "p5", b: "p6" }, { a: "p5", b: "p9" }])).toThrow("Dissolving `edges` would join the faces around \"f0\" into one that passes \"p4\" twice; dissolve the edges that meet there too, or fewer.");
    });

    it("should put the joined face into every tag that held a face it was joined from, once", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 3, 3, 3, 3), tags: { later: ["f4"], earlier: ["f1"], both: ["f4", "f1", "f0"] } };

        // Act
        const joined = subdDissolveEdges(plane, [{ a: "p5", b: "p6" }]);

        // Assert
        expect(joined.tags).toEqual({ later: ["f1"], earlier: ["f1"], both: ["f1", "f0"] });
    });
});
