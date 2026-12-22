import { describe, it, expect } from "vitest";
import { DrawCore } from "./draw-core";
import { isLookDecals, isLookMapping, isLookMaps, isLookUvPatches } from "./draw-look-maps-checks";
import type * as Inputs from "./inputs";
import type * as Models from "./models";

const SIDE = 600;

const OAK_IMAGE: Models.OCCT.DesignBuiltImage = { url: "https://example.com/oak.ktx2", sha256: "ab12" };

const oak: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: OAK_IMAGE };

const UV_PATCH: Models.OCCT.DesignBuiltUvPatch["patch"] = { degreeU: 1, degreeV: 1, poles: [[[1, 0, 0], [1, 3, 0]], [[3, 0, 0], [3, 3, 0]]], knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] };

describe("the images of a look are checked before they are drawn", () => {
    it("should take a size of two positive numbers with each image a url, and a rotation, offset, digest and strength when given", () => {
        // Arrange
        const full = { size: [1, 2], rotation: 45, offset: [-3, 4], baseColor: { url: "a.png", sha256: "ff" }, normal: { url: "n.png", strength: 0.5 }, orm: { url: "o.png" }, emissive: { url: "e.png" } };

        // Act
        const results = [full, { size: [1, 1] }].map(isLookMaps);

        // Assert
        expect(results).toStrictEqual([true, true]);
    });

    it.each([
        ["no size", { baseColor: { url: "a.png" } }],
        ["a size of zero", { size: [0, 1] }],
        ["a size of three numbers", { size: [1, 1, 1] }],
        ["a rotation that is not a number", { size: [1, 1], rotation: Number.NaN }],
        ["an offset of one number", { size: [1, 1], offset: [1] }],
        ["an image with no url", { size: [1, 1], baseColor: { sha256: "ff" } }],
        ["an image with an empty url", { size: [1, 1], normal: { url: "" } }],
        ["a digest that is not text", { size: [1, 1], orm: { url: "o.png", sha256: 7 } }],
        ["a strength that is not a number", { size: [1, 1], normal: { url: "n.png", strength: "1" } }],
        ["a list", [{ size: [1, 1] }]],
    ])("should refuse %s", (_, maps) => {
        // Act
        const result = isLookMaps(maps);

        // Assert
        expect(result).toBe(false);
    });

    it("should take every mapping mode with or without a frame, and refuse an unknown mode or a frame with no direction of its own", () => {
        // Arrange
        const frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
        const modes = ["auto", "planar", "box", "cylindrical", "spherical", "surface", "triplanar", "uv"];

        // Act
        const taken = modes.map(mode => isLookMapping({ mode }) && isLookMapping({ mode, frame }));
        const refused = [{ mode: "cubic" }, { mode: "box", frame: { ...frame, direction: [0, 0, 3] } }, { mode: "box", frame: { origin: [0, 0, 0] } }, "box"].map(isLookMapping);

        // Assert
        expect(taken.every(Boolean)).toBe(true);
        expect(refused).toStrictEqual([false, false, false, false]);
    });

    it("should refuse a shape with images that cannot be drawn, on the part and on a face entry, and take one that can", () => {
        // Arrange
        const core = new DrawCore();
        const shape: Inputs.OCCT.TopoDSShapePointer = { hash: 7, type: "occ-shape" };

        // Act
        const drawable = core.detectShapeWithAppearance({ shape, appearance: { maps: oak, mapping: { mode: "box" }, faces: [{ indexes: [1], maps: { size: [10, 10] } }] } });
        const badPart = core.detectShapeWithAppearance({ shape, appearance: { maps: { size: [0, 1] }, faces: [] } });
        const badFace = core.detectShapeWithAppearance({ shape, appearance: { faces: [{ indexes: [1], mapping: { mode: "cubic" } }] } });

        // Assert
        expect([drawable, badPart, badFace]).toStrictEqual([true, false, false]);
    });

    it("should take decals a renderer can draw, an image's or a text's, and refuse each kind that it cannot, on its own and on a shape", () => {
        // Arrange
        const core = new DrawCore();
        const shape: Inputs.OCCT.TopoDSShapePointer = { hash: 7, type: "occ-shape" };
        const decal = { id: "logo", image: { url: "logo.png", sha256: "cd34" }, faces: [0, 2], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [4, 2], rotation: 30, opacity: 0.5 };
        const lettered = { id: "label", text: { text: "Oak", font: { url: "serif.ttf" } }, faces: [0], frame: decal.frame, size: [4, 2] };
        const refused = [
            { ...decal, id: 3 },
            { ...decal, image: undefined },
            { ...decal, text: lettered.text },
            { ...lettered, text: { text: 7 } },
            { ...lettered, text: { text: "Oak", font: { url: "" } } },
            { ...lettered, text: "Oak" },
            { ...decal, image: { url: "" } },
            { ...decal, image: { url: "logo.png", sha256: 5 } },
            { ...decal, faces: [0.5] },
            { ...decal, faces: undefined },
            { ...decal, size: [4, 0] },
            { ...decal, frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 0, 2] } },
            { ...decal, frame: { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] } },
            { ...decal, frame: undefined },
            { ...decal, rotation: Number.NaN },
            { ...decal, opacity: "half" },
        ];

        // Act
        const taken = [isLookDecals([decal, lettered]), isLookDecals([{ ...lettered, text: { text: "" } }]), isLookDecals([]), core.detectShapeWithAppearance({ shape, appearance: { faces: [], decals: [lettered, decal] } })];
        const each = refused.map(entry => isLookDecals([decal, entry]));
        const onShape = core.detectShapeWithAppearance({ shape, appearance: { faces: [], decals: [refused[0]] } });

        // Assert
        expect(taken).toStrictEqual([true, true, true, true]);
        expect(each.every(value => !value)).toBe(true);
        expect([onShape, isLookDecals(decal), isLookDecals(undefined)]).toStrictEqual([false, false, false]);
    });

    it("should take texture coordinate patches of integer face indexes on surfaces a NURBS evaluation takes, and refuse each that is not, on its own and on a shape", () => {
        // Arrange
        const core = new DrawCore();
        const shape: Inputs.OCCT.TopoDSShapePointer = { hash: 7, type: "occ-shape" };
        const entry = { indexes: [0, 2], patch: UV_PATCH };
        const refused = [
            { ...entry, indexes: [0.5] },
            { ...entry, indexes: ["0"] },
            { ...entry, indexes: undefined },
            { ...entry, patch: undefined },
            { ...entry, patch: { ...UV_PATCH, knotsU: [0] } },
            { ...entry, patch: { ...UV_PATCH, poles: [[[1, 0, 0], [1, 3, 0]]] } },
            "patch",
        ];

        // Act
        const taken = [isLookUvPatches([entry]), isLookUvPatches([]), core.detectShapeWithAppearance({ shape, appearance: { faces: [], uvPatches: [entry] } })];
        const each = refused.map(value => isLookUvPatches([entry, value]));
        const onShape = core.detectShapeWithAppearance({ shape, appearance: { faces: [], uvPatches: [refused[0]] } });

        // Assert
        expect(taken).toStrictEqual([true, true, true]);
        expect(each).toStrictEqual(refused.map(() => false));
        expect([onShape, isLookUvPatches(entry), isLookUvPatches(undefined)]).toStrictEqual([false, false, false]);
    });
});
