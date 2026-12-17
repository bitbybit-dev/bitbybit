import { describe, expect, it } from "vitest";
import { sparseRowsInto } from "../geometry/sparse-rows";
import { checkedCage } from "./cage";
import { childLevel, composedSubdivision, pointCountAt, subdividedPositions } from "./subdivide";
import { edgeCountOf, faceCountOf } from "./topology";
import type { SubdCage } from "./subd-types";
import { bottleCage, creasedEverywhere, directedEdgesRepeat, expectNear, unitCube } from "./__test__/subd-samples";

const creasedCube = (sharpness: number): SubdCage => {
    const cube = unitCube();
    return { ...cube, creases: creasedEverywhere(cube, sharpness) };
};

const subdividedAt = (cage: SubdCage, levels: number): number[] => {
    const checked = checkedCage(cage, "cage.");
    return Array.from(subdividedPositions(checked.level, checked.positions, levels).positions);
};

const loopsOf = (faceStart: Int32Array, faceCorners: Int32Array): number[][] => Array.from({ length: faceStart.length - 1 }, (_, face) => Array.from(faceCorners.subarray(faceStart[face], faceStart[face + 1])));

describe("subdividing a cage", () => {
    it("should keep a crease of 2 as sharp as one of 10 for two levels and let it relax at the third", () => {
        // Act
        const relaxing = [1, 2, 3].map((levels) => subdividedAt(creasedCube(2), levels));
        const sharp = [1, 2, 3].map((levels) => subdividedAt(creasedCube(10), levels));

        // Assert
        expectNear(relaxing[0]!, sharp[0]!, 0);
        expectNear(relaxing[1]!, sharp[1]!, 0);
        const moved = Math.max(...relaxing[2]!.map((value, at) => Math.abs(value - sharp[2]![at]!)));
        expect(moved).toBeGreaterThan(1e-3);
    });

    it("should split every face into one quad per corner, with the counts the rules give", () => {
        // Arrange
        const checked = checkedCage(bottleCage(), "cage.");
        const { topology } = checked.level;

        // Act
        const child = childLevel(checked.level).topology;

        // Assert
        expect(child.pointCount).toBe(topology.pointCount + edgeCountOf(topology) + faceCountOf(topology));
        expect(faceCountOf(child)).toBe(topology.faceCorners.length);
        expect(edgeCountOf(child)).toBe(2 * edgeCountOf(topology) + topology.faceCorners.length);
        expect(child.faceCorners.length).toBe(4 * faceCountOf(child));
        expect(pointCountAt(topology, 3)).toBe(childLevel(childLevel(childLevel(checked.level))).topology.pointCount);
    });

    it("should keep the faces of every level running the same way around their shared edges", () => {
        // Arrange
        const checked = checkedCage(bottleCage(), "cage.");

        // Act
        const second = childLevel(childLevel(checked.level)).topology;

        // Assert
        expect(directedEdgesRepeat(loopsOf(second.faceStart, second.faceCorners))).toBe(false);
    });

    it("should carry held points down to the next level and give new points no hold", () => {
        // Arrange
        const cube = unitCube();
        const checked = checkedCage({ ...cube, corners: [cube.pointIds![3]!] }, "cage.");

        // Act
        const child = childLevel(checked.level);

        // Assert
        expect(Array.from(child.held).flatMap((held, at) => (held === 1 ? [at] : []))).toEqual([3]);
    });

    it("should compose the rules of several levels into rows that give the same points as subdividing level by level", () => {
        // Arrange
        const checked = checkedCage(bottleCage(), "cage.");

        // Act
        const composed = composedSubdivision(checked.level, 2);

        // Assert
        const direct = subdividedPositions(checked.level, checked.positions, 2).positions;
        const viaRows = sparseRowsInto(composed.rows, checked.positions, new Float64Array(direct.length));
        expectNear(Array.from(viaRows), Array.from(direct), 1e-12);
    });

    it("should leave the positions it was given unchanged", () => {
        // Arrange
        const checked = checkedCage(bottleCage(), "cage.");
        const before = Array.from(checked.positions);

        // Act
        subdividedPositions(checked.level, checked.positions, 2);

        // Assert
        expect(Array.from(checked.positions)).toEqual(before);
    });
});
