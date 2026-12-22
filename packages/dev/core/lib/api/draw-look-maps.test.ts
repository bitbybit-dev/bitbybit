import { describe, it, expect } from "vitest";
import { lookUvsOf } from "./draw-look-maps";
import type * as Inputs from "./inputs";
import type * as Models from "./models";

const SIDE = 600;

const frontWall = (normals = true, uvs?: number[]) => ({
    vertexCoord: [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0],
    normalCoord: normals ? [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] : [],
    triIndexes: [0, 1, 2, 0, 2, 3],
    uvs,
});

const ground = () => ({
    vertexCoord: [0, 0, 0, SIDE, 0, 0, SIDE, 0, -SIDE, 0, 0, -SIDE],
    normalCoord: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    triIndexes: [0, 1, 2, 0, 2, 3],
    uvs: undefined,
});

const wallFacingX = () => ({
    vertexCoord: [SIDE, 0, SIDE, SIDE, 0, 0, SIDE, SIDE, 0, SIDE, SIDE, SIDE],
    normalCoord: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0],
    triIndexes: [0, 1, 2, 0, 2, 3],
    uvs: undefined,
});

const OAK_IMAGE: Models.OCCT.DesignBuiltImage = { url: "https://example.com/oak.ktx2", sha256: "ab12" };

const oak: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: OAK_IMAGE };

const UV_PATCH: Models.OCCT.DesignBuiltUvPatch["patch"] = { degreeU: 1, degreeV: 1, poles: [[[1, 0, 0], [1, 3, 0]], [[3, 0, 0], [3, 3, 0]]], knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] };

const OWN_UVS = [0, 0, 1, 0, 1, 1, 0, 1];

const tidy = (uvs: Float32Array | undefined): number[] => [...(uvs ?? [])].map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("the texture coordinates of a look's faces", () => {
    it("should read a face's coordinates under uv mapping from the patch its index holds, at its own surface parameters, and keep its own when no patch holds its index", () => {
        // Arrange
        const square = { size: [1, 1] as Inputs.Base.Vector2, baseColor: OAK_IMAGE };
        const faces = [{ ...frontWall(true, OWN_UVS), faceIndex: 3 }, { ...frontWall(true, OWN_UVS), faceIndex: 4 }, frontWall(true, OWN_UVS)];

        // Act
        const uvs = lookUvsOf([{ look: { maps: square, mapping: { mode: "uv" } }, faces, uvPatches: new Map([[3, UV_PATCH]]) }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual([1, 0, 3, 0, 3, 3, 1, 3, ...OWN_UVS, ...OWN_UVS]);
    });

    it("should read no patch under any other mapping, nor for a face whose own parameters do not fit its points", () => {
        // Arrange
        const modes = ["surface", "auto", "box", "planar"] as const;
        const patched = [{ ...frontWall(true, OWN_UVS), faceIndex: 3 }];
        const unfit = [{ ...frontWall(true, [0, 0, 1]), faceIndex: 3 }];
        const unpatched = modes.map(mode => tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode } }, faces: patched }], false)));

        // Act
        const read = modes.map(mode => tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode } }, faces: patched, uvPatches: new Map([[3, UV_PATCH]]) }], false)));
        const unfitRead = tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode: "uv" } }, faces: unfit, uvPatches: new Map([[3, UV_PATCH]]) }], false));

        // Assert
        expect(read).toStrictEqual(unpatched);
        expect(unfitRead).toStrictEqual(tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode: "uv" } }, faces: unfit }], false)));
        expect(unfitRead).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
    });

    it("should give none when no look draws images", () => {
        // Act
        const uvs = lookUvsOf([{ look: {}, faces: [frontWall()] }, { look: { mapping: { mode: "box" } }, faces: [frontWall()] }], false);

        // Assert
        expect(uvs).toBeUndefined();
    });

    it("should lay a 600 mm tile once over a 600 mm wall face, and leave zeros on the faces of a plain look, in the order of the looks", () => {
        // Act
        const uvs = lookUvsOf([{ look: {}, faces: [frontWall()] }, { look: { maps: oak, mapping: { mode: "box" } }, faces: [frontWall()] }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, -1, 0, -1]);
    });

    it("should turn and move the image as the maps say, and lay a face with auto when the look gives no mapping", () => {
        // Arrange
        const turned = { ...oak, rotation: 90, offset: [0, SIDE] as Inputs.Base.Vector2 };

        // Act
        const uvs = lookUvsOf([{ look: { maps: turned }, faces: [frontWall()] }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, 1, 0, 2, 1, 2, 1, 1]);
    });

    it("should lay a face whose normals or own parameters do not fit its points without them", () => {
        // Arrange
        const fitting = lookUvsOf([{ look: { maps: oak, mapping: { mode: "surface" } }, faces: [frontWall(true, undefined)] }], false);

        // Act
        const unfit = lookUvsOf([{ look: { maps: oak, mapping: { mode: "surface" } }, faces: [frontWall(false, [0, 0, 1])] }], false);

        // Assert
        expect(tidy(unfit)).toStrictEqual(tidy(fitting));
        expect(tidy(unfit)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
    });

    it("should measure a projection in the mapping's frame", () => {
        // Arrange
        const frame = { origin: [SIDE, 0, 0] as Inputs.Base.Point3, normal: [0, 0, 1] as Inputs.Base.Vector3, direction: [0, 1, 0] as Inputs.Base.Vector3 };

        // Act
        const uvs = lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar", frame } }, faces: [frontWall()] }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, -1, 0, 0, 1, 0, 1, -1]);
    });

    it("should lay a face's own parameters in surface mode when they fit its points, scaled to model units", () => {
        // Arrange
        const quarterTurned = [0, 1, 0, 0, 1, 0, 1, 1];

        // Act
        const uvs = lookUvsOf([{ look: { maps: oak, mapping: { mode: "surface" } }, faces: [frontWall(true, quarterTurned)] }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual([0, -1, 0, 0, 1, 0, 1, -1]);
    });

    it("should measure a projection whose frame has no direction of its own on the ground, as one given no frame", () => {
        // Arrange
        const flat = { origin: [SIDE, 0, 0] as Inputs.Base.Point3, normal: [0, 0, 0] as Inputs.Base.Vector3, direction: [0, 1, 0] as Inputs.Base.Vector3 };
        const unframed = [false, true].map(leftHanded => tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar" } }, faces: [ground()] }], leftHanded)));

        // Act
        const uvs = [false, true].map(leftHanded => tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar", frame: flat } }, faces: [ground()] }], leftHanded)));

        // Assert
        expect(uvs).toStrictEqual(unframed);
        expect(uvs).toStrictEqual([[0, 0, 1, 0, 1, -1, 0, -1], [0, 0, 1, 0, 1, 1, 0, 1]]);
    });

    it("should take the ground as the frame left out, in either handedness as if it were given, on a wall and on the ground", () => {
        // Arrange
        const frame = { origin: [0, 0, 0] as Inputs.Base.Point3, normal: [0, 1, 0] as Inputs.Base.Vector3, direction: [1, 0, 0] as Inputs.Base.Vector3 };
        const modes = ["planar", "box"] as const;
        const cases = [false, true].flatMap(leftHanded => [wallFacingX, ground].flatMap(face => modes.map(mode => ({ leftHanded, face, mode }))));

        // Act
        const pairs = cases.map(({ leftHanded, face, mode }) => [
            tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode } }, faces: [face()] }], leftHanded)),
            tidy(lookUvsOf([{ look: { maps: oak, mapping: { mode, frame } }, faces: [face()] }], leftHanded)),
        ]);

        // Assert
        expect(pairs.map(([leftOut]) => leftOut)).toStrictEqual(pairs.map(([, given]) => given));
    });

    it("should lay a box image upright on a wall facing +X when no frame is given, along minus Z in a right-handed scene and along Z in a left-handed one", () => {
        // Arrange
        const looks = [{ look: { maps: oak, mapping: { mode: "box" as const } }, faces: [wallFacingX()] }];

        // Act
        const [right, left] = [false, true].map(leftHanded => lookUvsOf(looks, leftHanded));

        // Assert
        expect(tidy(right)).toStrictEqual([-1, 0, 0, 0, 0, -1, -1, -1]);
        expect(tidy(left)).toStrictEqual([1, 0, 0, 0, 0, -1, 1, -1]);
    });

    it("should lay a left-handed scene's coordinates as on the faces mirrored across the YZ plane, the frame with them, facing out with or without normals", () => {
        // Arrange
        const frame = { origin: [0, 0, 0] as Inputs.Base.Point3, normal: [0, 0, 1] as Inputs.Base.Vector3, direction: [1, 0, 0] as Inputs.Base.Vector3 };

        // Act
        const box = lookUvsOf([{ look: { maps: oak, mapping: { mode: "box" } }, faces: [frontWall()] }], true);
        const bare = lookUvsOf([{ look: { maps: oak, mapping: { mode: "box" } }, faces: [frontWall(false)] }], true);
        const planar = lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar", frame } }, faces: [frontWall()] }], true);

        // Assert
        expect(tidy(box)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
        expect(tidy(bare)).toStrictEqual(tidy(box));
        expect(tidy(planar)).toStrictEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    });
});
