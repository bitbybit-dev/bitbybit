import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { InputError } from "../../../kernel-calls";
import { subdConnectPoints } from "./cuts";
import { subdDissolveEdges } from "./dissolve";
import { subdExtrudeEdges } from "./edge-extrude";
import { subdInfo } from "./info";
import { subdInsertEdgeLoop } from "./loops";
import { subdCollapseEdges, subdMergePoints, subdWeldPoints } from "./welding";
import type { SubdCage, SubdEdge } from "./subd-types";
import { subdCages } from "./__test__/subd-arbitraries";
import { edgesOf, RUNS, SEED } from "./__test__/subd-samples";

interface Comparable {
    readonly points: SubdCage["points"];
    readonly pointIds: SubdCage["pointIds"];
    readonly faceIds: SubdCage["faceIds"];
    readonly faces: number[][];
    readonly creases: string[];
    readonly corners: SubdCage["corners"];
    readonly tags: SubdCage["tags"];
}

const fromLowest = (corners: readonly number[]): number[] => {
    const start = corners.indexOf(Math.min(...corners));
    return [...corners.slice(start), ...corners.slice(0, start)];
};

const comparable = (cage: SubdCage): Comparable => ({
    points: cage.points,
    pointIds: cage.pointIds,
    faceIds: cage.faceIds,
    faces: cage.faces.map(fromLowest),
    creases: (cage.creases ?? []).map((crease) => `${[crease.a, crease.b].sort().join(" ")} ${crease.sharpness}`).sort(),
    corners: cage.corners ?? [],
    tags: cage.tags,
});

const attempted = (run: () => SubdCage): SubdCage | undefined => {
    try {
        return run();
    } catch (error) {
        if (error instanceof InputError) {
            return undefined;
        }
        throw error;
    }
};

const edgeAt = (cage: SubdCage, at: number): SubdEdge => {
    const edges = edgesOf(cage);
    const [a, b] = edges[at % edges.length]!;
    return { a: cage.pointIds![a]!, b: cage.pointIds![b]! };
};

const addedEdges = (cage: SubdCage, before: SubdCage): SubdEdge[] => {
    const added = new Set(cage.pointIds!.filter((id) => !before.pointIds!.includes(id)));
    return edgesOf(cage).map(([a, b]) => ({ a: cage.pointIds![a]!, b: cage.pointIds![b]! })).filter((edge) => added.has(edge.a) && added.has(edge.b));
};

const pick = fc.record({ first: fc.nat(), share: fc.double({ min: 0.05, max: 0.95, noNaN: true }) });

describe("cuts and the edits that undo them", () => {
    it("should give the cage back when the edges of a loop inserted inside it are dissolved", () => {
        // Arrange
        let undone = 0;

        // Act & Assert
        fc.assert(fc.property(subdCages, pick, (cage, chosen) => {
            const looped = attempted(() => subdInsertEdgeLoop(cage, edgeAt(cage, chosen.first), chosen.share));
            const rim = new Set(looped === undefined ? [] : subdInfo(looped).boundaryLoops.flat());
            if (looped === undefined || looped.pointIds!.some((id) => !cage.pointIds!.includes(id) && rim.has(id))) {
                return;
            }
            expect(comparable(subdDissolveEdges(looped, addedEdges(looped, cage)))).toEqual(comparable(cage));
            undone++;
        }), { seed: SEED, numRuns: RUNS });
        expect(undone).toBeGreaterThan(RUNS / 4);
    });

    it("should give the cage back when the edge a cut made across a face is dissolved", () => {
        // Arrange
        let undone = 0;

        // Act & Assert
        fc.assert(fc.property(subdCages, pick, (cage, chosen) => {
            const corners = cage.faces[chosen.first % cage.faces.length]!;
            const ends = [cage.pointIds![corners[0]!]!, cage.pointIds![corners[2]!]!];
            const cut = attempted(() => subdConnectPoints(cage, ends));
            if (corners.length < 4 || cut === undefined || cut.faces.length === cage.faces.length) {
                return;
            }
            expect(comparable(subdDissolveEdges(cut, [{ a: ends[0]!, b: ends[1]! }]))).toEqual(comparable(cage));
            undone++;
        }), { seed: SEED, numRuns: RUNS });
        expect(undone).toBeGreaterThan(RUNS / 4);
    });

    it("should give the cage back when edges extruded by no distance are welded back onto the edges they came from", () => {
        // Arrange
        let undone = 0;

        // Act & Assert
        fc.assert(fc.property(subdCages, (cage) => {
            const loop = subdInfo(cage).boundaryLoops[0];
            if (loop === undefined) {
                return;
            }
            const edges = loop.map((a, at) => ({ a, b: loop[(at + 1) % loop.length]! }));
            const grown = subdExtrudeEdges(cage, edges, 0, undefined, undefined);
            expect(grown.faces).toHaveLength(cage.faces.length + loop.length);
            const added = grown.pointIds!.filter((id) => !cage.pointIds!.includes(id));
            expect(comparable(subdWeldPoints(grown, [...loop, ...added], 1e-12))).toEqual(comparable(cage));
            undone++;
        }), { seed: SEED, numRuns: RUNS });
        expect(undone).toBeGreaterThan(RUNS / 4);
    });

    it("should merge the two points of an edge as collapsing that edge does, or refuse both", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, pick, (cage, chosen) => {
            const edge = edgeAt(cage, chosen.first);
            expect(attempted(() => subdMergePoints(cage, [edge.a, edge.b]))).toEqual(attempted(() => subdCollapseEdges(cage, [edge])));
        }), { seed: SEED, numRuns: RUNS });
    });
});
