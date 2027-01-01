import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();

describe("MeshBitByBit bodies unit tests", () => {
    const bar = (): Inputs.Base.IndexedMesh => base.mesh.extrude({ outline: [[0, 0], [0.04, 0], [0.04, 0.02], [0, 0.02]], depth: 0.5 });

    describe("isClosed", () => {
        const triangles = (mesh: Inputs.Base.IndexedMesh, keep: number): Inputs.Base.IndexedMesh => ({ positions: mesh.positions, indices: mesh.indices.slice(0, keep * 3) });

        it("should find a bar closed whose faces have corners of their own", () => {
            // Arrange
            const own = bar();

            // Act
            const isClosed = base.mesh.isClosed({ mesh: own });

            // Assert
            expect(own.positions.length / 3).toBe(24);
            expect(isClosed).toBe(true);
        });

        it("should find it open once a triangle is gone, and a second closed piece beside it no help", () => {
            // Arrange
            const open = triangles(bar(), 11);

            // Act
            const answers = [open, base.mesh.joinMeshes({ meshes: [bar(), open] }), { positions: [], indices: [] }].map(mesh => base.mesh.isClosed({ mesh }));

            // Assert
            expect(answers).toStrictEqual([false, false, false]);
        });

        it.each<[string, number, number]>([
            ["tiny", 1e-6, 0],
            ["far away", 0.01, 500_000],
        ])("should tell a closed mesh from an open one when it is %s", (_, size, away) => {
            // Arrange
            const closed = base.mesh.transformMesh({ mesh: bar(), transformation: [...base.transforms.uniformScale({ scale: size }), ...base.transforms.translationXYZ({ translation: [away, 0, 0] })] });

            // Act
            const answers = [closed, triangles(closed, 11)].map(mesh => base.mesh.isClosed({ mesh }));

            // Assert
            expect(answers).toStrictEqual([true, false]);
        });
    });

    describe("massProperties", () => {
        it("should weigh a steel bar as the textbook does", () => {
            // Act
            const { volume, mass, center, inertia } = base.mesh.massProperties({ mesh: bar(), density: 7850 });

            // Assert
            expect(volume).toBeCloseTo(0.0004, 12);
            expect(mass).toBeCloseTo(3.14, 10);
            expect(center.map(value => Number(value.toFixed(9)))).toStrictEqual([0.02, 0.25, -0.01]);
            expect(inertia.yy).toBeCloseTo(3.14 * (0.04 ** 2 + 0.02 ** 2) / 12, 12);
            expect(inertia.xx).toBeCloseTo(3.14 * (0.02 ** 2 + 0.5 ** 2) / 12, 12);
        });

        it("should take the density 1 when none is given", () => {
            // Act
            const { volume, mass } = base.mesh.massProperties(new Inputs.Mesh.MassPropertiesDto(bar()));

            // Assert
            expect(mass).toBe(volume);
        });

        it.each([[0], [-1], [Number.NaN], [Infinity]])("should refuse the density %s by its name", density => {
            // Act
            const act = (): unknown => base.mesh.massProperties({ mesh: bar(), density });

            // Assert
            expect(act).toThrow(/density/);
        });
    });

    const ball = (at: Inputs.Base.Point3): Inputs.Base.MassProperties => ({ volume: 1, mass: 1, center: at, inertia: { xx: 0.4, yy: 0.4, zz: 0.4, xy: 0, xz: 0, yz: 0 } });

    describe("transformMassProperties", () => {
        it("should give what weighing the moved bar gives", () => {
            // Arrange
            const transformation: Inputs.Base.TransformMatrixes = [...base.transforms.rotationCenterX({ center: [0, 0, 0], angle: 35 }), ...base.transforms.translationXYZ({ translation: [1, 2, 3] })];
            const weighed = base.mesh.massProperties({ mesh: bar(), density: 7850 });
            const expected = base.mesh.massProperties({ mesh: base.mesh.transformMesh({ mesh: bar(), transformation }), density: 7850 });

            // Act
            const moved = base.mesh.transformMassProperties(new Inputs.Mesh.TransformMassPropertiesDto(weighed, transformation));

            // Assert
            moved.center.forEach((value, axis) => { expect(value).toBeCloseTo(expected.center[axis]!, 10); });
            expect(moved.inertia.yy).toBeCloseTo(expected.inertia.yy, 10);
            expect(moved.inertia.yz).toBeCloseTo(expected.inertia.yz, 10);
            expect(Math.abs(moved.inertia.yz)).toBeGreaterThan(0.01);
        });

        it("should refuse a matrix that resizes", () => {
            // Arrange
            const transformation = base.transforms.scaleXYZ({ scaleXyz: [2, 2, 2] });

            // Act
            const act = (): unknown => base.mesh.transformMassProperties({ properties: ball([0, 0, 0]), transformation });

            // Assert
            expect(act).toThrow(/transformation.*weighed again/);
        });

        it.each<[object]>([[{}], [{ ...ball([0, 0, 0]), mass: Number.NaN }], [{ ...ball([0, 0, 0]), inertia: { xx: 1 } }], [{ ...ball([0, 0, 0]), center: [0, 0] }]])("should refuse %o as mass properties", properties => {
            // Act
            const act = (): unknown => base.mesh.transformMassProperties({ properties: properties as Inputs.Base.MassProperties, transformation: [base.transforms.identity()] });

            // Assert
            expect(act).toThrow(/properties.*massProperties/);
        });
    });

    describe("joinMassProperties", () => {
        it("should put the middle of two equal balls halfway and count how far out they are", () => {
            // Act
            const joined = base.mesh.joinMassProperties(new Inputs.Mesh.JoinMassPropertiesDto([ball([0, 0, 0]), ball([2, 0, 0])]));

            // Assert
            expect(joined).toStrictEqual({ volume: 2, mass: 2, center: [1, 0, 0], inertia: { xx: 0.8, yy: 2.8, zz: 2.8, xy: 0, xz: 0, yz: 0 } });
        });

        it("should refuse an empty list and name the body that is none", () => {
            // Act
            const nothing = (): unknown => base.mesh.joinMassProperties({ properties: [] });
            const wrong = (): unknown => base.mesh.joinMassProperties({ properties: [ball([0, 0, 0]), {} as Inputs.Base.MassProperties] });

            // Assert
            expect(nothing).toThrow(/properties/);
            expect(wrong).toThrow(/properties\[1\]/);
        });
    });

    describe("convexHull", () => {
        const points: Inputs.Base.Point3[] = [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2], [0.2, 0.2, 0.2]];

        it("should wrap the points and leave out the one inside", () => {
            // Act
            const hull = base.mesh.convexHull(new Inputs.Mesh.ConvexHullDto(points));

            // Assert
            expect(hull.positions).toHaveLength(12);
            expect(base.mesh.massProperties({ mesh: hull }).volume).toBeCloseTo(8 / 6, 12);
        });

        it("should keep to the corners it may have", () => {
            // Arrange
            const ball = base.mesh.toIndexed({ mesh: base.mesh.icosphere({ radius: 1, detail: 3, center: [0, 0, 0] }) });
            const around = Array.from({ length: ball.positions.length / 3 }, (_, at): Inputs.Base.Point3 => [ball.positions[at * 3]!, ball.positions[at * 3 + 1]!, ball.positions[at * 3 + 2]!]);

            // Act
            const hull = base.mesh.convexHull({ points: around, mostCorners: 20 });

            // Assert
            expect(hull.positions).toHaveLength(60);
        });

        it.each([[3], [4.5], [Number.NaN]])("should refuse %s as the most corners by its name", mostCorners => {
            // Act
            const act = (): unknown => base.mesh.convexHull({ points, mostCorners });

            // Assert
            expect(act).toThrow(/mostCorners/);
        });

        it("should refuse a point that is not one", () => {
            // Act
            const act = (): unknown => base.mesh.convexHull({ points: [[0, 0, Number.NaN]] });

            // Assert
            expect(act).toThrow(/points/);
        });
    });
});
