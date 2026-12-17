import { describe, expect, it } from "vitest";
import { NO_EDGE } from "./subd.constants";
import { checkedFaceLoops, checkedFans, edgeBetween, edgeCountOf, faceCountAt, faceLoopsOf, heldPoints, isBoundaryEdge, isBoundaryPoint, levelOf, otherEnd, sharpnessOf, topologyOf, valenceOf } from "./topology";

const TWO_QUADS = [[0, 1, 4, 3], [1, 2, 5, 4]];

const topologyOfFaces = (pointCount: number, faces: number[][]): ReturnType<typeof topologyOf> => topologyOf(pointCount, faceLoopsOf(faces));

describe("the topology of a cage", () => {
    it("should number each edge once and know its two ends and the faces on either side", () => {
        // Act
        const topology = topologyOfFaces(6, TWO_QUADS);

        // Assert
        expect(edgeCountOf(topology)).toBe(7);
        const shared = edgeBetween(topology, 1, 4);
        expect(isBoundaryEdge(topology, shared)).toBe(false);
        expect([topology.edgeFaces[shared * 2], topology.edgeFaces[shared * 2 + 1]]).toEqual([0, 1]);
        expect(otherEnd(topology, shared, 4)).toBe(1);
        expect(edgeBetween(topology, 0, 5)).toBe(NO_EDGE);
    });

    it("should count the edges and faces around each point and tell the boundary apart", () => {
        // Act
        const topology = topologyOfFaces(6, TWO_QUADS);

        // Assert
        expect([0, 1, 2, 3, 4, 5].map((point) => valenceOf(topology, point))).toEqual([2, 3, 2, 2, 3, 2]);
        expect([0, 1, 4].map((point) => faceCountAt(topology, point))).toEqual([1, 2, 2]);
        expect(isBoundaryPoint(topology, 1)).toBe(true);
    });

    it("should find a closed cube without boundary", () => {
        // Act
        const topology = topologyOfFaces(8, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]);

        // Assert
        expect(edgeCountOf(topology)).toBe(12);
        expect(Array.from({ length: 8 }, (_, point) => isBoundaryPoint(topology, point))).toEqual(new Array(8).fill(false));
    });

    it("should refuse a third face on one edge, naming the faces", () => {
        // Act & Assert
        expect(() => topologyOfFaces(5, [[0, 1, 2], [1, 0, 3], [0, 1, 4]])).toThrow(/`faces\[2\]` is a third face on the edge between points 0 and 1/);
    });

    it("should refuse two faces running the same way along an edge they share", () => {
        // Act & Assert
        expect(() => topologyOfFaces(6, [[0, 1, 4, 3], [1, 4, 5, 2]])).toThrow(expect.objectContaining({ property: "faces", message: expect.stringMatching(/run along it in opposite directions/) as string }));
    });

    it("should refuse faces that are not lists of at least three point positions in range, or that visit a point twice", () => {
        // Act & Assert
        expect(() => checkedFaceLoops([], 3, "faces", "faces")).toThrow(/holds no faces/);
        expect(() => checkedFaceLoops([[0, 1]], 3, "faces", "faces")).toThrow(/holds 2 points; a face needs at least 3/);
        expect(() => checkedFaceLoops([[0, 1, 3]], 3, "faces", "faces")).toThrow(/`faces\[0\]\[2\]` is 3/);
        expect(() => checkedFaceLoops([[0, 1, 0.5]], 3, "faces", "faces")).toThrow(/whole number from 0 to 2/);
        expect(() => checkedFaceLoops([[0, 1, 2, 1]], 3, "faces", "faces")).toThrow(/visits point 1 twice/);
    });

    it("should refuse a point in no face, and two fans of faces meeting only at one point", () => {
        // Arrange
        const unused = topologyOfFaces(4, [[0, 1, 2]]);
        const bowtie = topologyOfFaces(5, [[0, 1, 2], [0, 3, 4]]);

        // Act & Assert
        expect(() => checkedFans(unused, "points", "faces")).toThrow(/`points\[3\]` belongs to no face/);
        expect(() => checkedFans(bowtie, "points", "faces")).toThrow(/make 2 separate fans/);
    });

    it("should hold boundary points with one face and the corners listed, and make boundary edges infinitely sharp", () => {
        // Arrange
        const topology = topologyOfFaces(6, TWO_QUADS);

        // Act
        const level = levelOf(topology, [{ a: 1, b: 4, sharpness: 2.5 }], [4]);

        // Assert
        expect(Array.from(level.held)).toEqual([1, 0, 1, 1, 1, 1]);
        expect(level.sharpness[edgeBetween(topology, 1, 4)]).toBe(2.5);
        expect(level.sharpness[edgeBetween(topology, 0, 1)]).toBe(Number.POSITIVE_INFINITY);
        expect(Array.from(heldPoints(topology, []))).toEqual([1, 0, 1, 1, 0, 1]);
    });

    it("should treat a sharpness of 10 or more as infinitely sharp", () => {
        // Act
        const values = [0, 9.5, 10].map(sharpnessOf);

        // Assert
        expect(values).toEqual([0, 9.5, Number.POSITIVE_INFINITY]);
    });
});
