import { describe, it, expect } from "vitest";
import { inflateRaw } from "@bitbybit-dev/base/lib/api/services/helpers/files/inflate";
import { imageSourcesOf, ktx2TwinOf, lookImagesOf, standInImageLinkOf } from "./draw-look-maps-images";
import { LOOK_MATERIAL_PRESETS } from "./bitbybit/look-presets.constants";
import type * as Models from "./models";

const OAK_IMAGE: Models.OCCT.DesignBuiltImage = { url: "https://example.com/oak.ktx2", sha256: "ab12" };

describe("the images a look draws", () => {
    it("should list each image with its slot, reading colors in sRGB and data as linear, at strength 1 unless it gives one", () => {
        // Arrange
        const maps: Models.OCCT.DesignBuiltMaps = { size: [1, 1], emissive: { url: "e.png" }, orm: { url: "o.png", strength: 0.3 }, normal: { url: "n.png" }, baseColor: OAK_IMAGE };

        // Act
        const images = lookImagesOf(maps);

        // Assert
        expect(images).toStrictEqual([
            { slot: "baseColor", image: OAK_IMAGE, colorSpace: "srgb", strength: 1 },
            { slot: "normal", image: { url: "n.png" }, colorSpace: "linear", strength: 1 },
            { slot: "orm", image: { url: "o.png", strength: 0.3 }, colorSpace: "linear", strength: 0.3 },
            { slot: "emissive", image: { url: "e.png" }, colorSpace: "srgb", strength: 1 },
        ]);
        expect(lookImagesOf(undefined)).toStrictEqual([]);
        expect(lookImagesOf({ size: [1, 1] })).toStrictEqual([]);
    });
});

const PNG_DATA_LENGTH_AT = 33;
const PNG_DATA_AT = 41;
const ZLIB_HEADER = 2;
const ZLIB_CHECKSUM = 4;

const onlyPixelOf = (link: string): number[] => {
    const png = Uint8Array.from(atob(link.slice(link.indexOf(",") + 1)), character => character.charCodeAt(0));
    const length = new DataView(png.buffer).getUint32(PNG_DATA_LENGTH_AT);
    const row = inflateRaw(png.subarray(PNG_DATA_AT + ZLIB_HEADER, PNG_DATA_AT + length - ZLIB_CHECKSUM));
    return [...row.subarray(1)];
};

describe("the images a renderer draws in place of an image that fails to load", () => {
    it("should give one pixel per use that leaves the surface as it looks without the image: white, a flat normal, full occlusion without metalness, no glow, and nothing at all for a decal", () => {
        // Act
        const baseColor = onlyPixelOf(standInImageLinkOf("baseColor"));
        const normal = onlyPixelOf(standInImageLinkOf("normal"));
        const orm = onlyPixelOf(standInImageLinkOf("orm"));
        const emissive = onlyPixelOf(standInImageLinkOf("emissive"));
        const decal = onlyPixelOf(standInImageLinkOf("decal"));

        // Assert
        expect([baseColor, normal, orm, emissive, decal]).toStrictEqual([[255, 255, 255, 255], [128, 128, 255, 255], [255, 255, 0, 255], [0, 0, 0, 255], [0, 0, 0, 0]]);
        expect(standInImageLinkOf("normal").startsWith("data:image/png;base64,")).toBe(true);
    });
});

describe("the KTX2 twins of the texture library's images", () => {
    const oak = LOOK_MATERIAL_PRESETS.oak;
    const home = "https://git-cdn.bitbybit.dev/v4.6.1/textures/materials/oak/v1";
    const mirror = "http://localhost:4202/textures/materials/oak/v1";

    it("should find the twin beside each image of a preset wherever it is served, by the image's hash in either case", () => {
        // Act
        const twins = [
            ktx2TwinOf({ url: `${home}/base-color.jpg`, sha256: oak.sha256.baseColor.toUpperCase() }),
            ktx2TwinOf({ url: `${mirror}/normal.jpg`, sha256: oak.sha256.normal }),
            ktx2TwinOf({ url: `${home}/orm.jpg`, sha256: oak.sha256.orm }),
        ];

        // Assert
        expect(twins).toStrictEqual([
            { url: `${home}/base-color.ktx2`, sha256: oak.ktx2.baseColor },
            { url: `${mirror}/normal.ktx2`, sha256: oak.ktx2.normal },
            { url: `${home}/orm.ktx2`, sha256: oak.ktx2.orm },
        ]);
    });

    it("should find no twin for an image without a hash, of another hash, of the library's hash under another file name, or of the preset's picture", () => {
        // Act
        const twins = [
            ktx2TwinOf({ url: `${home}/base-color.jpg` }),
            ktx2TwinOf({ url: `${home}/base-color.jpg`, sha256: "0a".repeat(32) }),
            ktx2TwinOf({ url: "https://example.com/oak.jpg", sha256: oak.sha256.baseColor }),
            ktx2TwinOf({ url: `${home}/normal.jpg`, sha256: oak.sha256.baseColor }),
            ktx2TwinOf({ url: `data:image/jpeg;base64,/9j/${oak.sha256.baseColor}`, sha256: oak.sha256.baseColor }),
            ktx2TwinOf({ url: `${home}/thumbnail.webp`, sha256: oak.sha256.thumbnail }),
        ];

        // Assert
        expect(twins).toStrictEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
    });

    it("should load a library image from its twin first when the renderer reads KTX2, then from the image, then from the stand-in", () => {
        // Arrange
        const image = { url: `${home}/normal.jpg`, sha256: oak.sha256.normal };

        // Act
        const sources = [imageSourcesOf(image, "normal", true), imageSourcesOf(image, "normal", false), imageSourcesOf({ url: "https://example.com/oak.jpg" }, "decal", true)];

        // Assert
        expect(sources).toStrictEqual([
            [`${home}/normal.ktx2`, `${home}/normal.jpg`, standInImageLinkOf("normal")],
            [`${home}/normal.jpg`, standInImageLinkOf("normal")],
            ["https://example.com/oak.jpg", standInImageLinkOf("decal")],
        ]);
    });
});
