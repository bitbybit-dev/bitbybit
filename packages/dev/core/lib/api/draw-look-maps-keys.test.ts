import { describe, it, expect } from "vitest";
import type { FaceLook } from "./draw-appearance";
import type { ImageDecal } from "./decal-text-types";
import { decalMaterialKeyOf, lookMapsKeyOf, lookMaterialKeyOf } from "./draw-look-maps-keys";
import type * as Inputs from "./inputs";
import type * as Models from "./models";

const SIDE = 600;

const OAK_IMAGE: Models.OCCT.DesignBuiltImage = { url: "https://example.com/oak.ktx2", sha256: "ab12" };

const oak: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: OAK_IMAGE };

describe("the key of a look's images", () => {
    it("should be empty for a look with no images, so plain looks keep their keys", () => {
        // Act
        const key = lookMapsKeyOf({ mapping: { mode: "box" } });

        // Assert
        expect(key).toBe("");
    });

    it("should know an image by its url and digest together, the digest in any case, so one digest at two urls is two images", () => {
        // Arrange
        const upper = { ...oak, baseColor: { url: oak.baseColor!.url, sha256: "AB12" } };
        const moved = { ...oak, baseColor: { url: "https://cdn.example.com/oak.ktx2", sha256: "ab12" } };
        const bare = { size: oak.size, baseColor: { url: oak.baseColor!.url } };
        const elsewhere = { size: oak.size, baseColor: { url: "https://cdn.example.com/oak.ktx2" } };

        // Act
        const keys = [oak, upper, moved, bare, elsewhere].map(maps => lookMapsKeyOf({ maps }));

        // Assert
        expect(keys[1]).toBe(keys[0]);
        expect(new Set(keys).size).toBe(4);
    });

    it("should change with the placement, a strength, the mode and the frame, and treat what is left out as its default", () => {
        // Arrange
        const frame = { origin: [0, 0, 0] as Inputs.Base.Point3, normal: [0, 0, 1] as Inputs.Base.Vector3, direction: [1, 0, 0] as Inputs.Base.Vector3 };
        const looks = [
            { maps: oak },
            { maps: { ...oak, size: [300, 600] as Inputs.Base.Vector2 } },
            { maps: { ...oak, rotation: 90 } },
            { maps: { ...oak, offset: [1, 0] as Inputs.Base.Vector2 } },
            { maps: { ...oak, normal: { url: "n.png", strength: 2 } } },
            { maps: oak, mapping: { mode: "box" as const } },
            { maps: oak, mapping: { mode: "auto" as const, frame } },
        ];
        const defaults = { maps: { ...oak, rotation: 0, offset: [0, 0] as Inputs.Base.Vector2 }, mapping: { mode: "auto" as const } };

        // Act
        const keys = looks.map(lookMapsKeyOf);

        // Assert
        expect(new Set(keys).size).toBe(looks.length);
        expect(lookMapsKeyOf(defaults)).toBe(keys[0]);
    });
});

describe("the key of a look's images", () => {
    it("should stay short for images given as data links, the same for the same link and another for another", () => {
        // Arrange
        const linked = (letter: string): FaceLook => ({ color: "#ffffff", opacity: 1, maps: { ...oak, baseColor: { url: `data:image/png;base64,${letter.repeat(100000)}` } } });

        // Act
        const [first, again, other] = [linked("A"), linked("A"), linked("B")].map(lookMapsKeyOf);

        // Assert
        expect(first!.length).toBeLessThan(200);
        expect(again).toBe(first);
        expect(other).not.toBe(first);
    });
});

describe("the key of a look's material", () => {
    const look: FaceLook = { color: "#ffffff", opacity: 1, maps: { ...oak, normal: { url: "n.png", strength: 2 } }, mapping: { mode: "box" } };

    it("should be the same wherever the images lie on the faces and however the faces show through", () => {
        // Arrange
        const placed: FaceLook[] = [
            { ...look, maps: { ...look.maps!, size: [300, 600] } },
            { ...look, maps: { ...look.maps!, rotation: 90, offset: [1, 0] } },
            { ...look, maps: { ...look.maps!, baseColor: { url: OAK_IMAGE.url, sha256: "AB12" } } },
            { ...look, mapping: { mode: "unwrap", seams: [3] } },
            { ...look, opacity: 0.5 },
        ];

        // Act
        const keys = new Set([look, ...placed].map(lookMaterialKeyOf));

        // Assert
        expect(keys.size).toBe(1);
    });

    it("should change with each value and each image the material is made of, and a slot be told from another", () => {
        // Arrange
        const made: FaceLook[] = [
            look,
            { ...look, color: "#ff0000" },
            { ...look, metallic: 1 },
            { ...look, roughness: 1 },
            { ...look, emissive: "#ffffff" },
            { ...look, emissiveStrength: 1 },
            { ...look, maps: undefined },
            { ...look, maps: oak },
            { ...look, maps: { ...oak, normal: { url: "n.png", strength: 1 } } },
            { ...look, maps: { ...oak, orm: { url: "n.png", strength: 2 } } },
            { ...look, maps: { ...oak, emissive: { url: "n.png" } } },
        ];

        // Act
        const keys = new Set(made.map(lookMaterialKeyOf));

        // Assert
        expect(keys.size).toBe(made.length);
    });

    it("should tell a decal's material by its image, wherever and however strongly it is drawn", () => {
        // Arrange
        const decal: ImageDecal = { id: "label", image: OAK_IMAGE, faces: [0], size: [10, 5], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } };

        // Act
        const keys = [decal, { ...decal, id: "other", faces: [1], size: [1, 1] as Inputs.Base.Vector2, opacity: 0.5 }, { ...decal, image: { url: OAK_IMAGE.url } }].map(decalMaterialKeyOf);

        // Assert
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
    });
});
