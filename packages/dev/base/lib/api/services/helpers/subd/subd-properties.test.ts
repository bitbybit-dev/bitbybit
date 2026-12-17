import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { subdAddressesOnGrid, subdPointsAt } from "./address";
import { checkedCage } from "./cage";
import { subdMap, subdMapEvaluated, subdSignature } from "./compile";
import { subdCage } from "./create";
import { subdInfo } from "./info";
import { subdLimitPoints, subdToMesh } from "./limit";
import { childLevel } from "./subdivide";
import { subdCages as cages } from "./__test__/subd-arbitraries";
import { directedEdgesRepeat, expectNear, RUNS, SEED, trianglesOf } from "./__test__/subd-samples";

describe("properties every subdivision cage keeps", () => {
    it("should never change the cage it is given, whatever it is asked", () => {
        // Act & Assert
        fc.assert(fc.property(cages, fc.integer({ min: 1, max: 2 }), (cage, level) => {
            const before = JSON.stringify(cage);
            subdCage(cage);
            subdInfo(cage);
            subdSignature(cage);
            subdToMesh(cage, level);
            subdLimitPoints(cage, level);
            subdMapEvaluated(subdMap(cage, level), cage.points.flat(), undefined);
            subdPointsAt(cage, subdAddressesOnGrid(cage, undefined, 1), level);
            expect(JSON.stringify(cage)).toBe(before);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should keep every id, crease, corner and tag it was given, and fill nothing differently twice", () => {
        // Act & Assert
        fc.assert(fc.property(cages, (cage) => {
            const made = subdCage(cage);
            expect(made).toEqual(cage);
            expect(subdCage({ points: cage.points, faces: cage.faces })).toEqual(subdCage({ points: cage.points, faces: cage.faces }));
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should stay manifold and oriented through every level, down to the triangles of its mesh", () => {
        // Act & Assert
        fc.assert(fc.property(cages, (cage) => {
            const checked = checkedCage(cage, "cage.");
            const second = childLevel(childLevel(checked.level));
            expect(second.topology.faceCorners.length).toBe(4 * (second.topology.faceStart.length - 1));
            const triangles = trianglesOf(subdToMesh(cage, 2).indices);
            expect(directedEdgesRepeat(triangles)).toBe(false);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should keep the budget at 4 times the Euler characteristic", () => {
        // Act & Assert
        fc.assert(fc.property(cages, (cage) => {
            const info = subdInfo(cage);
            expect(info.budget).toBe(4 * info.eulerCharacteristic);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should compile maps whose rows add up to one and that give what subdividing directly gives", () => {
        // Act & Assert
        fc.assert(fc.property(cages, fc.integer({ min: 1, max: 2 }), (cage, level) => {
            const map = subdMap(cage, level);
            for (let row = 0; row < map.limitPointCount; row++) {
                const sum = map.weight.slice(map.rowStart[row], map.rowStart[row + 1]).reduce((total, share) => total + share, 0);
                expect(Math.abs(sum - 1)).toBeLessThan(1e-12);
            }
            const output = subdMapEvaluated(map, cage.points.flat(), undefined);
            expectNear(Array.from(output.subarray(0, map.limitPointCount * 3)), subdToMesh(cage, level).positions, 1e-10);
        }), { seed: SEED, numRuns: RUNS });
    });
});
