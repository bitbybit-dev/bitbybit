import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { sparseRowsInto } from "../geometry/sparse-rows";
import { checkedCage } from "./cage";
import { childSharpness, subdivisionRules } from "./rules";
import type { SubdCage } from "./subd-types";
import { expectNear, pointOf, unitCube } from "./__test__/subd-samples";

type Point3 = Inputs.Base.Point3;

const subdividedOnce = (cage: SubdCage): Float64Array => {
    const checked = checkedCage(cage, "cage.");
    const rules = subdivisionRules(checked.level);
    return sparseRowsInto(rules, checked.positions, new Float64Array((rules.rowStart.length - 1) * 3));
};

const BENT_STRIP: SubdCage = {
    points: [[-1, 0, -1], [-1, 1, 0], [-1, 0, 1], [0, 0, -1], [0, 0, 0], [0, 0, 1]] as Point3[],
    faces: [[0, 1, 4, 3], [1, 2, 5, 4]],
};

const edgeIndexOf = (cage: SubdCage, a: number, b: number): number => {
    const checked = checkedCage(cage, "cage.");
    const { edgeEnds } = checked.level.topology;
    for (let edge = 0; edge < edgeEnds.length / 2; edge++) {
        if ((edgeEnds[edge * 2] === a && edgeEnds[edge * 2 + 1] === b) || (edgeEnds[edge * 2] === b && edgeEnds[edge * 2 + 1] === a)) {
            return edge;
        }
    }
    return -1;
};

describe("the subdivision rules", () => {
    it("should give the published face, edge and vertex points of a cube", () => {
        // Arrange
        const cube = unitCube();
        const corner = cube.points.findIndex((point) => point.every((value) => value === 1));
        const below = cube.points.findIndex((point) => point[0] === 1 && point[1] === 1 && point[2] === -1);
        const side = cube.faces.findIndex((face) => face.every((point) => cube.points[point]![0] === 1));

        // Act
        const points = subdividedOnce(cube);

        // Assert
        expectNear(pointOf(points, corner), [5 / 9, 5 / 9, 5 / 9], 1e-15);
        expectNear(pointOf(points, 8 + edgeIndexOf(cube, corner, below)), [0.75, 0.75, 0], 1e-15);
        expectNear(pointOf(points, 8 + 12 + side), [1, 0, 0], 1e-15);
    });

    it("should move a boundary point by the crease rule, an eighth of each neighbor along the boundary and three quarters of itself", () => {
        // Act
        const points = subdividedOnce(BENT_STRIP);

        // Assert
        expectNear(pointOf(points, 1), [-1, 0.75, 0], 1e-15);
    });

    it("should put a boundary edge's point at its middle and hold a boundary point with one face", () => {
        // Act
        const points = subdividedOnce(BENT_STRIP);

        // Assert
        expectNear(pointOf(points, 6 + edgeIndexOf(BENT_STRIP, 0, 1)), [-1, 0.5, -0.5], 1e-15);
        expectNear(pointOf(points, 0), [-1, 0, -1], 1e-15);
    });

    it("should blend the smooth and the sharp edge point by a fractional sharpness", () => {
        // Arrange
        const cube = unitCube();
        const ids = cube.pointIds!;
        const corner = cube.points.findIndex((point) => point.every((value) => value === 1));
        const below = cube.points.findIndex((point) => point[0] === 1 && point[1] === 1 && point[2] === -1);
        const half = { ...cube, creases: [{ a: ids[corner]!, b: ids[below]!, sharpness: 0.25 }] };

        // Act
        const points = subdividedOnce(half);

        // Assert
        const edge = edgeIndexOf(cube, corner, below);
        expectNear(pointOf(points, 8 + edge), [0.75 * 0.75 + 0.25, 0.75 * 0.75 + 0.25, 0], 1e-15);
    });

    it("should give a point the mean sharpness of its creased edges and blend the vertex rules by it", () => {
        // Arrange
        const cube = unitCube();
        const ids = cube.pointIds!;
        const at = (x: number, y: number, z: number): number => cube.points.findIndex((point) => point[0] === x && point[1] === y && point[2] === z);
        const creases = [{ a: ids[at(1, 1, 1)]!, b: ids[at(1, 1, -1)]!, sharpness: 0.5 }, { a: ids[at(1, 1, 1)]!, b: ids[at(1, -1, 1)]!, sharpness: 1 }];

        // Act
        const points = subdividedOnce({ ...cube, creases });

        // Assert
        expectNear(pointOf(points, at(1, 1, 1)), [5 / 36 + 0.75, 5 / 36 + 0.5625, 5 / 36 + 0.5625], 1e-15);
    });

    it("should keep a cube point with three creased edges in place, as a corner", () => {
        // Arrange
        const cube = unitCube();
        const ids = cube.pointIds!;
        const corner = cube.points.findIndex((point) => point.every((value) => value === 1));
        const neighbors = cube.points.map((_, at) => at).filter((at) => cube.points[at]!.filter((value, axis) => value !== cube.points[corner]![axis]).length === 1);
        const creased = { ...cube, creases: neighbors.map((at) => ({ a: ids[corner]!, b: ids[at]!, sharpness: 10 })) };

        // Act
        const points = subdividedOnce(creased);

        // Assert
        expectNear(pointOf(points, corner), [1, 1, 1], 1e-15);
    });

    it("should give rows whose weights add up to one", () => {
        // Arrange
        const checked = checkedCage(BENT_STRIP, "cage.");

        // Act
        const rules = subdivisionRules(checked.level);

        // Assert
        for (let row = 0; row + 1 < rules.rowStart.length; row++) {
            const sum = Array.from(rules.weight.subarray(rules.rowStart[row], rules.rowStart[row + 1])).reduce((total, share) => total + share, 0);
            expect(sum).toBeCloseTo(1, 15);
        }
    });

    it("should take one from a crease's sharpness per level, never going below zero and leaving infinity", () => {
        // Act
        const children = [2.5, 0.5, 0, Number.POSITIVE_INFINITY].map(childSharpness);

        // Assert
        expect(children).toEqual([1.5, 0, 0, Number.POSITIVE_INFINITY]);
    });
});
