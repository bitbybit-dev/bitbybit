import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();

const block = (width: number, depth: number, height: number, center: Inputs.Base.Point3 = [0, 0, 0]): Inputs.Base.IndexedMesh => {
    const { positions, indices } = base.mesh.extrude({
        outline: [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]], depth: height,
        frame: { origin: [center[0], center[1], center[2] - height / 2], normal: [0, 0, 1], direction: [1, 0, 0] },
    });
    return { positions, indices };
};

const together = (...meshes: Inputs.Base.IndexedMesh[]): Inputs.Base.IndexedMesh => meshes.reduce((all, { positions, indices }) => ({
    positions: [...all.positions, ...positions],
    indices: [...all.indices, ...indices.map(index => index + all.positions.length / 3)],
}));

const withoutItsLastTriangle = ({ positions, indices }: Inputs.Base.IndexedMesh): Inputs.Base.IndexedMesh => ({ positions, indices: indices.slice(0, -3) });

const facingInwards = ({ positions, indices }: Inputs.Base.IndexedMesh): Inputs.Base.IndexedMesh => ({ positions, indices: [...indices].reverse() });

const onBothSides = ({ positions, indices }: Inputs.Base.IndexedMesh): Inputs.Base.IndexedMesh => ({ positions, indices: [...indices, ...[...indices].reverse()] });

const prepared = (mesh: Inputs.Base.IndexedMesh): Inputs.Base.PreparedMesh => base.mesh.prepare({ mesh });

const at = (x: number, y: number, z: number): Inputs.Base.TransformMatrixes => base.transforms.translationXYZ({ translation: [x, y, z] });

const lengthOf = ({ start, end }: Inputs.Base.Line3): number => base.point.distance({ startPoint: start, endPoint: end });

describe("how near two meshes come", () => {
    const cube = prepared(block(1, 1, 1));

    describe("clearance", () => {
        it("should measure two cubes half a unit apart, between their facing sides", () => {
            // Act
            const near = base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation2: at(1.5, 0.2, 0.3) })!;

            // Assert
            expect(near.distance).toBeCloseTo(0.5, 12);
            expect(near.point1[0]).toBeCloseTo(0.5, 12);
            expect(near.point2[0]).toBeCloseTo(1, 12);
            expect([near.point1[1], near.point1[2]]).toEqual([near.point2[1], near.point2[2]]);
        });

        it("should take one matrix as it takes a list of them", () => {
            // Arrange
            const [move] = at(0.5, 0.4, 0.3);

            // Act
            const near = base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation1: move!, transformation2: [...at(1.5, 0, 0), move!] })!;
            const lines = [move!, [move!]].map(transformation2 => base.mesh.crossingLines({ mesh1: cube, mesh2: cube, transformation2 }));

            // Assert
            expect(near.distance).toBeCloseTo(0.5, 12);
            expect(lines[0]!.length).toBeGreaterThan(0);
            expect(lines[0]).toEqual(lines[1]);
        });

        it("should answer nothing for cubes farther apart than asked, and answer at the very distance asked", () => {
            // Arrange
            const asked = { mesh1: cube, mesh2: cube, transformation2: at(0, 0, 1.5) };

            // Act & Assert
            expect(base.mesh.clearance({ ...asked, within: 0.4 })).toBeUndefined();
            expect(base.mesh.clearance({ ...asked, within: 0.5 })!.distance).toBe(0.5);
        });

        it("should give points in the space both meshes stand in, whichever of them is moved", () => {
            // Arrange
            const turned = [...base.transforms.rotationCenterAxis({ center: [0, 0, 0], axis: [0, 0, 1], angle: 90 }), ...at(0, 0, 10)];
            const bar = prepared(block(4, 1, 1));

            // Act
            const near = base.mesh.clearance({ mesh1: bar, mesh2: cube, transformation1: turned, transformation2: at(0, 3, 10) })!;

            // Assert
            expect(near.distance).toBeCloseTo(0.5, 12);
            expect(near.point1[1]).toBeCloseTo(2, 12);
            expect(near.point2[1]).toBeCloseTo(2.5, 12);
            expect(Math.abs(near.point1[2] - 10)).toBeLessThanOrEqual(0.5);
        });

        it("should call cubes that share a face, and cubes that cross, 0 apart", () => {
            // Act
            const touching = base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation2: at(1, 0, 0) });
            const crossing = base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation2: at(0.5, 0.4, 0.3) });

            // Assert
            expect([touching!.distance, crossing!.distance]).toEqual([0, 0]);
        });

        it.each<[string, Inputs.Base.Point3]>([["a face", [1, 0, 0]], ["an edge", [1, 1, 0]], ["a corner", [1, 1, 1]]])("should call cubes that share %s 0 apart however they are turned, far from the origin too", (_, beside) => {
            // Arrange
            const turned = [20, 50, 140, 200].map(angle => base.transforms.rotationCenterAxis({ center: [0, 0, 0], axis: [1, 2, 3], angle }));

            // Act
            const distances = turned.map(turn => base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation1: [...turn, ...at(30, 7, -11)], transformation2: [...at(...beside), ...turn, ...at(30, 7, -11)] })!.distance);

            // Assert
            expect(distances).toEqual([0, 0, 0, 0]);
        });

        it("should call a separate piece inside a closed mesh 0 apart, whichever mesh is given first, with its point inside", () => {
            // Arrange
            const pieces = prepared(together(block(1, 1, 1, [20, 0, 0]), block(1, 1, 1)));
            const housing = prepared(block(10, 10, 10));

            // Act
            const inside = base.mesh.clearance({ mesh1: housing, mesh2: pieces, transformation1: at(0, 0, 100), transformation2: at(0, 0, 100) })!;
            const around = base.mesh.clearance({ mesh1: pieces, mesh2: housing, transformation1: at(0, 0, 100), transformation2: at(0, 0, 100) })!;

            // Assert
            expect([inside.distance, around.distance]).toEqual([0, 0]);
            expect(inside.point1).toEqual(inside.point2);
            inside.point1.forEach((value, axis) => { expect(Math.abs(value - [0, 0, 100][axis]!)).toBeCloseTo(0.5, 12); });
            expect(around.point1).toEqual(inside.point1);
        });

        it("should look for a piece inside even when no surface is within reach, and measure one in a hollow to the wall", () => {
            // Arrange
            const solid = prepared(block(10, 10, 10));
            const hollow = prepared(together(block(10, 10, 10), facingInwards(block(6, 6, 6))));

            // Act & Assert
            expect(base.mesh.clearance({ mesh1: solid, mesh2: cube, within: 1 })!.distance).toBe(0);
            expect(base.mesh.clearance({ mesh1: hollow, mesh2: cube, within: 1 })).toBeUndefined();
            expect(base.mesh.clearance({ mesh1: hollow, mesh2: cube })!.distance).toBeCloseTo(2.5, 12);
        });

        it("should measure to the wall of an open box, which has no inside, and still call its closed piece one", () => {
            // Arrange
            const open = withoutItsLastTriangle(block(10, 10, 10));
            const beside = together(open, block(10, 10, 10, [20, 0, 0]));

            // Act & Assert
            expect(base.mesh.clearance({ mesh1: prepared(open), mesh2: cube })!.distance).toBeCloseTo(4.5, 12);
            expect(base.mesh.clearance({ mesh1: prepared(beside), mesh2: cube })!.distance).toBeCloseTo(4.5, 12);
            expect(base.mesh.clearance({ mesh1: prepared(beside), mesh2: cube, transformation2: at(20, 0, 0) })!.distance).toBe(0);
        });

        it("should take a box whose corners differ by a rounding from side to side as closed", () => {
            // Arrange
            const { positions, indices } = base.mesh.toIndexed({ mesh: base.mesh.fromIndexed({ mesh: block(10, 10, 10) }), tolerance: 0 });
            const rounded = prepared({ positions: positions.map((value, index) => value + (index % 2) * 1e-7), indices });

            // Act & Assert
            expect(base.mesh.clearance({ mesh1: rounded, mesh2: cube, within: 1 })!.distance).toBe(0);
        });

        it("should find a piece inside a housing whose every triangle is written for both sides, and none in its hollow", () => {
            // Arrange
            const housings = [block(10, 10, 10), together(block(10, 10, 10), block(6, 6, 6)), withoutItsLastTriangle(block(10, 10, 10))].map(onBothSides).map(prepared);

            // Act
            const distances = housings.map(housing => base.mesh.clearance({ mesh1: housing, mesh2: cube, within: 1 })?.distance);

            // Assert
            expect(distances).toEqual([0, undefined, undefined]);
        });

        it("should find a piece inside a housing with a fin on one of its edges", () => {
            // Arrange
            const { positions, indices } = block(10, 10, 10);
            const fin = [positions.length / 3, positions.length / 3 + 1, positions.length / 3 + 2];
            const finned = prepared({ positions: [...positions, -5, -5, -5, 5, -5, -5, 0, -9, -9], indices: [...indices, ...fin] });

            // Act & Assert
            expect(base.mesh.clearance({ mesh1: finned, mesh2: cube, within: 1 })!.distance).toBe(0);
        });

        it("should find a piece inside either of two blocks that share a side", () => {
            // Arrange
            const pair = prepared(together(block(10, 10, 10), block(10, 10, 10, [10, 0, 0])));

            // Act
            const distances = [0, 10].map(x => base.mesh.clearance({ mesh1: pair, mesh2: cube, transformation2: at(x, 0, 0), within: 1 })?.distance);

            // Assert
            expect(distances).toEqual([0, 0]);
        });

        it("should find a piece wherever pieces of a mesh overlap, also where one lies wholly in another", () => {
            // Arrange
            const arms = [
                together(block(4, 2, 2, [-1, 0, 0]), block(4, 2, 2, [1, 0, 0])),
                together(block(4, 2, 2, [-1, 0, 0]), block(4, 1.9, 1.9, [1, 0, 0]), block(3, 1.8, 1.8)),
                together(block(8, 8, 8), block(3, 3, 3)),
                facingInwards(together(block(4, 2, 2, [-1, 0, 0]), block(4, 2, 2, [1, 0, 0]))),
            ].map(prepared);
            const pin = prepared(block(0.2, 0.2, 0.2));

            // Act
            const distances = arms.map(arm => [0, 2].map(x => base.mesh.clearance({ mesh1: arm, mesh2: pin, transformation2: at(x, 0.1, 0.2), within: 0.1 })?.distance));

            // Assert
            expect(distances).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
        });

        it("should find nothing in a hollow where two hollow pieces overlap, nor between two pieces", () => {
            // Arrange
            const shell = (x: number): Inputs.Base.IndexedMesh => together(block(10, 10, 10, [x, 0, 0]), facingInwards(block(9, 9, 9, [x, 0, 0])));
            const mesh1 = prepared(together(shell(-2), shell(2), block(1, 1, 1, [0, 20, 0])));

            // Act
            const distances = [[0, 0, 0], [0, 10, 0]].map(([x, y, z]) => base.mesh.clearance({ mesh1, mesh2: cube, transformation2: at(x!, y!, z!), within: 1 }));

            // Assert
            expect(distances).toEqual([undefined, undefined]);
        });

        it("should answer nothing when one mesh holds no triangles", () => {
            // Arrange
            const empty = prepared({ positions: [], indices: [] });

            // Act & Assert
            expect(base.mesh.clearance({ mesh1: empty, mesh2: cube })).toBeUndefined();
            expect(base.mesh.clearance({ mesh1: cube, mesh2: empty })).toBeUndefined();
        });

        it("should refuse a mesh that was not prepared, a transformation that scales and a distance below 0, by name", () => {
            // Arrange
            const unprepared: unknown = block(1, 1, 1);

            // Act & Assert
            expect(() => base.mesh.clearance({ mesh1: unprepared as Inputs.Base.PreparedMesh, mesh2: cube })).toThrow("`mesh1` is not a prepared mesh; make it with `mesh.prepare` first.");
            expect(() => base.mesh.clearance({ mesh1: cube, mesh2: cube, transformation2: base.transforms.uniformScale({ scale: 2 }) })).toThrow("`transformation2` scales, stretches or mirrors; a prepared mesh is only moved and turned.");
            expect(() => base.mesh.clearance({ mesh1: cube, mesh2: cube, within: -1 })).toThrow("`within` is -1; it must be a number from 0.");
            expect(() => base.mesh.prepare({ mesh: { positions: [0, 0, 0], indices: [0, 1, 2] } })).toThrow("`indices`");
        });
    });

    describe("crossingLines", () => {
        it("should trace a bar pushed through a plate on both faces of the plate, where the plate stands", () => {
            // Arrange
            const plate = prepared(block(10, 10, 1));
            const bar = prepared(block(2, 3, 8));

            // Act
            const lines = base.mesh.crossingLines({ mesh1: plate, mesh2: bar, transformation1: at(0, 0, 50), transformation2: at(0.3, 0.2, 50.1) });

            // Assert
            expect(lines.reduce((total, line) => total + lengthOf(line), 0)).toBeCloseTo(20, 9);
            lines.flatMap(({ start, end }) => [start, end]).forEach(([, , z]) => { expect(Math.abs(z - 50)).toBeCloseTo(0.5, 9); });
        });

        it("should draw nothing for meshes apart from each other, held in each other or empty", () => {
            // Arrange
            const housing = prepared(block(10, 10, 10));

            // Act & Assert
            expect(base.mesh.crossingLines({ mesh1: cube, mesh2: cube, transformation2: at(1.5, 0, 0) })).toEqual([]);
            expect(base.mesh.crossingLines({ mesh1: housing, mesh2: cube })).toEqual([]);
            expect(base.mesh.crossingLines({ mesh1: housing, mesh2: prepared({ positions: [], indices: [] }) })).toEqual([]);
        });
    });
});
