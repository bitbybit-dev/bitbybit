import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { BaseBitByBit } from "./base-bitbybit";

const { mesh, transforms } = new BaseBitByBit();

const TRIANGLE: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 2, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], uvs: [0, 0, 1, 0, 0, 1] };

const rounded = (numbers: readonly number[] | undefined): number[] | undefined => numbers?.map(number => Math.round(number * 1e9) / 1e9 + 0);

describe("placing and joining indexed meshes", () => {
    it("should move a mesh by its matrices in order, with its normals, and leave the given one alone", () => {
        // Arrange
        const given = structuredClone(TRIANGLE);

        // Act
        const moved = mesh.transformMesh({ mesh: given, transformation: [...transforms.rotationCenterAxis({ center: [0, 0, 0], axis: [1, 0, 0], angle: 90 }), ...transforms.translationXYZ({ translation: [0, 0, 5] })] });

        // Assert
        expect([rounded(moved.positions), moved.indices, rounded(moved.normals), moved.uvs]).toEqual([[0, 0, 5, 2, 0, 5, 0, 0, 6], [0, 1, 2], [0, -1, 0, 0, -1, 0, 0, -1, 0], TRIANGLE.uvs]);
        expect(given).toEqual(TRIANGLE);
    });

    it("should keep the outside of a mesh it mirrors", () => {
        // Arrange
        const solid = mesh.extrude({ outline: [[0, 0], [2, 0], [2, 1], [0, 1]], depth: 3 });

        // Act
        const mirrored = mesh.transformMesh({ mesh: solid, transformation: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] });

        // Assert
        const volumes = [solid, mirrored].map(own => mesh.signedVolume({ mesh: mesh.fromIndexed({ mesh: own }) }));
        expect(rounded(volumes)).toEqual([6, 6]);
    });

    it("should join meshes in order, and keep only what all of them have", () => {
        // Arrange
        const { positions, indices, normals } = TRIANGLE;

        // Act
        const [all, some, none] = [[TRIANGLE, TRIANGLE], [TRIANGLE, { positions, indices, normals }], []].map(meshes => mesh.joinMeshes({ meshes: meshes as Inputs.Base.IndexedMesh[] }));

        // Assert
        expect(all).toEqual({ positions: [...positions, ...positions], indices: [0, 1, 2, 3, 4, 5], normals: [...normals!, ...normals!], uvs: [...TRIANGLE.uvs!, ...TRIANGLE.uvs!] });
        expect(some).toEqual({ positions: [...positions, ...positions], indices: [0, 1, 2, 3, 4, 5], normals: [...normals!, ...normals!] });
        expect(none).toEqual({ positions: [], indices: [] });
    });

    it.each<[string, () => unknown, string, string]>([
        ["a mesh it cannot read", () => mesh.transformMesh({ mesh: { positions: [0], indices: [] }, transformation: [] }), "`mesh` does not hold `positions`", "mesh"],
        ["no matrix", () => mesh.transformMesh({ mesh: TRIANGLE, transformation: [] }), "`transformation` holds no matrix", "transformation"],
        ["one of several it cannot read", () => mesh.joinMeshes({ meshes: [TRIANGLE, { ...TRIANGLE, indices: [0, 1, 3] }] }), "`meshes[1]` does not hold `indices`", "meshes"],
        ["no list", () => mesh.joinMeshes({ meshes: JSON.parse("{}") }), "`meshes` is not a list", "meshes"],
    ])("should refuse %s by name", (_, act, message, property) => {
        // Assert
        expect(act).toThrow(expect.objectContaining({ message: expect.stringContaining(message), property }));
    });
});
