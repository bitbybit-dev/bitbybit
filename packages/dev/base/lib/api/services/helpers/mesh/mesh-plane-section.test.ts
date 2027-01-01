import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type * as Inputs from "../../../inputs";
import { filledLoopTriangles } from "../geometry/loop-fill";
import { unitOf } from "../geometry/frame-axes";
import { dot3 } from "../geometry/vectors";
import type { MeshArrays } from "../helper-types";
import { surfaceAreaOf } from "./mesh-measures";
import { crossPlane, PlaneCrossings } from "./mesh-plane-section";
import { icosphere } from "./mesh-primitives";

type Vec3 = Inputs.Base.Vector3;

const HAIR = 1e-12;
const FRONT = [12, 18] as const;
const SEED = 20261225;

const boxOf = (low: number, high: number): MeshArrays => ({
    positions: [low, low, low, high, low, low, high, high, low, low, high, low, low, low, high, high, low, high, high, high, high, low, high, high],
    indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});

const facesApart = ({ positions, indices }: MeshArrays): MeshArrays => ({
    positions: indices.flatMap((vertex) => positions.slice(vertex * 3, vertex * 3 + 3)),
    indices: indices.map((_, at) => at),
});

const sectionOf = (meshes: readonly MeshArrays[], normal: Vec3, distance: number): { crossings: PlaneCrossings, area: number } => {
    const crossings = new PlaneCrossings();
    const unit = unitOf(normal)!;
    meshes.forEach((mesh) => { crossPlane(mesh, unit, distance, crossings); });
    const positions = crossings.points.flat();
    return { crossings, area: surfaceAreaOf(positions, filledLoopTriangles(positions, crossings.chains().map(({ points }) => points), "evenOdd")) };
};

describe("crossPlane", () => {
    it("should cut one closed outline out of a box, though every face carries corners of its own", () => {
        // Act
        const { crossings, area } = sectionOf([facesApart(boxOf(0, 2))], [0, 1, 0], 0.5);

        // Assert
        const chains = crossings.chains();
        expect(chains).toHaveLength(1);
        expect(chains[0]!.isClosed).toBe(true);
        expect(area).toBeCloseTo(4, 12);
    });

    it("should give the outline of a hollow and leave it open when it is filled", () => {
        // Act
        const { crossings, area } = sectionOf([boxOf(0, 4), boxOf(1, 3)], [0, 0, 1], 2);

        // Assert
        expect(crossings.chains()).toHaveLength(2);
        expect(area).toBeCloseTo(12, 12);
    });

    it("should cut the shape a slanted plane makes, the area of a hexagon through a cube's middle", () => {
        // Act
        const { area } = sectionOf([boxOf(-1, 1)], [1, 1, 1], 0);

        // Assert
        expect(area).toBeCloseTo(3 * Math.sqrt(3), 10);
    });

    it.each<[string, Vec3, number]>([["goes on along the normal", [0, 1, 0], 4], ["ends at it", [0, -1, 0], 0]])("should count a face in the plane when the mesh %s", (_, normal, expected) => {
        // Act
        const { area } = sectionOf([boxOf(0, 2)], normal, 0);

        // Assert
        expect(area).toBeCloseTo(expected, 12);
    });

    it("should give nothing for a plane that passes by, and nothing for no mesh", () => {
        // Act
        const beside = sectionOf([boxOf(0, 2)], [0, 1, 0], 5).crossings;

        // Assert
        expect(beside.points).toEqual([]);
        expect(beside.chains()).toEqual([]);
        expect(new PlaneCrossings().chains()).toEqual([]);
    });

    it("should give the outline of an open mesh from one of its ends to the other", () => {
        // Arrange
        const box = boxOf(0, 2);
        const withoutFront: MeshArrays = { ...box, indices: box.indices.filter((_, at) => at < FRONT[0] || at >= FRONT[1]) };
        const crossings = new PlaneCrossings();

        // Act
        crossPlane(withoutFront, [0, 0, 1], 1, crossings);

        // Assert
        const chains = crossings.chains();
        expect(chains.map(({ isClosed }) => isClosed)).toEqual([false]);
        const ends = [chains[0]!.points[0]!, chains[0]!.points.at(-1)!].map((point) => crossings.points[point]!);
        expect(ends.sort(([first], [second]) => first - second)).toEqual([[0, 0, 1], [2, 0, 1]]);
    });

    it("should cut a sphere in circles, wherever the plane stands and however it is turned", () => {
        // Arrange
        const ball = icosphere(4);
        const way = fc.tuple(fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true })).filter((vector) => dot3(vector, vector) > 0.01);

        // Act & Assert
        fc.assert(fc.property(way, fc.double({ min: -0.9, max: 0.9, noNaN: true }), (normal, distance) => {
            const { crossings, area } = sectionOf([ball], normal, distance);
            const chains = crossings.chains();
            expect(chains).toHaveLength(1);
            expect(chains[0]!.isClosed).toBe(true);
            const circle = Math.PI * (1 - distance * distance);
            expect(Math.abs(area - circle)).toBeLessThan(0.02);
        }), { seed: SEED, numRuns: 60 });
    });
});

describe("PlaneCrossings", () => {
    const corners: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];

    it("should join segments into closed outlines, whatever their order and direction", () => {
        // Arrange
        const crossings = new PlaneCrossings();

        // Act
        crossings.join(corners[0]!, corners[1]!);
        crossings.join([5, 0, 0], [6, 0, 0]);
        crossings.join(corners[2]!, corners[1]!);
        crossings.join([6, 1, 0], [5, 0, 0]);
        crossings.join(corners[3]!, corners[2]!);
        crossings.join(corners[0]!, corners[3]!);
        crossings.join([6, 0, 0], [6, 1, 0]);

        // Assert
        expect(crossings.chains().map(({ points, isClosed }) => [points.length, isClosed])).toEqual([[4, true], [3, true]]);
    });

    it("should close an outline whose ends miss each other by a rounding error", () => {
        // Arrange
        const crossings = new PlaneCrossings();

        // Act
        crossings.join(corners[0]!, corners[1]!);
        crossings.join(corners[1]!, corners[2]!);
        crossings.join(corners[2]!, corners[3]!);
        crossings.join(corners[3]!, [HAIR, 0, 0]);

        // Assert
        expect(crossings.chains()).toEqual([{ points: [0, 1, 2, 3], isClosed: true }]);
    });

    it("should walk an open outline from its end, not from where it was first met", () => {
        // Arrange
        const crossings = new PlaneCrossings();

        // Act
        crossings.join(corners[1]!, corners[2]!);
        crossings.join(corners[0]!, corners[1]!);
        crossings.join(corners[2]!, corners[3]!);

        // Assert
        const [chain] = crossings.chains();
        expect(chain).toEqual({ points: [2, 0, 1, 3], isClosed: false });
    });

    it("should leave out a segment without a length, and know minus zero as zero", () => {
        // Arrange
        const crossings = new PlaneCrossings();

        // Act
        crossings.join([0, 0, 0], [-0, 0, -0]);

        // Assert
        expect(crossings.points).toEqual([[0, 0, 0]]);
        expect(crossings.chains()).toEqual([]);
    });

    it("should keep more points apart than it first has room for", () => {
        // Arrange
        const crossings = new PlaneCrossings();
        const count = 500;
        const at = (index: number): Vec3 => [Math.cos(2 * Math.PI * index / count), Math.sin(2 * Math.PI * index / count), 0];

        // Act
        Array.from({ length: count }, (_, index) => { crossings.join(at(index), at((index + 1) % count)); });

        // Assert
        expect(crossings.points).toHaveLength(count);
        expect(crossings.chains()).toEqual([{ points: Array.from({ length: count }, (_, index) => index), isClosed: true }]);
    });
});
