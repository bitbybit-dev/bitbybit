import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();
const SIDE = 600;

const frontWall = (): Inputs.Base.IndexedMesh => ({
    positions: [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0],
    indices: [0, 1, 2, 0, 2, 3],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
});

const boxFaces = (): Inputs.Base.IndexedMesh[] => {
    const face = (corners: number[][], normal: number[]): Inputs.Base.IndexedMesh => ({
        positions: corners.flat().map(value => value * SIDE),
        indices: [0, 1, 2, 0, 2, 3],
        normals: corners.flatMap(() => normal),
    });
    return [
        face([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [0, 0, 1]),
        face([[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], [0, 0, -1]),
        face([[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [1, 0, 0]),
        face([[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [-1, 0, 0]),
        face([[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [0, 1, 0]),
        face([[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [0, -1, 0]),
    ];
};

const laid = (mesh: Inputs.Base.IndexedMesh): Inputs.Base.IndexedMesh =>
    ({ ...mesh, uvs: base.mesh.mappedUvs({ mesh, mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] }) });

const tidy = (values: number[]): number[] => values.map(value => Math.round(value * 1e9) / 1e9 + 0);

describe("mesh: tangents", () => {
    it("should run along u with the sign 1 on a wall the box mapping lays, v running down the image", () => {
        // Act
        const tangents = base.mesh.tangents({ mesh: laid(frontWall()) });

        // Assert
        expect(tidy(tangents)).toStrictEqual([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
    });

    it("should give every face of a box the box mapping lays the sign 1, each image reading unmirrored from outside, every direction square to its normal", () => {
        // Act
        const faces = boxFaces().map(face => ({ face, tangents: base.mesh.tangents({ mesh: laid(face) }) }));

        // Assert
        expect(faces.flatMap(({ tangents }) => tangents.filter((_, at) => at % 4 === 3))).toStrictEqual(Array.from({ length: 24 }, () => 1));
        expect(faces.every(({ face, tangents }) => tangents.every((_, at) => at % 4 !== 0
            || Math.abs(tangents[at]! * face.normals![0]! + tangents[at + 1]! * face.normals![1]! + tangents[at + 2]! * face.normals![2]!) < 1e-12))).toBe(true);
    });

    it("should give the sign -1 along -u on a wall the box mapping lays in a left-handed coordinate system, its coordinates being the mirrored ones", () => {
        // Arrange
        const leftHanded = new BaseBitByBit();
        leftHanded.settings = { coordinateSystem: Inputs.Base.coordinateSystemEnum.leftHanded };
        const wall = frontWall();
        const uvs = leftHanded.mesh.mappedUvs({ mesh: wall, mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] });

        // Act
        const tangents = leftHanded.mesh.tangents({ mesh: { ...wall, uvs } });

        // Assert
        expect(tidy(tangents)).toStrictEqual([-1, 0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1]);
    });

    it("should read the mesh's own numbers whatever the coordinate system", () => {
        // Arrange
        const leftHanded = new BaseBitByBit();
        leftHanded.settings = { coordinateSystem: Inputs.Base.coordinateSystemEnum.leftHanded };
        const mesh = { ...frontWall(), uvs: [0, 0, 1, 0, 1, -1, 0, -1] };

        // Act
        const tangents = [base, leftHanded].map(each => each.mesh.tangents({ mesh }));

        // Assert
        expect(tidy(tangents[1]!)).toStrictEqual(tidy(tangents[0]!));
    });

    it.each([
        ["no normals", { ...frontWall(), normals: undefined, uvs: [0, 0, 1, 0, 1, -1, 0, -1] }, "no `normals` or no `uvs`"],
        ["no uvs", frontWall(), "no `normals` or no `uvs`"],
        ["uvs for fewer points", { ...frontWall(), uvs: [0, 0, 1, 0] }, "`uvs` that are not finite numbers, two for each point"],
        ["no triangles as point numbers", { ...frontWall(), indices: [0, 1, 9], uvs: [0, 0, 1, 0, 1, -1, 0, -1] }, "`indices`"],
    ])("should refuse a mesh with %s", (_, mesh, words) => {
        // Act
        const call = (): number[] => base.mesh.tangents({ mesh: mesh as Inputs.Base.IndexedMesh });

        // Assert
        expect(call).toThrow(InputError);
        expect(call).toThrow(expect.objectContaining({ property: "mesh", message: expect.stringContaining(words) as string }));
    });
});
