import { describe, expect, it } from "vitest";
import { checkedCage } from "./cage";
import { subdCylinder, subdPlane } from "./create";
import { subdInfo } from "./info";
import { subdInsertEdgeLoop } from "./loops";
import type { SubdCage } from "./subd-types";
import { unitCube } from "./__test__/subd-samples";

const FOLDED_SIZE = 4;
const FOLDED_CUT = 2;

const foldedGrid = (): SubdCage => {
    const keyOf = (i: number, j: number): string => (i === FOLDED_SIZE && j <= FOLDED_CUT ? `${j},${FOLDED_SIZE}` : `${i},${j}`);
    const index = new Map<string, number>();
    const points: [number, number, number][] = [];
    const pointAt = (i: number, j: number): number => {
        const key = keyOf(i, j);
        if (!index.has(key)) {
            index.set(key, points.length);
            points.push([i, j, 0]);
        }
        return index.get(key)!;
    };
    const faces: number[][] = [];
    for (let j = 0; j < FOLDED_SIZE; j++) {
        for (let i = 0; i < FOLDED_SIZE; i++) {
            if (i < FOLDED_CUT || j < FOLDED_CUT) {
                faces.push([pointAt(i, j), pointAt(i + 1, j), pointAt(i + 1, j + 1), pointAt(i, j + 1)]);
            }
        }
    }
    return { points, faces };
};

const pointNamed = (cage: SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

describe("inserting an edge loop", () => {
    it("should split every face of a closed ring in two, placing each new point at the ratio from the side of the edge's first point", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const looped = subdInsertEdgeLoop(cage, { a: "p0", b: "p1" }, 0.25);

        // Assert
        expect(looped.pointIds!.slice(8)).toEqual(["p0-p1", "p2-p3", "p6-p7", "p4-p5"]);
        expect(looped.points.slice(8)).toEqual([[-1, -1, -0.5], [-1, 1, -0.5], [1, 1, -0.5], [1, -1, -0.5]]);
        expect(looped.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f0.l", "f1.l", "f2.l", "f3.l"]);
        expect(subdInfo(looped)).toMatchObject({ pointCount: 12, faceCount: 10, closed: true, quadsOnly: true });
        expect(looped.points.slice(0, 8)).toEqual(cage.points);
    });

    it("should split a crease the loop crosses into two with its sharpness, and give a split face's tags to both halves", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p1", b: "p0", sharpness: 3 }, { a: "p0", b: "p2", sharpness: 1 }], corners: ["p7"], tags: { side: ["f0"], lid: ["f5"] } };

        // Act
        const looped = subdInsertEdgeLoop(cage, { a: "p0", b: "p1" }, 0.5);

        // Assert
        expect(looped.creases).toEqual([{ a: "p1", b: "p0-p1", sharpness: 3 }, { a: "p0-p1", b: "p0", sharpness: 3 }, { a: "p0", b: "p2", sharpness: 1 }]);
        expect(looped.corners).toEqual(["p7"]);
        expect(looped.tags).toEqual({ side: ["f0", "f0.l"], lid: ["f5"] });
        expect(() => checkedCage(looped, "cage.")).not.toThrow();
    });

    it("should run an open ring from boundary to boundary", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const looped = subdInsertEdgeLoop(cage, { a: "p0", b: "p1" }, 0.5);

        // Assert
        expect(looped.pointIds!.slice(16)).toEqual(["p0-p1", "p4-p5", "p8-p9", "p12-p13"]);
        expect(looped.faceIds!.slice(9)).toEqual(["f0.l", "f3.l", "f6.l"]);
        expect(subdInfo(looped).boundaryLoops[0]).toEqual(["p0", "p0-p1", "p1", "p2", "p3", "p7", "p11", "p15", "p14", "p13", "p12-p13", "p12", "p8", "p4"]);
    });

    it("should stop at faces that are not four-sided and give them the new point on their edge", () => {
        // Arrange
        const cage = subdCylinder([0, 0, 0], 1, 2, 6, 2, true);

        // Act
        const looped = subdInsertEdgeLoop(cage, { a: "p0", b: "p1" }, 0.5);

        // Assert
        expect(looped.pointIds!.slice(cage.points.length)).toEqual(["p0-p1", "p6-p7", "p12-p13"]);
        expect(looped.faces.map((face) => face.length)).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 7, 7, 4, 4]);
        expect(subdInfo(looped).closed).toBe(true);
        expect(() => checkedCage(looped, "cage.")).not.toThrow();
    });

    it("should refuse an edge with no four-sided face beside it, a ring that crosses itself, a missing edge and a ratio at either end", () => {
        // Arrange
        const triangle = { points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]] };

        // Act & Assert
        expect(() => subdInsertEdgeLoop(triangle, { a: "p0", b: "p1" }, 0.5)).toThrow("`edge` has no four-sided face beside it; a loop runs across four-sided faces.");
        expect(() => subdInsertEdgeLoop(foldedGrid(), { a: "p2", b: "p10" }, 0.5)).toThrow("`edge` starts a ring of four-sided faces that comes back across itself; a loop crosses each face once.");
        expect(() => subdInsertEdgeLoop(unitCube(), { a: "p0", b: "p7" }, 0.5)).toThrow("`edge` joins \"p0\" and \"p7\", which share no edge.");
        expect(() => subdInsertEdgeLoop(unitCube(), { a: "p0", b: "p1" }, 1)).toThrow(expect.objectContaining({ property: "ratio", message: "`ratio` must be a finite number above 0 and below 1; it is 1." }));
    });

    it("should measure the ratio from the edge's first point when the edge is named the other way round", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const near = subdInsertEdgeLoop(cage, { a: "p1", b: "p0" }, 0.1);

        // Assert
        expect(pointNamed(near, "p0-p1")[2]).toBeCloseTo(0.8, 12);
        expect(pointNamed(near, "p4-p5")[2]).toBeCloseTo(0.8, 12);
    });
});
