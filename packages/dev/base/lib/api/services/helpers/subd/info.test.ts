import { describe, expect, it } from "vitest";
import { subdPlane } from "./create";
import { subdControlNet, subdFaceIds, subdInfo, subdPointIds, subdPointsOf } from "./info";
import { bottleCage, sampleTorus, unitCube } from "./__test__/subd-samples";

describe("reading what a cage is made of", () => {
    it("should give the ids of every point and every face in the cage's order, in lists of their own", () => {
        // Arrange
        const cage = { ...unitCube(), pointIds: ["a", "b", "c", "d", "e", "f", "g", "h"] };

        // Act
        const points = subdPointIds(cage);
        const faces = subdFaceIds(cage);
        points.push("i");

        // Assert
        expect(points).toEqual(["a", "b", "c", "d", "e", "f", "g", "h", "i"]);
        expect(faces).toEqual(["f0", "f1", "f2", "f3", "f4", "f5"]);
        expect(cage.pointIds).toHaveLength(8);
        expect(() => subdPointIds({ points: [] })).toThrow(expect.objectContaining({ property: "cage", message: "`cage.points` holds 0 points; a cage holds from 1 to 1000000." }));
    });

    it.each([
        ["a box", unitCube, 2, 8],
        ["a torus", sampleTorus, 0, 0],
        ["a bottle open at the top", bottleCage, 1, 4],
    ])("should give %s the budget its topology sets, 4 times its Euler characteristic", (_, sample, euler, budget) => {
        // Act
        const info = subdInfo(sample());

        // Assert
        expect(info.eulerCharacteristic).toBe(euler);
        expect(info.budget).toBe(budget);
        expect(info.budget).toBe(4 * info.eulerCharacteristic);
    });

    it("should count a box's parts and find its eight points of valence 3", () => {
        // Act
        const info = subdInfo(unitCube());

        // Assert
        expect([info.pointCount, info.edgeCount, info.faceCount]).toEqual([8, 12, 6]);
        expect(info.valences).toEqual(new Array(8).fill(3));
        expect(info.extraordinaryPoints).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
        expect(info.closed).toBe(true);
        expect(info.quadsOnly).toBe(true);
    });

    it("should find a torus regular everywhere and a bottle irregular at its capped bottom", () => {
        // Act
        const torus = subdInfo(sampleTorus());
        const bottle = subdInfo(bottleCage());

        // Assert
        expect(torus.extraordinaryPoints).toEqual([]);
        expect(bottle.quadsOnly).toBe(false);
        expect(bottle.extraordinaryPoints).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
    });

    it("should not call a triangle beside a pentagon quads only, though their corners add up as two quads' do", () => {
        // Arrange
        const cage = { points: [[0, 0, 0], [1, -1, 0], [2, 0, 0], [2, 1, 0], [1, 2, 0], [0, 1, 0]], faces: [[0, 1, 2], [0, 2, 3, 4, 5]] };

        // Act
        const info = subdInfo(cage);

        // Assert
        expect(info.faceCount).toBe(2);
        expect(info.quadsOnly).toBe(false);
    });

    it("should give the open boundary as a loop of point ids running the way its faces do", () => {
        // Act
        const plane = subdInfo(subdPlane([0, 0, 0], 2, 2, 2, 2));
        const bottle = subdInfo(bottleCage());

        // Assert
        expect(plane.boundaryLoops).toEqual([["p0", "p1", "p2", "p5", "p8", "p7", "p6", "p3"]]);
        expect(plane.extraordinaryPoints).toEqual([]);
        expect(bottle.boundaryLoops).toHaveLength(1);
        expect(bottle.boundaryLoops[0]).toHaveLength(8);
        expect(bottle.closed).toBe(false);
    });

    it("should give each face as a closed polyline through its points", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const net = subdControlNet(cage);

        // Assert
        expect(net).toHaveLength(6);
        expect(net[0]).toEqual({ points: cage.faces[0]!.map((point) => cage.points[point]), isClosed: true });
    });

    it("should give the positions of named points in the order of the ids, and refuse an unknown id", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const points = subdPointsOf(cage, ["p7", "p0"]);

        // Assert
        expect(points).toEqual([cage.points[7], cage.points[0]]);
        expect(() => subdPointsOf(cage, ["p8"])).toThrow(expect.objectContaining({ property: "ids" }));
    });
});
