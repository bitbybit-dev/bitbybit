import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const base = new BaseBitByBit();
const SIDE = 600;
const RADIUS = 100;
const HEIGHT = 300;
const QUARTER_ARC = RADIUS * Math.PI / 2;

const frontWall = (): Inputs.Base.IndexedMesh => ({
    positions: [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0],
    indices: [0, 1, 2, 0, 2, 3],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
});

const tidy = (uvs: number[]): number[] => uvs.map(value => Math.round(value * 1e9) / 1e9 + 0);

const inSystem = (coordinateSystem: Inputs.Base.coordinateSystemEnum): BaseBitByBit => {
    const configured = new BaseBitByBit();
    configured.settings = { coordinateSystem };
    return configured;
};

describe("mesh: mapped uvs", () => {
    it("should cover a 600 x 600 wall facing +Z with one 600 mm copy of the image, u along X and v running down", () => {
        // Act
        const uvs = base.mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] });

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
    });

    it("should lay the image upright on a wall facing +X, as seen from above on the ground and round an upright cylinder when no frame is given, Y being up", () => {
        // Arrange
        const wall: Inputs.Base.IndexedMesh = { positions: [SIDE, 0, SIDE, SIDE, 0, 0, SIDE, SIDE, 0, SIDE, SIDE, SIDE], indices: [0, 1, 2, 0, 2, 3], normals: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0] };
        const ground: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, SIDE, 0, 0, SIDE, 0, -SIDE, 0, 0, -SIDE], indices: [0, 1, 2, 0, 2, 3], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0] };
        const band: Inputs.Base.IndexedMesh = { positions: [RADIUS, 0, 0, 0, 0, -RADIUS, 0, HEIGHT, -RADIUS, RADIUS, HEIGHT, 0], indices: [0, 1, 2, 0, 2, 3], normals: [1, 0, 0, 0, 0, -1, 0, 0, -1, 1, 0, 0] };

        // Act
        const onWall = base.mesh.mappedUvs({ mesh: wall, mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] });
        const onGround = base.mesh.mappedUvs({ mesh: ground, mapping: Inputs.Base.uvMappingEnum.planar, size: [SIDE, SIDE] });
        const round = base.mesh.mappedUvs({ mesh: band, mapping: Inputs.Base.uvMappingEnum.cylindrical });

        // Assert
        expect(tidy(onWall)).toStrictEqual([-1, 0, 0, 0, 0, -1, -1, -1]);
        expect(tidy(onGround)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(tidy(round)).toStrictEqual(tidy([0, 0, QUARTER_ARC, 0, QUARTER_ARC, -HEIGHT, 0, -HEIGHT]));
    });

    it("should map with auto and leave the coordinates in model units when no size is given", () => {
        // Act
        const uvs = base.mesh.mappedUvs({ mesh: frontWall() });

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 0, SIDE, 0, SIDE, -SIDE, 0, -SIDE]);
    });

    it("should measure planar coordinates from the frame's origin along its direction", () => {
        // Arrange
        const frame: Inputs.Base.Frame = { origin: [SIDE, 0, 0], normal: [0, 0, 1], direction: [0, 1, 0] };

        // Act
        const uvs = base.mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.planar, frame });

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, -SIDE, 0, 0, SIDE, 0, SIDE, -SIDE]);
    });

    it("should turn and move the image before dividing by its size", () => {
        // Act
        const uvs = base.mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE], rotation: 90, offset: [0, SIDE] });

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 1, 0, 2, 1, 2, 1, 1]);
    });

    it("should keep the mesh's own coordinates with uv", () => {
        // Act
        const uvs = base.mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.uv });

        // Assert
        expect(uvs).toStrictEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    });

    it("should lay a left-handed model's coordinates as those of the mesh mirrored across its YZ plane, so the image on a wall facing +Z runs along minus X", () => {
        // Arrange
        const left = inSystem(Inputs.Base.coordinateSystemEnum.leftHanded);

        // Act
        const uvs = left.mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] });

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
    });

    it("should mirror the frame with the mesh in a left-handed coordinate system, and leave both as they are in a right-handed one", () => {
        // Arrange
        const frame: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
        const systems = [Inputs.Base.coordinateSystemEnum.leftHanded, Inputs.Base.coordinateSystemEnum.rightHanded];

        // Act
        const [left, right] = systems.map(system => inSystem(system).mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.planar, frame, size: [SIDE, SIDE] }));

        // Assert
        expect(tidy(left!)).toStrictEqual([0, 0, 1, 0, 1, 1, 0, 1]);
        expect(tidy(right!)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
    });

    it("should take the ground as the frame left out, in either coordinate system as if it were given", () => {
        // Arrange
        const ground: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };
        const wall: Inputs.Base.IndexedMesh = { positions: [SIDE, 0, SIDE, SIDE, 0, 0, SIDE, SIDE, 0, SIDE, SIDE, SIDE], indices: [0, 1, 2, 0, 2, 3], normals: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0] };
        const floor: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, SIDE, 0, 0, SIDE, 0, -SIDE, 0, 0, -SIDE], indices: [0, 1, 2, 0, 2, 3], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0] };
        const systems = [Inputs.Base.coordinateSystemEnum.leftHanded, Inputs.Base.coordinateSystemEnum.rightHanded];
        const mappings = [Inputs.Base.uvMappingEnum.planar, Inputs.Base.uvMappingEnum.box];

        // Act
        const pairs = systems.flatMap(system => [wall, floor].flatMap(mesh => mappings.map(mapping => [
            tidy(inSystem(system).mesh.mappedUvs({ mesh, mapping, size: [SIDE, SIDE] })),
            tidy(inSystem(system).mesh.mappedUvs({ mesh, mapping, size: [SIDE, SIDE], frame: ground })),
        ])));

        // Assert
        expect(pairs.map(([leftOut]) => leftOut)).toStrictEqual(pairs.map(([, given]) => given));
    });

    it("should leave the mesh it reads as it was", () => {
        // Arrange
        const mesh = frontWall();

        // Act
        base.mesh.mappedUvs({ mesh, mapping: Inputs.Base.uvMappingEnum.surface, size: [SIDE, SIDE], rotation: 30, offset: [5, 5] });

        // Assert
        expect(mesh).toStrictEqual(frontWall());
    });

    it.each([
        ["normals of the wrong length", { mesh: { ...frontWall(), normals: [0, 0, 1] } }, "mesh", "`normals`"],
        ["normals that are not numbers", { mesh: { ...frontWall(), normals: [0, 0, Number.NaN, 0, 0, 1, 0, 0, 1, 0, 0, 1] } }, "mesh", "`normals`"],
        ["uvs of the wrong length", { mesh: { ...frontWall(), uvs: [0, 0, 1] } }, "mesh", "`uvs`"],
        ["surface on a mesh with no uvs", { mesh: { ...frontWall(), uvs: undefined }, mapping: Inputs.Base.uvMappingEnum.surface }, "mesh", "`surface`"],
        ["uv on a mesh with no uvs", { mesh: { ...frontWall(), uvs: undefined }, mapping: Inputs.Base.uvMappingEnum.uv }, "mesh", "`uv`"],
        ["a mapping it does not know", { mesh: frontWall(), mapping: "spiral" }, "mapping", "`mapping`"],
        ["a rotation that is not a number", { mesh: frontWall(), rotation: Number.NaN }, "rotation", "`rotation`"],
        ["an offset of one number", { mesh: frontWall(), offset: [1] }, "offset", "`offset`"],
        ["a size of zero", { mesh: frontWall(), size: [0, SIDE] as Inputs.Base.Vector2 }, "size", "positive"],
        ["a frame whose direction runs along its normal", { mesh: frontWall(), frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 0, 2] } }, "frame", "`frame`"],
    ])("should refuse %s, naming the property", (_, inputs, property, words) => {
        // Act
        const call = (): number[] => base.mesh.mappedUvs(inputs as Inputs.Mesh.MappedUvsDto);

        // Assert
        expect(call).toThrow(InputError);
        expect(call).toThrow(expect.objectContaining({ property, message: expect.stringContaining(words) as string }));
    });
});
