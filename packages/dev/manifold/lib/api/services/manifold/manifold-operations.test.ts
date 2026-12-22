import { describe, it, expect, beforeAll } from "vitest";
import { getManifold } from "../../__test__/kernel";
import type { ManifoldService } from "../../manifold-service";
import type * as Manifold3D from "manifold-3d";
import * as Inputs from "../../inputs";

const CUBE_SIZE = 2;
const CUBE_VOLUME = 8;
const CUBE_TRIANGLES = 12;
const CORNERS: Inputs.Base.Point3[] = [
    [0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2],
];
const TETRAHEDRON_VOLUME = 8 / 6;
const SEPARATION = 10;
const TWO_PARTS = 2;
const REFINEMENT = 3;
const FAR = 5e8;

describe("ManifoldOperations", () => {
    let manifold: ManifoldService;
    let cube: Manifold3D.Manifold;
    const volumeOf = (shape: Manifold3D.Manifold): number =>
        manifold.manifold.evaluate.volume(new Inputs.Manifold.ManifoldDto(shape));
    const trianglesOf = (shape: Manifold3D.Manifold): number =>
        manifold.manifold.evaluate.numTri(new Inputs.Manifold.ManifoldDto(shape));
    const toleranceOf = (shape: Manifold3D.Manifold): number =>
        manifold.manifold.evaluate.tolerance(new Inputs.Manifold.ManifoldDto(shape));

    beforeAll(async () => {
        manifold = await getManifold();
        cube = manifold.manifold.shapes.cube(new Inputs.Manifold.CubeDto(true, CUBE_SIZE));
    }, 120_000);

    describe("hullPoints", () => {
        it("should wrap four points in the tetrahedron they define", () => {
            // Arrange
            const inputs = new Inputs.Manifold.HullPointsDto(CORNERS);

            // Act
            const hull = manifold.manifold.operations.hullPoints(inputs);

            // Assert
            expect(volumeOf(hull)).toBeCloseTo(TETRAHEDRON_VOLUME, 6);
        });

        it.each<[string, Inputs.Base.Vector3]>([
            ["on one side", [FAR, 0, 0]],
            ["on the other side", [0, -FAR, 0]],
            ["along every axis", [FAR, -FAR, FAR]],
        ])("should wrap points far from the origin %s as it wraps them there, with a tolerance that fits their size", (_name, [dx, dy, dz]) => {
            // Arrange
            const far = CORNERS.map(([x, y, z]): Inputs.Base.Point3 => [x + dx, y + dy, z + dz]);

            // Act
            const hull = manifold.manifold.operations.hullPoints(new Inputs.Manifold.HullPointsDto(far));

            // Assert
            expect(volumeOf(hull)).toBeCloseTo(TETRAHEDRON_VOLUME, 6);
            expect(toleranceOf(hull)).toBeGreaterThan(0);
            expect(toleranceOf(hull)).toBeLessThan(CUBE_SIZE / 1000);
        });

        it("should keep every coordinate of points far from the origin along one axis to the last bit", () => {
            // Arrange
            const least = FAR + 0.1;
            const most = FAR + 1 / 3;
            const far: Inputs.Base.Point3[] = [[least, 0.7, -0.7], [most, 0.7, -0.7], [least, 3.1, -0.7], [least, 0.7, -3.1]];

            // Act
            const hull = manifold.manifold.operations.hullPoints(new Inputs.Manifold.HullPointsDto(far));

            // Assert
            expect(manifold.manifold.evaluate.boundingBox(new Inputs.Manifold.ManifoldDto(hull))).toEqual([[least, 0.7, -3.1], [most, 3.1, -0.7]]);
        });

        it("should wrap a solid and a point far from the origin together, and leave the solid as it was", () => {
            // Arrange
            const far = manifold.manifold.transforms.translate({ manifold: cube, vector: [FAR, FAR, 0] });
            const pyramidOnTheCube = CUBE_VOLUME + CUBE_SIZE ** 2 * 3 / 3;

            // Act
            const hull = manifold.manifold.operations.hullPoints(new Inputs.Manifold.HullPointsDto<(Inputs.Base.Point3 | Manifold3D.Manifold)[]>([far, [FAR, FAR, CUBE_SIZE / 2 + 3]]));

            // Assert
            expect(volumeOf(hull)).toBeCloseTo(pyramidOnTheCube, 6);
            expect(volumeOf(far)).toBeCloseTo(CUBE_VOLUME, 6);
        });

        it("should pass over an empty solid beside points far from the origin", () => {
            // Arrange
            const nothing = manifold.manifold.booleans.subtract({ manifold1: cube, manifold2: cube });
            const far = CORNERS.map(([x, y, z]): Inputs.Base.Point3 => [x + FAR, y, z]);

            // Act
            const hull = manifold.manifold.operations.hullPoints(new Inputs.Manifold.HullPointsDto<(Inputs.Base.Point3 | Manifold3D.Manifold)[]>([nothing, ...far]));

            // Assert
            expect(volumeOf(hull)).toBeCloseTo(TETRAHEDRON_VOLUME, 6);
        });

        it("should wrap points on both sides of the origin where they are", () => {
            // Arrange
            const wide: Inputs.Base.Point3[] = [[-FAR, 0, 0], [FAR, 0, 0], [0, FAR, 0], [0, 0, FAR]];

            // Act
            const hull = manifold.manifold.operations.hullPoints(new Inputs.Manifold.HullPointsDto(wide));

            // Assert
            expect(volumeOf(hull) / FAR ** 3).toBeCloseTo(1 / 3, 9);
        });
    });

    describe("hull", () => {
        it("should leave a convex solid as it is", () => {
            // Act
            const hull = manifold.manifold.operations.hull(new Inputs.Manifold.ManifoldDto(cube));

            // Assert
            expect(volumeOf(hull)).toBeCloseTo(CUBE_VOLUME, 6);
        });
    });

    describe("compose and decompose", () => {
        it("should join separate solids and take them apart again", () => {
            // Arrange
            const apart = manifold.manifold.transforms.translateXYZ(
                new Inputs.Manifold.TranslateXYZDto(cube, SEPARATION, 0, 0));

            // Act
            const composed = manifold.manifold.operations.compose(new Inputs.Manifold.ManifoldsDto([cube, apart]));
            const parts = manifold.manifold.operations.decompose(new Inputs.Manifold.ManifoldDto(composed));

            // Assert
            expect(volumeOf(composed)).toBeCloseTo(2 * CUBE_VOLUME, 6);
            expect(parts).toHaveLength(TWO_PARTS);
            for (const part of parts) {
                expect(volumeOf(part)).toBeCloseTo(CUBE_VOLUME, 6);
            }
        });
    });

    describe("refine", () => {
        it("should subdivide the surface without changing the volume of a flat-faced solid", () => {
            // Arrange
            const inputs = new Inputs.Manifold.ManifoldRefineDto(cube, REFINEMENT);

            // Act
            const refined = manifold.manifold.operations.refine(inputs);

            // Assert
            expect(trianglesOf(refined)).toBeGreaterThan(CUBE_TRIANGLES);
            expect(volumeOf(refined)).toBeCloseTo(CUBE_VOLUME, 6);
        });
    });

    describe("project", () => {
        it("should flatten a solid into the cross section of its shadow", () => {
            // Act
            const projected = manifold.manifold.operations.project(new Inputs.Manifold.ManifoldDto(cube));

            // Assert
            const area = manifold.crossSection.evaluate.area(new Inputs.Manifold.CrossSectionDto(projected));
            expect(area).toBeCloseTo(CUBE_SIZE * CUBE_SIZE, 6);
        });
    });

    describe("slice", () => {
        it("should cut the solid at a plane and give back that cross section", () => {
            // Act
            const sliced = manifold.manifold.operations.slice(new Inputs.Manifold.SliceDto(cube));

            // Assert
            const area = manifold.crossSection.evaluate.area(new Inputs.Manifold.CrossSectionDto(sliced));
            expect(area).toBeCloseTo(CUBE_SIZE * CUBE_SIZE, 6);
        });
    });

    describe("asOriginal", () => {
        it("should give back a solid of the same volume, with an identity of its own", () => {
            // Act
            const original = manifold.manifold.operations.asOriginal(new Inputs.Manifold.ManifoldDto(cube));

            // Assert
            expect(volumeOf(original)).toBeCloseTo(volumeOf(cube), 6);
            expect(manifold.manifold.evaluate.originalID(new Inputs.Manifold.ManifoldDto(original))).toBeGreaterThanOrEqual(0);
        });
    });

    describe("reserveIds", () => {
        it("should hand out the first of a run of identities", () => {
            // Act
            const first = manifold.manifold.operations.reserveIds(new Inputs.Manifold.CountDto(4));
            const next = manifold.manifold.operations.reserveIds(new Inputs.Manifold.CountDto(4));

            // Assert
            expect(next).toBeGreaterThanOrEqual(first + 4);
        });
    });

    describe("setTolerance", () => {
        it("should hold the tolerance it was given", () => {
            // Act
            const loosened = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(cube, 0.1));

            // Assert
            expect(toleranceOf(loosened)).toBeCloseTo(0.1, 6);
        });

        it("should drop the detail finer than a tolerance it raises", () => {
            // Arrange
            const sphere = manifold.manifold.shapes.sphere(new Inputs.Manifold.SphereDto(1, 128));

            // Act
            const coarser = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(sphere, 0.05));

            // Assert
            expect(trianglesOf(coarser)).toBeLessThan(trianglesOf(sphere) / 4);
        });

        it("should keep every triangle when it lowers the tolerance", () => {
            // Arrange
            const sphere = manifold.manifold.shapes.sphere(new Inputs.Manifold.SphereDto(1, 128));

            // Act
            const finer = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(sphere, 1e-9));

            // Assert
            expect(trianglesOf(finer)).toBe(trianglesOf(sphere));
        });

        it("should give the finest tolerance the kernel has when asked for none", () => {
            // Act
            const finest = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(cube, 0));

            // Assert
            expect(toleranceOf(finest)).toBeCloseTo(1e-12, 15);
        });

        it("should give back an empty solid as it is", () => {
            // Arrange
            const empty = manifold.manifold.booleans.subtract(new Inputs.Manifold.TwoManifoldsDto(cube, cube));

            // Act
            const loosened = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(empty, 0.1));

            // Assert
            expect(manifold.manifold.evaluate.isEmpty(new Inputs.Manifold.ManifoldDto(loosened))).toBe(true);
            expect(toleranceOf(loosened)).toBe(0);
        });
    });

    describe("refineToTolerance", () => {
        it("should divide the faces of a curved solid until they meet the tolerance", () => {
            const sphere = manifold.manifold.shapes.sphere(new Inputs.Manifold.SphereDto(1, 8));
            const loosened = manifold.manifold.operations.setTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(sphere, 0.1));

            // Act
            const refined = manifold.manifold.operations.refineToTolerance(new Inputs.Manifold.ManifoldRefineToleranceDto(loosened, 0.001));

            // Assert
            expect(trianglesOf(refined)).toBeGreaterThanOrEqual(trianglesOf(sphere));
            expect(volumeOf(refined)).toBeGreaterThan(0);
        });
    });

    describe("refineToLength", () => {
        it("should divide every edge longer than the length it was given", () => {
            // Act
            const refined = manifold.manifold.operations.refineToLength(new Inputs.Manifold.ManifoldRefineLengthDto(cube, 0.5));

            // Assert
            expect(trianglesOf(refined)).toBeGreaterThan(trianglesOf(cube));
            expect(volumeOf(refined)).toBeCloseTo(CUBE_VOLUME, 5);
        });
    });

    describe("calculateNormals", () => {
        it("should give the solid a property channel holding its normals", () => {
            // Act
            const withNormals = manifold.manifold.operations.calculateNormals(new Inputs.Manifold.CalculateNormalsDto(cube, 0, 60));

            // Assert
            expect(manifold.manifold.evaluate.numProp(new Inputs.Manifold.ManifoldDto(withNormals))).toBeGreaterThanOrEqual(3);
        });

        it.each([2, -1, Number.NaN])("should refuse the normal channel %d, the first being the only one, and name the option", (channel) => {
            // Act
            const storing = (): unknown => manifold.manifold.operations.calculateNormals(new Inputs.Manifold.CalculateNormalsDto(cube, channel, 60));

            // Assert
            expect(storing).toThrow(`normalIdx must be 0, got ${channel}`);
        });
    });

    describe("calculateCurvature", () => {
        it("should give the solid property channels holding its curvature", () => {
            // Act
            const withCurvature = manifold.manifold.operations.calculateCurvature({ manifold: cube, gaussianIdx: 0, meanIdx: 1 });

            // Assert
            expect(manifold.manifold.evaluate.numProp(new Inputs.Manifold.ManifoldDto(withCurvature))).toBeGreaterThanOrEqual(2);
        });
    });

    describe("smoothOut", () => {
        it("should leave a cube alone, every edge of it being sharp", () => {
            // Act
            const smoothed = manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(cube, 60, 0));

            // Assert
            expect(volumeOf(smoothed)).toBeCloseTo(CUBE_VOLUME, 5);
        });

        it("should round a cube outwards once it is refined, when the angle lets its edges through", () => {
            // Arrange
            const smoothed = manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(cube, 180, 0));

            // Act
            const refined = manifold.manifold.operations.refine(new Inputs.Manifold.ManifoldRefineDto(smoothed, 8));

            // Assert
            expect(volumeOf(refined)).toBeGreaterThan(CUBE_VOLUME * 1.1);
        });

        it.each([0.5, -1, Number.NaN])("should refuse the smoothness %d of sharp edges, naming the option", (smoothness) => {
            // Act
            const rounding = (): unknown => manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(cube, 60, smoothness));

            // Assert
            expect(rounding).toThrow(`minSmoothness must be 0, got ${smoothness}`);
        });

        describe("on a solid that carries properties of its own", () => {
            const colour = [1, 0.5, 0.25];
            let coloured: Manifold3D.Manifold;
            const coloursOf = (solid: Manifold3D.Manifold): string[] => {
                const { numProp, vertProperties } = solid.getMesh();
                const colours = Array.from({ length: vertProperties.length / numProp }, (_, vertex) => vertProperties.slice(vertex * numProp + 3, (vertex + 1) * numProp).join());
                return [...new Set(colours)];
            };

            beforeAll(() => {
                coloured = manifold.manifold.operations.setProperties({
                    manifold: cube,
                    numProp: colour.length,
                    propFunc: (properties) => {
                        colour.forEach((value, channel) => { properties[channel] = value; });
                    },
                });
            });

            it("should keep those properties, also through the refining and a turn that follow", () => {
                // Act
                const smoothed = manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(coloured, 180, 0));
                const refined = manifold.manifold.operations.refine(new Inputs.Manifold.ManifoldRefineDto(smoothed, 2));
                const turned = manifold.manifold.transforms.rotate({ manifold: refined, vector: [0, 0, 90] });

                // Assert
                expect(coloursOf(turned)).toStrictEqual([colour.join()]);
            });

            it("should round it as it rounds one without any", () => {
                // Arrange
                const rounded = (solid: Manifold3D.Manifold): number => {
                    const smoothed = manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(solid, 180, 0));
                    return volumeOf(manifold.manifold.operations.refine(new Inputs.Manifold.ManifoldRefineDto(smoothed, 8)));
                };

                // Act
                const volume = rounded(coloured);

                // Assert
                expect(volume).toBeCloseTo(rounded(cube), 9);
            });

            it("should keep its tolerance", () => {
                // Act
                const smoothed = manifold.manifold.operations.smoothOut(new Inputs.Manifold.ManifoldSmoothOutDto(coloured, 60, 0));

                // Assert
                expect(toleranceOf(smoothed)).toBe(toleranceOf(coloured));
            });
        });
    });

    describe("smoothByNormals", () => {
        it("should give back a solid built from the normals it was pointed at", () => {
            // Arrange
            const withNormals = manifold.manifold.operations.calculateNormals(new Inputs.Manifold.CalculateNormalsDto(cube, 0, 60));

            // Act
            const smoothed = manifold.manifold.operations.smoothByNormals(new Inputs.Manifold.ManifoldSmoothByNormalsDto(withNormals, 0));

            // Assert
            expect(volumeOf(smoothed)).toBeCloseTo(CUBE_VOLUME, 5);
        });
    });

    describe("simplify", () => {
        it("should not add triangles to a shape already as simple as it can be", () => {
            // Act
            const simplified = manifold.manifold.operations.simplify(new Inputs.Manifold.ManifoldSimplifyDto(cube, 0.01));

            // Assert
            expect(trianglesOf(simplified)).toBeLessThanOrEqual(CUBE_TRIANGLES);
        });
    });

    describe("setProperties", () => {
        it("should write the property channels the function fills in", () => {
            // Act
            const withProperties = manifold.manifold.operations.setProperties({
                manifold: cube,
                numProp: 1,
                propFunc: (newProp) => { newProp[0] = 1; },
            });

            // Assert
            expect(manifold.manifold.evaluate.numProp(new Inputs.Manifold.ManifoldDto(withProperties))).toBe(1);
        });
    });
});
