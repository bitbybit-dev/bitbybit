import { describe, it, expect, beforeAll } from "vitest";
import { getManifold } from "../../__test__/kernel";
import type { ManifoldService } from "../../manifold-service";
import type * as Manifold3D from "manifold-3d";
import * as Inputs from "../../inputs";

const CUBE_SIZE = 2;
const CUBE_VOLUME = 8;
const WITH_UVS = 8;
const CUBE_LAID_POINTS = 24;
const SEPARATION = 10;
const SPHERE_RADIUS = 3;
const SPHERE_SEGMENTS = 24;
const NORMAL_AT = 3;
const U_AT = 6;

const rowsOf = (mesh: Manifold3D.Mesh): number[][] =>
    Array.from({ length: mesh.vertProperties.length / mesh.numProp }, (_, vertex) => Array.from(mesh.vertProperties.subarray(vertex * mesh.numProp, (vertex + 1) * mesh.numProp)));
const keyOf = (row: number[], count: number): string => row.slice(0, count).map(value => value.toFixed(5)).join();
const spansByNormal = (mesh: Manifold3D.Mesh): Map<string, number[]> => {
    const byNormal = new Map<string, number[][]>();
    rowsOf(mesh).forEach(row => {
        const key = row.slice(NORMAL_AT, U_AT).map(value => Math.round(value)).join();
        byNormal.set(key, [...(byNormal.get(key) ?? []), row.slice(U_AT, U_AT + 2)]);
    });
    return new Map(Array.from(byNormal, ([key, uvs]) => [key, [0, 1].map(at => Math.max(...uvs.map(uv => uv[at]!)) - Math.min(...uvs.map(uv => uv[at]!)))]));
};

describe("ManifoldOperations: setUvs", () => {
    let manifold: ManifoldService;
    let cube: Manifold3D.Manifold;
    const volumeOf = (shape: Manifold3D.Manifold): number =>
        manifold.manifold.evaluate.volume(new Inputs.Manifold.ManifoldDto(shape));

    beforeAll(async () => {
        manifold = await getManifold();
        cube = manifold.manifold.shapes.cube(new Inputs.Manifold.CubeDto(true, CUBE_SIZE));
    }, 120_000);

    it("should give a cube laid as box a point per face corner, each with its face's normal and one copy of the image a face", () => {
        // Act
        const textured = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box, size: [CUBE_SIZE, CUBE_SIZE] });

        // Assert
        const mesh = textured.getMesh();
        expect(mesh.numProp).toBe(WITH_UVS);
        expect(mesh.vertProperties.length / WITH_UVS).toBe(CUBE_LAID_POINTS);
        expect(volumeOf(textured)).toBeCloseTo(CUBE_VOLUME, 6);
        const spans = spansByNormal(mesh);
        expect(Array.from(spans.keys()).sort()).toStrictEqual(["-1,0,0", "0,-1,0", "0,0,-1", "0,0,1", "0,1,0", "1,0,0"]);
        expect(Array.from(spans.values()).every(([u, v]) => Math.abs(u! - 1) < 1e-6 && Math.abs(v! - 1) < 1e-6)).toBe(true);
    });

    it("should keep the coordinates in model units when no size is given", () => {
        // Act
        const textured = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box });

        // Assert
        expect(Array.from(spansByNormal(textured.getMesh()).values()).every(([u, v]) => Math.abs(u! - CUBE_SIZE) < 1e-6 && Math.abs(v! - CUBE_SIZE) < 1e-6)).toBe(true);
    });

    it("should place the coordinates a solid already carries when the mapping reads them", () => {
        // Arrange
        const inModelUnits = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box });

        // Act
        const placed = manifold.manifold.operations.setUvs({ manifold: inModelUnits, mapping: Inputs.Base.uvMappingEnum.uv, size: [CUBE_SIZE, CUBE_SIZE] });

        // Assert
        expect(Array.from(spansByNormal(placed.getMesh()).values()).every(([u, v]) => Math.abs(u! - 1) < 1e-6 && Math.abs(v! - 1) < 1e-6)).toBe(true);
    });

    it("should refuse a mapping that reads coordinates a solid does not carry", () => {
        // Act & Assert
        expect(() => manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.uv })).toThrow("reads the mesh's own `uvs`");
    });

    it("should keep a sphere wrapped round its axis one closed solid of the same volume", () => {
        // Arrange
        const sphere = manifold.manifold.shapes.sphere(new Inputs.Manifold.SphereDto(SPHERE_RADIUS, SPHERE_SEGMENTS));

        // Act
        const textured = manifold.manifold.operations.setUvs({ manifold: sphere, mapping: Inputs.Base.uvMappingEnum.spherical, angle: 180 });

        // Assert
        expect(textured.status()).toBe("NoError");
        expect(textured.genus()).toBe(0);
        expect(Math.abs(volumeOf(textured) / volumeOf(sphere) - 1)).toBeLessThan(1e-6);
        expect(textured.getMesh().vertProperties.length / WITH_UVS).toBeGreaterThan(sphere.getMesh().vertProperties.length / sphere.getMesh().numProp);
    });

    it("should keep which original solid each triangle came from", () => {
        // Arrange
        const apart = manifold.manifold.transforms.translateXYZ(new Inputs.Manifold.TranslateXYZDto(cube, SEPARATION, 0, 0));
        const both = manifold.manifold.booleans.unionTwo(new Inputs.Manifold.TwoManifoldsDto(cube, apart));

        // Act
        const textured = manifold.manifold.operations.setUvs({ manifold: both });

        // Assert
        expect(Array.from(textured.getMesh().runOriginalID)).toStrictEqual(Array.from(both.getMesh().runOriginalID));
        expect(Array.from(textured.getMesh().runIndex)).toStrictEqual(Array.from(both.getMesh().runIndex));
    });

    it("should keep the coordinates through a boolean, with zeros on the part that carries none", () => {
        // Arrange
        const textured = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box, size: [1, 1] });
        const bare = manifold.manifold.transforms.translateXYZ(new Inputs.Manifold.TranslateXYZDto(cube, SEPARATION, 0, 0));

        // Act
        const both = manifold.manifold.booleans.unionTwo(new Inputs.Manifold.TwoManifoldsDto(textured, bare));

        // Assert
        const rows = rowsOf(both.getMesh());
        const laid = new Set(rowsOf(textured.getMesh()).map(row => keyOf(row, WITH_UVS)));
        expect(both.getMesh().numProp).toBe(WITH_UVS);
        expect(rows.filter(row => row[0]! < SEPARATION / 2).every(row => laid.has(keyOf(row, WITH_UVS)))).toBe(true);
        expect(rows.filter(row => row[0]! > SEPARATION / 2).every(row => row.slice(NORMAL_AT).every(value => value === 0))).toBe(true);
    });

    it("should lay on a solid in a left-handed system the coordinates its mirror image takes in a right-handed one", () => {
        // Arrange
        const right = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box });
        const before = manifold.settings;
        manifold.settings = { coordinateSystem: Inputs.Base.coordinateSystemEnum.leftHanded };

        // Act
        let left: Manifold3D.Manifold;
        try {
            left = manifold.manifold.operations.setUvs({ manifold: cube, mapping: Inputs.Base.uvMappingEnum.box });
        } finally {
            manifold.settings = before;
        }

        // Assert
        const rightUvs = new Map(rowsOf(right.getMesh()).map(row => [keyOf(row, U_AT), keyOf(row.slice(U_AT), 2)]));
        const mirroredInZ = (row: number[]): number[] => [row[0]!, row[1]!, -row[2]!, row[3]!, row[4]!, -row[5]!];
        const leftRows = rowsOf(left.getMesh());
        expect(leftRows).toHaveLength(rightUvs.size);
        expect(leftRows.every(row => rightUvs.get(keyOf(mirroredInZ(row), U_AT)) === keyOf(row.slice(U_AT), 2))).toBe(true);
        expect(leftRows.some(row => rightUvs.get(keyOf(row, U_AT)) !== keyOf(row.slice(U_AT), 2))).toBe(true);
    });

    it("should leave the solid it was given as it was", () => {
        // Arrange
        const before = Array.from(cube.getMesh().vertProperties);

        // Act
        manifold.manifold.operations.setUvs({ manifold: cube });

        // Assert
        expect(cube.getMesh().numProp).toBe(3);
        expect(Array.from(cube.getMesh().vertProperties)).toStrictEqual(before);
    });
});
