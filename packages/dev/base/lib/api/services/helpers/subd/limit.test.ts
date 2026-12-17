import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { surfacePointAt } from "../nurbs/surface-operations";
import { checkedCage } from "./cage";
import { limitMeshOf, subdLimitNormals, subdLimitPoints, subdToMesh } from "./limit";
import { bottleCage, creasedEverywhere, directedEdgesRepeat, expectNear, gridCage, heightAt, pointOf, sampleTorus, trianglesOf, unitCube } from "./__test__/subd-samples";

type Surface = Inputs.Base.NurbsSurface;

const GRID_SPANS = 8;
const SLACK = 1e-9;

const uniformBicubicOf = (spans: number): Surface => {
    const knots = Array.from({ length: spans + 5 }, (_, at) => at);
    const ones = knots.map(() => 1);
    return {
        degreeU: 3,
        degreeV: 3,
        poles: Array.from({ length: spans + 1 }, (_, i) => Array.from({ length: spans + 1 }, (__, j): Inputs.Base.Point3 => [i, j, heightAt(i, j)])),
        knotsU: knots,
        multiplicitiesU: ones,
        knotsV: knots,
        multiplicitiesV: ones,
    };
};

describe("the limit surface", () => {
    it.each([1, 2, 3])("should put the limit points of a regular grid on the uniform bicubic B-spline through its points, at level %i", (level) => {
        // Arrange
        const surface = uniformBicubicOf(GRID_SPANS);
        const checked = checkedCage(gridCage(GRID_SPANS), "cage.");

        // Act
        const mesh = limitMeshOf(checked, level);

        // Assert
        let compared = 0;
        for (let at = 0; at < mesh.positions.length / 3; at++) {
            const [x, y] = pointOf(mesh.positions, at) as [number, number, number];
            if (x >= 1 - SLACK && x <= GRID_SPANS - 1 + SLACK && y >= 1 - SLACK && y <= GRID_SPANS - 1 + SLACK) {
                expectNear(pointOf(mesh.positions, at), surfacePointAt(surface, x + 2, y + 2), 1e-12);
                compared++;
            }
        }
        expect(compared).toBe(((GRID_SPANS - 2) * 2 ** level + 1) ** 2);
    });

    it("should land the corner of a cube at a half and the middle of a side at 68/81, at every level", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const levels = [1, 2, 3].map((level) => subdToMesh(cage, level));

        // Assert
        levels.forEach((mesh) => {
            const corner = cage.points.findIndex((point) => point.every((value) => value === 1));
            expectNear(pointOf(mesh.positions, corner), [0.5, 0.5, 0.5], 1e-14);
            expectNear(pointOf(mesh.positions, 8 + 12 + cage.faces.findIndex((face) => face.every((point) => cage.points[point]![0] === 1))), [68 / 81, 0, 0], 1e-14);
        });
    });

    it("should keep a cube with every edge creased at 10 and its corners held on the cube's sides", () => {
        // Arrange
        const cube = unitCube();
        const cage = { ...cube, creases: creasedEverywhere(cube, 10), corners: [...cube.pointIds!] };

        // Act
        const mesh = subdToMesh(cage, 3);

        // Assert
        for (let at = 0; at < mesh.positions.length / 3; at++) {
            const point = pointOf(mesh.positions, at);
            expect(Math.max(...point.map(Math.abs))).toBeCloseTo(1, 14);
        }
    });

    it("should move a point on a crease by the crease rule, a sixth of each neighbor along it and two thirds of itself", () => {
        // Arrange
        const cage = { points: [[-1, 0, -1], [-1, 1, 0], [-1, 0, 1], [0, 0, -1], [0, 0, 0], [0, 0, 1]] as Inputs.Base.Point3[], faces: [[0, 1, 4, 3], [1, 2, 5, 4]] };

        // Act
        const points = [1, 2, 3].map((level) => subdLimitPoints(cage, level));

        // Assert
        points.forEach((level) => expectNear(level[1]!, [-1, 2 / 3, 0], 1e-14));
    });

    it("should give unit normals facing out of a closed cage", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const normals = subdLimitNormals(cage, 2);
        const points = subdLimitPoints(cage, 2);

        // Assert
        normals.forEach((normal, at) => {
            expect(Math.hypot(...normal)).toBeCloseTo(1, 12);
            expect(normal[0] * points[at]![0] + normal[1] * points[at]![1] + normal[2] * points[at]![2]).toBeGreaterThan(0);
        });
    });

    it("should mesh every cage into triangles that face one way and share each edge with at most one other", () => {
        // Arrange
        const cages = [unitCube(), sampleTorus(), bottleCage()];

        // Act
        const meshes = cages.map((cage) => subdToMesh(cage, 2));

        // Assert
        meshes.forEach((mesh) => {
            expect(directedEdgesRepeat(trianglesOf(mesh.indices))).toBe(false);
            expect(mesh.normals).toHaveLength(mesh.positions.length);
        });
    });

    it("should refuse a level outside 1 to 8, naming `level`", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdToMesh(cage, 0)).toThrow(expect.objectContaining({ property: "level" }));
        expect(() => subdToMesh(cage, 9)).toThrow(expect.objectContaining({ property: "level" }));
        expect(() => subdToMesh(cage, 1.5)).toThrow(/whole number from 1 to 8/);
    });

    it("should refuse a level that would make more points than it makes", () => {
        // Arrange
        const cage = sampleTorus();

        // Act & Assert
        expect(() => subdToMesh(cage, 8)).toThrow(/choose a lower level/);
    });
});
