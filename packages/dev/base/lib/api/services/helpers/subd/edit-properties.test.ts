import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { subdBridgeFaces, subdFillHole } from "./bridging";
import { subdConnectPoints, subdSplitEdges } from "./cuts";
import { subdDissolveEdges } from "./dissolve";
import { subdExtrudeEdges } from "./edge-extrude";
import { checkedCage } from "./cage";
import { subdExtrudeFaces, subdInsetFaces } from "./extrude";
import { subdInfo } from "./info";
import { subdToMesh } from "./limit";
import { subdInsertEdgeLoop } from "./loops";
import { subdCrease, subdHoldPoints, subdReleasePoints, subdTagFaces, subdUncrease, subdUntag } from "./marks";
import { subdMovePoints, subdSoftMove, subdSoftTransformPoints, subdTransformPoints } from "./moves";
import { subdSubdivideCage } from "./subdivided-cage";
import { subdMirror, subdSymmetrize } from "./symmetry";
import { subdThicken } from "./thicken";
import { subdCollapseEdges, subdDeleteFaces, subdMergePoints, subdWeldPoints } from "./welding";
import type { SubdCage, SubdEdge } from "./subd-types";
import { subdCages } from "./__test__/subd-arbitraries";
import { edgesOf, expectNear, RUNS, SEED, withHeightUvs } from "./__test__/subd-samples";

interface Picks {
    readonly first: number;
    readonly second: number;
    readonly share: number;
    readonly size: number;
    readonly mask: readonly boolean[];
}

interface Kept {
    readonly points: readonly string[];
    readonly faces: readonly string[];
}

interface EditCase {
    readonly name: string;
    readonly run: (cage: SubdCage, picks: Picks) => SubdCage;
    readonly keeps: (cage: SubdCage, picks: Picks) => Kept;
}

const EASES = Object.values(Inputs.Math.easeEnum);
const SIDES = Object.values(Inputs.Base.thickenSideEnum);

const picks: fc.Arbitrary<Picks> = fc.record({
    first: fc.nat(),
    second: fc.nat(),
    share: fc.double({ min: 0.05, max: 0.95, noNaN: true }),
    size: fc.double({ min: 0.05, max: 0.5, noNaN: true }),
    mask: fc.array(fc.boolean(), { minLength: 1, maxLength: 7 }),
});

const chosenFaces = (cage: SubdCage, chosen: Picks): string[] => {
    const ids = cage.faceIds!.filter((_, at) => chosen.mask[at % chosen.mask.length]);
    return ids.length > 0 ? ids : [cage.faceIds![chosen.first % cage.faceIds!.length]!];
};

const chosenPoints = (cage: SubdCage, chosen: Picks): string[] => cage.pointIds!.filter((_, at) => chosen.mask[at % chosen.mask.length]);

const chosenEdge = (cage: SubdCage, at: number): SubdEdge => {
    const edges = edgesOf(cage);
    const [a, b] = edges[at % edges.length]!;
    return { a: cage.pointIds![a]!, b: cage.pointIds![b]! };
};

const rimPoint = (cage: SubdCage, chosen: Picks): string => subdInfo(cage).boundaryLoops[0]?.[0] ?? cage.pointIds![chosen.first % cage.pointIds!.length]!;

const everything = (cage: SubdCage): Kept => ({ points: cage.pointIds!, faces: cage.faceIds! });

const rimEdge = (cage: SubdCage, chosen: Picks): SubdEdge => {
    const loop = subdInfo(cage).boundaryLoops[0];
    return loop === undefined ? chosenEdge(cage, chosen.first) : { a: loop[0]!, b: loop[1]! };
};

const acrossFace = (cage: SubdCage, chosen: Picks): string[] => {
    const corners = cage.faces[chosen.first % cage.faces.length]!;
    return [cage.pointIds![corners[0]!]!, cage.pointIds![corners[2 % corners.length]!]!];
};

const endsOf = (edge: SubdEdge): string[] => [edge.a, edge.b];

const withoutEnds = (cage: SubdCage, chosen: Picks): Kept => {
    const edge = chosenEdge(cage, chosen.first);
    const beside = cage.faces.flatMap((corners, at) => (corners.includes(cage.pointIds!.indexOf(edge.a)) && corners.includes(cage.pointIds!.indexOf(edge.b)) ? [cage.faceIds![at]!] : []));
    return { points: cage.pointIds!.filter((id) => id !== edge.a && id !== edge.b), faces: cage.faceIds!.filter((id) => !beside.includes(id)) };
};

const EDITS: readonly EditCase[] = [
    { name: "movePoints", run: (cage, chosen) => subdMovePoints(cage, chosenPoints(cage, chosen), [chosen.size, -chosen.size, chosen.size]), keeps: everything },
    { name: "transformPoints", run: (cage, chosen) => subdTransformPoints(cage, chosenPoints(cage, chosen), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, chosen.size, 0, 0, 1]), keeps: everything },
    { name: "softMove", run: (cage, chosen) => subdSoftMove(cage, cage.points[chosen.first % cage.points.length], 1 + chosen.size, [0, chosen.size, 0], EASES[chosen.second % EASES.length]), keeps: everything },
    {
        name: "softTransformPoints",
        run: (cage, chosen) => subdSoftTransformPoints(cage, chosenPoints(cage, chosen), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, chosen.size, chosen.size, 0, 1], chosen.share * 2, EASES[chosen.second % EASES.length], [[-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], 0.001),
        keeps: everything,
    },
    { name: "extrudeFaces", run: (cage, chosen) => subdExtrudeFaces(cage, chosenFaces(cage, chosen), chosen.size, undefined, 1 - chosen.size, "made"), keeps: everything },
    { name: "insetFaces", run: (cage, chosen) => subdInsetFaces(cage, chosenFaces(cage, chosen), chosen.size / 4, "made"), keeps: everything },
    { name: "insertEdgeLoop", run: (cage, chosen) => subdInsertEdgeLoop(cage, chosenEdge(cage, chosen.first), chosen.share), keeps: everything },
    {
        name: "bridgeFaces",
        run: (cage, chosen) => subdBridgeFaces(cage, cage.faceIds![chosen.first % cage.faceIds!.length], cage.faceIds![chosen.second % cage.faceIds!.length], "made"),
        keeps: (cage, chosen) => ({ points: cage.pointIds!, faces: cage.faceIds!.filter((_, at) => at !== chosen.first % cage.faceIds!.length && at !== chosen.second % cage.faceIds!.length) }),
    },
    { name: "fillHole", run: (cage, chosen) => subdFillHole(cage, rimPoint(cage, chosen), "made"), keeps: everything },
    { name: "weldPoints", run: (cage) => subdWeldPoints(cage, undefined, 1e-9), keeps: everything },
    {
        name: "deleteFaces",
        run: (cage, chosen) => subdDeleteFaces(cage, chosenFaces(cage, chosen)),
        keeps: (cage, chosen) => {
            const removed = new Set(chosenFaces(cage, chosen));
            const kept = cage.faces.filter((_, at) => !removed.has(cage.faceIds![at]!));
            return { points: [...new Set(kept.flat())].map((point) => cage.pointIds![point]!), faces: cage.faceIds!.filter((id) => !removed.has(id)) };
        },
    },
    { name: "crease", run: (cage, chosen) => subdCrease(cage, [chosenEdge(cage, chosen.first)], chosen.share * 10), keeps: everything },
    { name: "uncrease", run: (cage) => subdUncrease(cage, undefined), keeps: everything },
    { name: "mirror", run: (cage) => subdMirror(cage, { origin: [0, 0, 100], normal: [0, 0, 1] }, 0.001), keeps: everything },
    { name: "symmetrize", run: (cage) => subdSymmetrize(cage, { origin: [0, 0, 0], normal: [1, 0, 0] }, 0.001), keeps: () => ({ points: [], faces: [] }) },
    { name: "subdivide", run: (cage) => subdSubdivideCage(cage, 1), keeps: (cage) => ({ points: cage.pointIds!, faces: [] }) },
    { name: "holdPoints", run: (cage, chosen) => subdHoldPoints(cage, chosenPoints(cage, chosen)), keeps: everything },
    { name: "releasePoints", run: (cage) => subdReleasePoints(cage, undefined), keeps: everything },
    { name: "mergePoints", run: (cage, chosen) => subdMergePoints(cage, endsOf(chosenEdge(cage, chosen.first))), keeps: withoutEnds },
    { name: "collapseEdges", run: (cage, chosen) => subdCollapseEdges(cage, [chosenEdge(cage, chosen.first), chosenEdge(cage, chosen.second)]), keeps: () => ({ points: [], faces: [] }) },
    { name: "splitEdges", run: (cage, chosen) => subdSplitEdges(cage, [chosenEdge(cage, chosen.first)], chosen.share), keeps: everything },
    { name: "connectPoints", run: (cage, chosen) => subdConnectPoints(cage, acrossFace(cage, chosen)), keeps: everything },
    { name: "dissolveEdges", run: (cage, chosen) => subdDissolveEdges(cage, [chosenEdge(cage, chosen.first)]), keeps: withoutEnds },
    { name: "thicken", run: (cage, chosen) => subdThicken(cage, chosen.size, SIDES[chosen.second % SIDES.length], chosen.share * 10, "made", "rim"), keeps: everything },
    { name: "extrudeEdges", run: (cage, chosen) => subdExtrudeEdges(cage, [rimEdge(cage, chosen)], chosen.size, undefined, "made"), keeps: everything },
    { name: "tagFaces", run: (cage, chosen) => subdTagFaces(cage, "made", chosenFaces(cage, chosen)), keeps: everything },
    { name: "untag", run: (cage) => subdUntag(cage, "first", undefined), keeps: everything },
];

const COPYING_EDITS = ["extrudeFaces", "insetFaces", "thicken", "mirror", "symmetrize", "extrudeEdges"];
const EDGE_EDITS = ["splitEdges", "insertEdgeLoop"];

const texturedCages = subdCages.map(withHeightUvs);

const uvOf = (cage: SubdCage, id: string): Inputs.Base.Point2 => cage.uvs!.coordinates[cage.pointIds!.indexOf(id)]!;

const copiedId = (id: string): string => id.replace(/#\d+$/, "").replace(/\.[xitm]$/, "");

const attempted = (run: () => SubdCage): SubdCage | InputError => {
    try {
        return run();
    } catch (error) {
        if (error instanceof InputError) {
            return error;
        }
        throw error;
    }
};

describe("properties every cage edit keeps", () => {
    it("should never change the cage it is given, whether it edits it or refuses", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            const before = JSON.stringify(cage);
            EDITS.forEach((edit) => attempted(() => edit.run(cage, chosen)));
            expect(JSON.stringify(cage)).toBe(before);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should give a cage that passes every check a cage is held to, or refuse with an input error", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            EDITS.forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    expect(() => checkedCage(outcome, "cage."), edit.name).not.toThrow();
                }
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should keep the id of every point and face it does not remove", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            EDITS.forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    const kept = edit.keeps(cage, chosen);
                    expect(outcome.pointIds, edit.name).toEqual(expect.arrayContaining([...kept.points]));
                    expect(outcome.faceIds, edit.name).toEqual(expect.arrayContaining([...kept.faces]));
                }
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should carry out every edit on some generated cage, so that no edit meets these properties by refusing", () => {
        // Arrange
        const done = new Set<string>();

        // Act
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            EDITS.forEach((edit) => {
                if (!(attempted(() => edit.run(cage, chosen)) instanceof InputError)) {
                    done.add(edit.name);
                }
            });
        }), { seed: SEED, numRuns: RUNS });

        // Assert
        expect([...done].sort()).toEqual(EDITS.map((edit) => edit.name).sort());
    });

    it("should edit most generated cages rather than refuse them, for the edits any cage allows", () => {
        // Act & Assert
        const always = ["movePoints", "transformPoints", "softMove", "softTransformPoints", "insetFaces", "weldPoints", "crease", "uncrease", "mirror", "subdivide", "tagFaces", "untag", "holdPoints", "releasePoints", "splitEdges"];
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            EDITS.filter((edit) => always.includes(edit.name)).forEach((edit) => {
                expect(attempted(() => edit.run(cage, chosen)), edit.name).not.toBeInstanceOf(InputError);
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should leave every point it was not asked to move where it was", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, picks, (cage, chosen) => {
            const named = new Set(chosenPoints(cage, chosen));
            const moved = subdMovePoints(cage, [...named], [chosen.size, 0, 0]);
            cage.pointIds!.forEach((id, at) => {
                expect(moved.points[at]).toEqual(named.has(id) ? [cage.points[at]![0] + chosen.size, cage.points[at]![1], cage.points[at]![2]] : cage.points[at]);
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should subdivide into a cage whose limit surface is the original's one level finer", () => {
        // Act & Assert
        fc.assert(fc.property(subdCages, (cage) => {
            expect(subdToMesh(subdSubdivideCage(cage, 1), 1)).toEqual(subdToMesh(cage, 2));
        }), { seed: SEED, numRuns: RUNS });
    });
});

describe("texture coordinates every cage edit carries", () => {
    it("should give a cage that passes every check, keep the given cage as it was and leave coordinates without seams free of them", () => {
        // Act & Assert
        fc.assert(fc.property(texturedCages, picks, (cage, chosen) => {
            const before = JSON.stringify(cage);
            EDITS.forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    expect(() => checkedCage(outcome, "cage."), edit.name).not.toThrow();
                    expect(outcome.uvs?.faces, edit.name).toBeUndefined();
                    expect(outcome.uvs?.coordinates, edit.name).toHaveLength(outcome.points.length);
                }
            });
            expect(JSON.stringify(cage)).toBe(before);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should keep the coordinate of every point an edit keeps, apart from subdividing, which smooths them", () => {
        // Act & Assert
        fc.assert(fc.property(texturedCages, picks, (cage, chosen) => {
            EDITS.filter((edit) => edit.name !== "subdivide").forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    outcome.pointIds!.filter((id) => cage.pointIds!.includes(id)).forEach((id) => {
                        expect(uvOf(outcome, id), `${edit.name} ${id}`).toEqual(uvOf(cage, id));
                    });
                }
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should give each point an edit copies the coordinate of the point it copies", () => {
        // Act & Assert
        fc.assert(fc.property(texturedCages, picks, (cage, chosen) => {
            EDITS.filter((edit) => COPYING_EDITS.includes(edit.name)).forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    outcome.pointIds!.filter((id) => !cage.pointIds!.includes(id)).forEach((id) => {
                        expect(uvOf(outcome, id), `${edit.name} ${id}`).toEqual(uvOf(cage, copiedId(id)));
                    });
                }
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should give each point an edit adds on an edge the coordinate its place along the edge has", () => {
        // Act & Assert
        fc.assert(fc.property(texturedCages, picks, (cage, chosen) => {
            EDITS.filter((edit) => EDGE_EDITS.includes(edit.name)).forEach((edit) => {
                const outcome = attempted(() => edit.run(cage, chosen));
                if (!(outcome instanceof InputError)) {
                    outcome.pointIds!.forEach((id, at) => {
                        const [x, , z] = outcome.points[at]!;
                        expectNear(uvOf(outcome, id), [x, z], 1e-9);
                    });
                }
            });
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should subdivide coordinates into a cage whose limit texture is the original's one level finer", () => {
        // Act & Assert
        fc.assert(fc.property(texturedCages, (cage) => {
            const finer = subdToMesh(subdSubdivideCage(cage, 1), 1);
            const original = subdToMesh(cage, 2);
            expect(finer.positions).toEqual(original.positions);
            expectNear(finer.uvs!, original.uvs!, 1e-12);
        }), { seed: SEED, numRuns: RUNS });
    });
});
