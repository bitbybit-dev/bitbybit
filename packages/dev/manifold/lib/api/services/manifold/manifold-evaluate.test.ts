import { describe, it, expect, beforeAll } from "vitest";
import { getManifold } from "../../__test__/kernel";
import type { ManifoldService } from "../../manifold-service";
import type * as Manifold3D from "manifold-3d";
import * as Inputs from "../../inputs";

const CUBE_SIZE = 2;
const CUBE_VERTICES = 8;
const CUBE_TRIANGLES = 12;
const CUBE_EDGES = CUBE_VERTICES + CUBE_TRIANGLES - 2;
const GENUS_OF_A_BALL = 0;
const GAP = 3;
const NO_PROPERTIES = 0;

describe("ManifoldEvaluate", () => {
    let manifold: ManifoldService;
    let cube: Manifold3D.Manifold;
    let measure: Inputs.Manifold.ManifoldDto<Manifold3D.Manifold>;

    beforeAll(async () => {
        manifold = await getManifold();
        cube = manifold.manifold.shapes.cube(new Inputs.Manifold.CubeDto(true, CUBE_SIZE));
        measure = new Inputs.Manifold.ManifoldDto(cube);
    }, 120_000);

    describe("the counting functions", () => {
        it("should report a cube's vertices, triangles and edges in Euler's relation", () => {
            // Act
            const vertices = manifold.manifold.evaluate.numVert(measure);
            const triangles = manifold.manifold.evaluate.numTri(measure);
            const edges = manifold.manifold.evaluate.numEdge(measure);

            // Assert
            expect(vertices).toBe(CUBE_VERTICES);
            expect(triangles).toBe(CUBE_TRIANGLES);
            expect(edges).toBe(CUBE_EDGES);
            expect(vertices - edges + triangles).toBe(2 - 2 * GENUS_OF_A_BALL);
        });

        it("should report no properties on a plain solid", () => {
            expect(manifold.manifold.evaluate.numProp(measure)).toBe(NO_PROPERTIES);
            expect(manifold.manifold.evaluate.numPropVert(measure)).toBe(CUBE_VERTICES);
        });
    });

    describe("isEmpty", () => {
        it("should be false for a solid and true for one with nothing in it", () => {
            // Arrange
            const nothing = manifold.manifold.booleans.intersect(new Inputs.Manifold.TwoManifoldsDto(
                cube,
                manifold.manifold.transforms.translateXYZ(new Inputs.Manifold.TranslateXYZDto(cube, 100, 0, 0)),
            ));

            expect(manifold.manifold.evaluate.isEmpty(measure)).toBe(false);
            expect(manifold.manifold.evaluate.isEmpty(new Inputs.Manifold.ManifoldDto(nothing))).toBe(true);
        });
    });

    describe("rayCast", () => {
        it("should report both faces a segment through a centered cube crosses, nearest first", () => {
            // Arrange
            const inputs = new Inputs.Manifold.RayCastDto(cube, [0, 0, GAP], [0, 0, -GAP]);

            // Act
            const hits = manifold.manifold.evaluate.rayCast(inputs);

            // Assert
            expect(hits.map((hit) => hit.position[2])).toEqual([CUBE_SIZE / 2, -CUBE_SIZE / 2]);
            expect(hits.map((hit) => hit.distance)).toEqual([(GAP - CUBE_SIZE / 2) / (2 * GAP), (GAP + CUBE_SIZE / 2) / (2 * GAP)]);
            expect(hits.map((hit) => hit.normal[2])).toEqual([1, -1]);
        });

        it("should report nothing for a segment that ends before the solid", () => {
            // Arrange
            const inputs = new Inputs.Manifold.RayCastDto(cube, [0, 0, GAP], [0, 0, CUBE_SIZE]);

            // Act
            const hits = manifold.manifold.evaluate.rayCast(inputs);

            // Assert
            expect(hits).toEqual([]);
        });
    });

    describe("minGap", () => {
        it("should measure the clear distance between two separated solids", () => {
            // Arrange
            const apart = manifold.manifold.transforms.translateXYZ(
                new Inputs.Manifold.TranslateXYZDto(cube, CUBE_SIZE + GAP, 0, 0));
            const inputs = new Inputs.Manifold.ManifoldsMinGapDto(cube, apart, CUBE_SIZE + GAP + 1);

            // Act
            const gap = manifold.manifold.evaluate.minGap(inputs);

            // Assert
            expect(gap).toBeCloseTo(GAP, 6);
        });
    });

    describe("tolerance", () => {
        it("should report a non-negative tolerance for a well-formed solid", () => {
            // Act
            const tolerance = manifold.manifold.evaluate.tolerance(measure);

            // Assert
            expect(tolerance).toBeGreaterThanOrEqual(0);
            expect(Number.isFinite(tolerance)).toBe(true);
        });
    });

    describe("originalID", () => {
        it("should give a solid built from a primitive an identity of its own", () => {
            // Act
            const id = manifold.manifold.evaluate.originalID(new Inputs.Manifold.ManifoldDto(cube));

            // Assert
            expect(id).toBeGreaterThanOrEqual(0);
        });

        it("should give every freshly built solid an identity of its own", () => {
            // Arrange
            const { shapes, operations } = manifold.manifold;
            const square = manifold.crossSection.shapes.square(new Inputs.Manifold.SquareDto(false, 1));
            const standing = new Inputs.Manifold.ExtrudeDto(square);
            standing.center = false;
            const mesh = { numProp: 3, vertProperties: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), triVerts: Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]) };
            const built = [
                shapes.sphere(new Inputs.Manifold.SphereDto(1, 16)),
                shapes.cylinder(new Inputs.Manifold.CylinderDto(1, 1, 1, 16)),
                shapes.tetrahedron(),
                shapes.manifoldFromMesh(new Inputs.Manifold.CreateFromMeshDto(mesh)),
                manifold.crossSection.operations.extrude(standing),
                manifold.crossSection.operations.revolve(new Inputs.Manifold.RevolveDto(square, 360, false, 16)),
                operations.hull(new Inputs.Manifold.ManifoldDto(cube)),
            ];

            // Act
            const ids = built.map((solid) => manifold.manifold.evaluate.originalID(new Inputs.Manifold.ManifoldDto(solid)));

            // Assert
            expect(ids.every((id) => id >= 0)).toBe(true);
            expect(new Set(ids).size).toBe(built.length);
        });

        it("should give a solid built by a boolean no identity of its own", () => {
            // Arrange
            const moved = manifold.manifold.transforms.translateXYZ(new Inputs.Manifold.TranslateXYZDto(cube, CUBE_SIZE / 2, 0, 0));
            const cut = manifold.manifold.booleans.subtract(new Inputs.Manifold.TwoManifoldsDto(cube, moved));

            // Act
            const id = manifold.manifold.evaluate.originalID(new Inputs.Manifold.ManifoldDto(cut));

            // Assert
            expect(id).toBe(-1);
        });
    });

    describe("status", () => {
        it("should report a well formed solid as being in no error", () => {
            // Act
            const status = manifold.manifold.evaluate.status(new Inputs.Manifold.ManifoldDto(cube));

            // Assert
            expect(status).toBe("NoError");
        });
    });
});
