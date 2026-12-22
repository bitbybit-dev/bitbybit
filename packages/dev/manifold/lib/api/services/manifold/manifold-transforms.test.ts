import { describe, it, expect, beforeAll } from "vitest";
import { getManifold } from "../../__test__/kernel";
import type { ManifoldService } from "../../manifold-service";
import type * as Manifold3D from "manifold-3d";
import * as Inputs from "../../inputs";

const CUBE_SIZE = 2;
const CUBE_VOLUME = 8;
const SHIFT = 5;
const SCALE_FACTOR = 3;
const QUARTER_TURN_DEGREES = 90;
const OBLONG: Inputs.Base.Vector3 = [1, 2, 3];
const FAR = 5e8;
const LOOSE = 0.01;

describe("ManifoldTransforms", () => {
    let manifold: ManifoldService;
    let cube: Manifold3D.Manifold;
    const volumeOf = (shape: Manifold3D.Manifold): number =>
        manifold.manifold.evaluate.volume(new Inputs.Manifold.ManifoldDto(shape));
    const boxOf = (shape: Manifold3D.Manifold): Inputs.Base.Vector3[] =>
        manifold.manifold.evaluate.boundingBox(new Inputs.Manifold.ManifoldDto(shape));

    beforeAll(async () => {
        manifold = await getManifold();
        cube = manifold.manifold.shapes.cube(new Inputs.Manifold.CubeDto(true, CUBE_SIZE));
    }, 120_000);

    describe("a solid moved far from the origin", () => {
        const plateSize = 20;
        const drillRadius = 3;
        const drillSegments = 64;
        const away: Inputs.Base.Vector3 = [FAR, FAR, 0];
        const movedAway: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, FAR, FAR, 0, 1];
        const turnedFirst: Inputs.Base.TransformMatrix = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const drilled = (move: (solid: Manifold3D.Manifold) => Manifold3D.Manifold): Manifold3D.Manifold => {
            const { shapes, booleans } = manifold.manifold;
            const plate = shapes.cube(new Inputs.Manifold.CubeDto(true, plateSize));
            const drill = shapes.cylinder(new Inputs.Manifold.CylinderDto(3 * plateSize, drillRadius, drillRadius, drillSegments, true));
            return booleans.subtract({ manifold1: move(plate), manifold2: move(drill) });
        };

        it.each<[string, (solid: Manifold3D.Manifold) => Manifold3D.Manifold]>([
            ["translate", (solid) => manifold.manifold.transforms.translate({ manifold: solid, vector: away })],
            ["translateXYZ", (solid) => manifold.manifold.transforms.translateXYZ({ manifold: solid, x: FAR, y: FAR, z: 0 })],
            ["translateByVectors", (solid) => manifold.manifold.transforms.translateByVectors({ manifold: solid, vectors: [away] })[0]!],
            ["transform", (solid) => manifold.manifold.transforms.transform({ manifold: solid, transform: movedAway })],
            ["transforms", (solid) => manifold.manifold.transforms.transforms({ manifold: solid, transforms: [turnedFirst, movedAway] })],
            ["warp", (solid) => manifold.manifold.transforms.warp({ manifold: solid, warpFunc: (vertex) => { vertex[0] += FAR; vertex[1] += FAR; } })],
        ])("should be drilled as it is at the origin when %s moved it", (_name, move) => {
            // Arrange
            const atOrigin = drilled((solid) => solid);

            // Act
            const farAway = drilled(move);

            // Assert
            expect(manifold.manifold.evaluate.genus({ manifold: farAway })).toBe(1);
            expect(volumeOf(farAway)).toBeCloseTo(volumeOf(atOrigin), 3);
        });

        it.each<[string, (solid: Manifold3D.Manifold, x: number) => Manifold3D.Manifold]>([
            ["wrapped in its hull", (solid) => manifold.manifold.operations.hull({ manifold: solid })],
            ["wrapped in a hull with itself", (solid) => manifold.manifold.operations.hullPoints({ points: [solid] })],
            ["trimmed by a plane", (solid, x) => manifold.manifold.booleans.trimByPlane({ manifold: solid, normal: [1, 0, 0], originOffset: x + 1 })],
            ["split by a plane", (solid, x) => manifold.manifold.booleans.splitByPlane({ manifold: solid, normal: [1, 0, 0], originOffset: x + 1 })[0]!],
            ["simplified", (solid) => manifold.manifold.operations.simplify({ manifold: solid, tolerance: 0.001 })],
        ])("should come out as it does at the origin when it is %s", (_name, change) => {
            // Arrange
            const ball = manifold.manifold.shapes.sphere(new Inputs.Manifold.SphereDto(5, 24));

            // Act
            const farAway = change(manifold.manifold.transforms.translate({ manifold: ball, vector: away }), FAR);

            // Assert
            expect(volumeOf(farAway)).toBeCloseTo(volumeOf(change(ball, 0)), 1);
        });
    });

    describe("the tolerance of a solid that is moved", () => {
        const toleranceOf = (solid: Manifold3D.Manifold): number => manifold.manifold.evaluate.tolerance({ manifold: solid });
        const loose = (): Manifold3D.Manifold => manifold.manifold.operations.setTolerance({ manifold: cube, tolerance: LOOSE });

        it.each<[string, (solid: Manifold3D.Manifold) => Manifold3D.Manifold]>([
            ["translated", (solid) => manifold.manifold.transforms.translate({ manifold: solid, vector: [1000, 0, 0] })],
            ["rotated", (solid) => manifold.manifold.transforms.rotate({ manifold: solid, vector: [0, 0, 45] })],
            ["rotated by components", (solid) => manifold.manifold.transforms.rotateXYZ({ manifold: solid, x: 45, y: 0, z: 0 })],
            ["mirrored", (solid) => manifold.manifold.transforms.mirror({ manifold: solid, normal: [1, 1, 0] })],
        ])("should stay as it was when the solid is %s", (_name, move) => {
            // Act
            const moved = move(loose());

            // Assert
            expect(toleranceOf(moved)).toBeCloseTo(LOOSE, 9);
        });

        it.each<[string, (solid: Manifold3D.Manifold) => Manifold3D.Manifold]>([
            ["scale", (solid) => manifold.manifold.transforms.scale({ manifold: solid, vector: [1, -SCALE_FACTOR, 1] })],
            ["scale3D", (solid) => manifold.manifold.transforms.scale3D({ manifold: solid, vector: [1, 1, SCALE_FACTOR] })],
            ["transform", (solid) => manifold.manifold.transforms.transform({ manifold: solid, transform: [0, SCALE_FACTOR, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 7, 0, 0, 1] })],
            ["transforms", (solid) => manifold.manifold.transforms.transforms({ manifold: solid, transforms: [[SCALE_FACTOR, 0, 0, 0, 0, SCALE_FACTOR, 0, 0, 0, 0, SCALE_FACTOR, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 0, 0, 1]] })],
        ])("should grow with the largest factor %s stretches the solid by", (_name, stretch) => {
            // Act
            const stretched = stretch(loose());

            // Assert
            expect(toleranceOf(stretched)).toBeCloseTo(SCALE_FACTOR * LOOSE, 9);
        });
    });

    describe("translateXYZ", () => {
        it("should move the solid without changing its volume", () => {
            // Arrange
            const inputs = new Inputs.Manifold.TranslateXYZDto(cube, SHIFT, 0, 0);

            // Act
            const moved = manifold.manifold.transforms.translateXYZ(inputs);

            // Assert
            expect(volumeOf(moved)).toBeCloseTo(CUBE_VOLUME, 6);
            const [min, max] = boxOf(moved) as [Inputs.Base.Vector3, Inputs.Base.Vector3];
            expect(min[0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
            expect(max[0]).toBeCloseTo(SHIFT + CUBE_SIZE / 2, 6);
        });
    });

    describe("scale3D", () => {
        it("should multiply the volume by the product of the three factors", () => {
            // Arrange
            const inputs = new Inputs.Manifold.Scale3DDto(cube, OBLONG);

            // Act
            const scaled = manifold.manifold.transforms.scale3D(inputs);

            // Assert
            const expected = CUBE_VOLUME * OBLONG[0] * OBLONG[1] * OBLONG[2];
            expect(volumeOf(scaled)).toBeCloseTo(expected, 6);
            const [min, max] = boxOf(scaled) as [Inputs.Base.Vector3, Inputs.Base.Vector3];
            expect(max[2] - min[2]).toBeCloseTo(CUBE_SIZE * OBLONG[2], 6);
        });

        it("should cube the volume factor when scaling uniformly", () => {
            // Arrange
            const inputs = new Inputs.Manifold.Scale3DDto(cube, [SCALE_FACTOR, SCALE_FACTOR, SCALE_FACTOR]);

            // Act
            const scaled = manifold.manifold.transforms.scale3D(inputs);

            // Assert
            expect(volumeOf(scaled)).toBeCloseTo(CUBE_VOLUME * SCALE_FACTOR ** 3, 6);
        });
    });

    describe("rotateXYZ", () => {
        it("should preserve volume, and a quarter turn should map one axis onto another", () => {
            // Arrange
            const oblong = manifold.manifold.transforms.scale3D(new Inputs.Manifold.Scale3DDto(cube, OBLONG));
            const inputs = new Inputs.Manifold.RotateXYZDto(oblong, QUARTER_TURN_DEGREES, 0, 0);
            const [beforeMin, beforeMax] = boxOf(oblong) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Act
            const turned = manifold.manifold.transforms.rotateXYZ(inputs);

            // Assert
            expect(volumeOf(turned)).toBeCloseTo(volumeOf(oblong), 6);
            const [afterMin, afterMax] = boxOf(turned) as [Inputs.Base.Vector3, Inputs.Base.Vector3];
            expect(afterMax[1] - afterMin[1]).toBeCloseTo(beforeMax[2] - beforeMin[2], 6);
            expect(afterMax[2] - afterMin[2]).toBeCloseTo(beforeMax[1] - beforeMin[1], 6);
        });
    });

    describe("mirror", () => {
        it("should reflect the solid across the plane without changing its volume", () => {
            // Arrange
            const offset = manifold.manifold.transforms.translateXYZ(new Inputs.Manifold.TranslateXYZDto(cube, SHIFT, 0, 0));
            const inputs = new Inputs.Manifold.MirrorDto(offset, [1, 0, 0]);

            // Act
            const mirrored = manifold.manifold.transforms.mirror(inputs);

            // Assert
            expect(volumeOf(mirrored)).toBeCloseTo(CUBE_VOLUME, 6);
            const [min, max] = boxOf(mirrored) as [Inputs.Base.Vector3, Inputs.Base.Vector3];
            expect(min[0]).toBeCloseTo(-SHIFT - CUBE_SIZE / 2, 6);
            expect(max[0]).toBeCloseTo(-SHIFT + CUBE_SIZE / 2, 6);
        });
    });

    describe("scale", () => {
        it("should scale each axis by its own factor", () => {
            // Act
            const scaled = manifold.manifold.transforms.scale(new Inputs.Manifold.Scale3DDto(cube, OBLONG));
            const [min, max] = boxOf(scaled) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Assert
            expect(max[0] - min[0]).toBeCloseTo(CUBE_SIZE * OBLONG[0], 6);
            expect(max[2] - min[2]).toBeCloseTo(CUBE_SIZE * OBLONG[2], 6);
        });
    });

    describe("translate", () => {
        it("should move the solid by the vector it was given", () => {
            // Act
            const moved = manifold.manifold.transforms.translate(new Inputs.Manifold.TranslateDto(cube, [SHIFT, 0, 0]));
            const [min] = boxOf(moved) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Assert
            expect(min[0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
        });

        it("should not change the volume", () => {
            // Act
            const moved = manifold.manifold.transforms.translate(new Inputs.Manifold.TranslateDto(cube, [SHIFT, 0, 0]));

            // Assert
            expect(volumeOf(moved)).toBeCloseTo(CUBE_VOLUME, 6);
        });
    });

    describe("translateByVectors", () => {
        it("should place one copy per vector it was given", () => {
            // Act
            const copies = manifold.manifold.transforms.translateByVectors(
                new Inputs.Manifold.TranslateByVectorsDto(cube, [[SHIFT, 0, 0], [0, SHIFT, 0]]));

            // Assert
            expect(copies).toHaveLength(2);
            const [alongX, alongY] = copies.map((copy) => boxOf(copy) as [Inputs.Base.Vector3, Inputs.Base.Vector3]);
            expect(alongX![0][0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
            expect(alongY![0][1]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
        });
    });

    describe("rotate", () => {
        it("should turn the solid by the angles the vector holds", () => {
            const oblong = manifold.manifold.transforms.scale(new Inputs.Manifold.Scale3DDto(cube, OBLONG));

            // Act
            const turned = manifold.manifold.transforms.rotate(new Inputs.Manifold.RotateDto(oblong, [0, 0, QUARTER_TURN_DEGREES]));
            const [min, max] = boxOf(turned) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            expect(max[1] - min[1]).toBeCloseTo(CUBE_SIZE * OBLONG[0], 6);
        });
    });

    describe("transform", () => {
        it("should apply the matrix it was given", () => {
            const translate: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, SHIFT, 0, 0, 1];

            // Act
            const moved = manifold.manifold.transforms.transform(new Inputs.Manifold.TransformDto(cube, translate));
            const [min] = boxOf(moved) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Assert
            expect(min[0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
        });
    });

    describe("transforms", () => {
        it("should apply every matrix in turn", () => {
            // Arrange
            const alongX: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, SHIFT, 0, 0, 1];
            const alongY: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, SHIFT, 0, 1];

            // Act
            const moved = manifold.manifold.transforms.transforms(new Inputs.Manifold.TransformsDto(cube, [alongX, alongY]));
            const [min] = boxOf(moved) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Assert
            expect(min[0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
            expect(min[1]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
        });

        it("should refuse a call that names no transform at all", () => {
            expect(() => manifold.manifold.transforms.transforms(new Inputs.Manifold.TransformsDto(cube, [])))
                .toThrow("At least one transform is required");
        });
    });

    describe("warp", () => {
        it("should move every vertex the way the function says", () => {
            // Act
            const warped = manifold.manifold.transforms.warp({
                manifold: cube,
                warpFunc: (vertex) => { vertex[0] += SHIFT; },
            });
            const [min] = boxOf(warped) as [Inputs.Base.Vector3, Inputs.Base.Vector3];

            // Assert
            expect(min[0]).toBeCloseTo(SHIFT - CUBE_SIZE / 2, 6);
        });
    });
});
