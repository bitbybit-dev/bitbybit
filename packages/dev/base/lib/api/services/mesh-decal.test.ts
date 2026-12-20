import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();
const UP: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

const plate = (half: number, height = 0): Inputs.Base.IndexedMesh => ({
    positions: [-half, -half, height, half, -half, height, half, half, height, -half, half, height],
    indices: [0, 1, 2, 0, 2, 3],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
});

const inSystem = (coordinateSystem: Inputs.Base.coordinateSystemEnum): BaseBitByBit => {
    const configured = new BaseBitByBit();
    configured.settings = { coordinateSystem };
    return configured;
};

const uvAt = (mesh: Inputs.Base.IndexedMesh, point: number[]): number[] => {
    const at = Array.from({ length: mesh.positions.length / 3 }, (_, index) => index)
        .find(index => point.every((value, axis) => Math.abs(mesh.positions[index * 3 + axis]! - value) < 1e-9))!;
    return [mesh.uvs![at * 2]!, mesh.uvs![at * 2 + 1]!].map(value => Math.round(value * 1e9) / 1e9 + 0);
};

const facingsOf = (mesh: Inputs.Base.IndexedMesh): number[] =>
    [...new Set(Array.from({ length: mesh.indices.length / 3 }, (_, triangle) => {
        const [a, b, c] = [0, 1, 2].map(corner => mesh.indices[triangle * 3 + corner]! * 3);
        const ab = [mesh.positions[b!]! - mesh.positions[a!]!, mesh.positions[b! + 1]! - mesh.positions[a! + 1]!];
        const ac = [mesh.positions[c!]! - mesh.positions[a!]!, mesh.positions[c! + 1]! - mesh.positions[a! + 1]!];
        return Math.sign(ab[0]! * ac[1]! - ab[1]! * ac[0]!);
    }))];

const distinctZOf = (values: readonly number[]): number[] => [...new Set(values.filter((_, at) => at % 3 === 2))];

describe("mesh: decal mesh", () => {
    it("should lay the image across the decal's box, u along the frame's direction and v down the image", () => {
        // Act
        const decal = base.mesh.decalMesh({ mesh: plate(1), frame: { ...UP, origin: [0.3, 0, 0] }, size: [1, 1] });

        // Assert
        expect(uvAt(decal, [-0.2, 0.5, 0])).toStrictEqual([0, 0]);
        expect(uvAt(decal, [0.8, -0.5, 0])).toStrictEqual([1, 1]);
        expect(decal.normals).toHaveLength(decal.positions.length);
        expect(facingsOf(decal)).toStrictEqual([1]);
    });

    it("should reach as deep as the larger of the width and the height when no depth is given", () => {
        // Act
        const wide = base.mesh.decalMesh({ mesh: plate(1, -0.9), frame: UP, size: [2, 1] });
        const square = base.mesh.decalMesh({ mesh: plate(1, -0.9), frame: UP, size: [1, 1] });
        const shallow = base.mesh.decalMesh({ mesh: plate(1, -0.9), frame: UP, size: [2, 1], depth: 1 });

        // Assert
        expect(uvAt(wide, [-1, 0.5, -0.9])).toStrictEqual([0, 0]);
        expect(uvAt(wide, [1, -0.5, -0.9])).toStrictEqual([1, 1]);
        expect(square.indices).toStrictEqual([]);
        expect(shallow.indices).toStrictEqual([]);
    });

    it("should stand the decal off the mesh by the lift", () => {
        // Act
        const decal = base.mesh.decalMesh({ mesh: plate(1), frame: UP, size: [1, 1], lift: 0.5 });

        // Assert
        expect(distinctZOf(decal.positions)).toStrictEqual([0.5]);
    });

    it("should lay a left-handed model's decal as on the mesh mirrored across its YZ plane, and give it back in the model's own numbers", () => {
        // Arrange
        const left = inSystem(Inputs.Base.coordinateSystemEnum.leftHanded);

        // Act
        const decal = left.mesh.decalMesh({ mesh: plate(1), frame: { ...UP, origin: [0.3, 0, 0] }, size: [1, 1] });

        // Assert
        expect(uvAt(decal, [-0.2, -0.5, 0])).toStrictEqual([0, 0]);
        expect(uvAt(decal, [0.8, 0.5, 0])).toStrictEqual([1, 1]);
        expect(distinctZOf(decal.normals!)).toStrictEqual([1]);
        expect(facingsOf(decal)).toStrictEqual([1]);
    });

    it.each([
        ["a size of zero", { size: [0, 1] }, "size", "positive"],
        ["a depth of zero", { depth: 0 }, "depth", "`depth`"],
        ["a lift below zero", { lift: -1 }, "lift", "`lift`"],
        ["a rotation that is not a number", { rotation: Number.NaN }, "rotation", "`rotation`"],
        ["no frame", { frame: undefined }, "frame", "`frame`"],
        ["a frame whose normal has no length", { frame: { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] } }, "frame", "`normal`"],
        ["normals of the wrong length", { mesh: { ...plate(1), normals: [0, 0, 1] } }, "mesh", "`normals`"],
    ])("should refuse %s, naming the property", (_, change, property, words) => {
        // Arrange
        const inputs = { mesh: plate(1), frame: UP, size: [1, 1], ...change };

        // Act
        const call = (): Inputs.Base.IndexedMesh => base.mesh.decalMesh(inputs as Inputs.Mesh.DecalMeshDto);

        // Assert
        expect(call).toThrow(InputError);
        expect(call).toThrow(expect.objectContaining({ property, message: expect.stringContaining(words) as string }));
    });

    it("should leave the mesh it reads as it was", () => {
        // Arrange
        const mesh = plate(1);
        const before = structuredClone(mesh);

        // Act
        inSystem(Inputs.Base.coordinateSystemEnum.leftHanded).mesh.decalMesh({ mesh, frame: UP, size: [1, 1], rotation: 30, lift: 0.1 });

        // Assert
        expect(mesh).toStrictEqual(before);
    });
});
