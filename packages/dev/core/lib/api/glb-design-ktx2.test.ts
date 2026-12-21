import { describe, it, expect } from "vitest";
import { designGlbOf, designKtx2SourcesOf } from "./glb-design";
import { LOOK_MATERIAL_PRESETS } from "./bitbybit/look-presets.constants";
import type { GlbDesign, GlbDesignPart, GlbDesignVariant } from "./glb-design-types";
import type { LookMeshSource } from "./draw-appearance";
import { readGlb, viewBytes } from "./__test__/glb-reading";
import type * as Models from "./models";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 7, 7]);
const KTX2 = new Uint8Array([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a, 5]);
const OTHER_KTX2 = new Uint8Array([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a, 6]);

const top = { faceIndex: 0, vertexCoord: [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2, 0, 2, 3] };
const plateMesh: LookMeshSource = { faceList: [top] };

const design = (parts: GlbDesignPart[], more: Partial<GlbDesign> = {}): GlbDesign => ({
    parts,
    units: { length: "mm" },
    up: "y",
    meshes: new Map(parts.map(part => [part.id, plateMesh])),
    ...more,
});

const oak = LOOK_MATERIAL_PRESETS.oak;
const home = "https://git-cdn.bitbybit.dev/v4.6.1/textures/materials/oak/v1";
const chosen = "https://files.example.com/chosen";

describe("the images a design draws that the texture library keeps no KTX2 twin of are listed for a caller to compress", () => {
    const painted: Models.OCCT.DesignBuiltMaps = {
        size: [40, 40],
        baseColor: { url: `${chosen}/paint.png` },
        normal: { url: `${chosen}/dents.jpg`, strength: 0.5 },
        orm: { url: `${chosen}/rough.png` },
        emissive: { url: `${chosen}/glow.webp` },
    };
    const parts: GlbDesignPart[] = [
        { id: "plate", name: "Plate", appearance: { maps: painted, faces: [{ indexes: [0], maps: { size: [10, 10], baseColor: { url: `${home}/base-color.jpg`, sha256: oak.sha256.baseColor } } }], decals: [{ id: "badge", image: { url: `${chosen}/badge.png` }, faces: [0], frame: { origin: [1, 1, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [5, 5] }] } },
        { id: "lid", name: "Lid", appearance: { maps: { size: [10, 10], baseColor: { url: `${chosen}/dents.jpg` } }, faces: [] } },
    ];
    const images = new Map([
        [`${chosen}/paint.png`, PNG], [`${chosen}/dents.jpg`, JPEG], [`${chosen}/rough.png`, PNG], [`${chosen}/glow.webp`, WEBP],
        [`${home}/base-color.jpg`, JPEG], [`${chosen}/badge.png`, PNG],
    ]);

    it("should list each PNG and JPEG image once with what it is first drawn as, leaving out the library's images and other formats", () => {
        // Act
        const sources = designKtx2SourcesOf({ parts, images });

        // Assert
        expect(sources).toStrictEqual([
            { image: { url: `${chosen}/paint.png` }, use: "baseColor" },
            { image: { url: `${chosen}/dents.jpg`, strength: 0.5 }, use: "normal" },
            { image: { url: `${chosen}/rough.png` }, use: "orm" },
            { image: { url: `${chosen}/badge.png` }, use: "decal" },
        ]);
    });

    it("should list the images of the material variants and leave out an image whose bytes are not given", () => {
        // Arrange
        const variants: GlbDesignVariant[] = [{ name: "Blue", parts: [{ id: "lid", appearance: { maps: { size: [1, 1], baseColor: { url: `${chosen}/blue.jpg` } }, faces: [] } }] }];

        // Act
        const sources = designKtx2SourcesOf({ parts: [], variants, images: new Map() });
        const given = designKtx2SourcesOf({ parts: [], variants, images: new Map([[`${chosen}/blue.jpg`, JPEG]]) });

        // Assert
        expect([sources, given]).toStrictEqual([[], [{ image: { url: `${chosen}/blue.jpg` }, use: "baseColor" }]]);
    });
});

describe("KTX2 twins a caller made go in a glb file beside their images", () => {
    const parts: GlbDesignPart[] = [
        { id: "plate", name: "Plate", appearance: { maps: { size: [40, 40], baseColor: { url: `${chosen}/paint.png` }, normal: { url: `${home}/normal.jpg`, sha256: oak.sha256.normal } }, faces: [] } },
    ];
    const images = new Map([[`${chosen}/paint.png`, PNG], [`${home}/normal.jpg`, JPEG]]);

    it("should write a texture whose given twin's bytes are among the images, through the extension it uses without requiring it", () => {
        // Act
        const glb = readGlb(designGlbOf(design(parts, { images: new Map([...images, [`${chosen}/paint.ktx2`, KTX2]]), ktx2Twins: new Map([[`${chosen}/paint.png`, `${chosen}/paint.ktx2`]]) })));

        // Assert
        expect(glb.json.images!.map(image => [image.mimeType, image.name])).toStrictEqual([["image/png", "paint.png"], ["image/ktx2", "paint.ktx2"], ["image/jpeg", "normal.jpg"]]);
        expect(glb.json.textures).toStrictEqual([{ sampler: 0, source: 0, extensions: { KHR_texture_basisu: { source: 1 } } }, { sampler: 0, source: 2 }]);
        expect([glb.json.extensionsUsed, glb.json.extensionsRequired]).toStrictEqual([["KHR_texture_basisu"], undefined]);
    });

    it("should keep the library's twin over a given one when its bytes are given, and take the given one when they are not", () => {
        // Arrange
        const twins = new Map([[`${home}/normal.jpg`, `${chosen}/normal.ktx2`]]);
        const both = new Map([...images, [`${home}/normal.ktx2`, KTX2], [`${chosen}/normal.ktx2`, OTHER_KTX2]]);
        const givenOnly = new Map([...images, [`${chosen}/normal.ktx2`, OTHER_KTX2]]);

        // Act
        const library = readGlb(designGlbOf(design(parts, { images: both, ktx2Twins: twins })));
        const given = readGlb(designGlbOf(design(parts, { images: givenOnly, ktx2Twins: twins })));

        // Assert
        expect(library.json.images!.map(image => [image.name, Array.from(viewBytes(library, image.bufferView))])).toStrictEqual([
            ["paint.png", Array.from(PNG)], ["normal.jpg", Array.from(JPEG)], ["normal.ktx2", Array.from(KTX2)],
        ]);
        expect(given.json.images!.map(image => [image.name, Array.from(viewBytes(given, image.bufferView))])).toStrictEqual([
            ["paint.png", Array.from(PNG)], ["normal.jpg", Array.from(JPEG)], ["normal.ktx2", Array.from(OTHER_KTX2)],
        ]);
    });

    it("should refuse a given twin whose bytes are missing or are not a KTX2 image", () => {
        // Arrange
        const twins = new Map([[`${chosen}/paint.png`, `${chosen}/paint.ktx2`]]);

        // Act
        const missing = (): Uint8Array => designGlbOf(design(parts, { images, ktx2Twins: twins }));
        const png = (): Uint8Array => designGlbOf(design(parts, { images: new Map([...images, [`${chosen}/paint.ktx2`, PNG]]), ktx2Twins: twins }));

        // Assert
        expect(missing).toThrow(`The image ${chosen}/paint.ktx2 has no bytes to write`);
        expect(png).toThrow(`The image ${chosen}/paint.ktx2 is not a KTX2 image`);
    });
});
