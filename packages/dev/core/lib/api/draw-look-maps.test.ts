import { describe, it, expect, vi } from "vitest";
import { DrawCore } from "./draw-core";
import { CACHE_CONFIG } from "./constants";
import { inflateRaw } from "@bitbybit-dev/base/lib/api/services/helpers/files/inflate";
import { DataLinkMaterials, TextureCache, imageSourcesOf, isLookDecals, isLookMapping, isLookMaps, ktx2TwinOf, lookImagesOf, lookMapsKeyOf, lookUvsOf, materialKeyForLog, standInImageLinkOf, textureKeyOf } from "./draw-look-maps";
import { LOOK_MATERIAL_PRESETS } from "./bitbybit/look-presets.constants";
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

const tidy = (uvs: Float32Array | undefined): number[] => [...(uvs ?? [])].map(value => Math.round(value * 1e6) / 1e6 + 0);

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
});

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

describe("the texture coordinates of a look's faces", () => {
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

describe("textures shared by the materials that draw them", () => {
    it("should make a texture once per image and color space, knowing an image by its url and digest, and share it", () => {
        // Arrange
        const cache = new TextureCache<string>(vi.fn());
        const create = vi.fn((url: string) => `texture of ${url}`);

        // Act
        const first = cache.acquire(OAK_IMAGE, "srgb", create);
        const again = cache.acquire({ url: OAK_IMAGE.url, sha256: "AB12" }, "srgb", create);
        const moved = cache.acquire({ url: "https://cdn.example.com/oak.ktx2", sha256: "ab12" }, "srgb", create);
        const linear = cache.acquire(OAK_IMAGE, "linear", create);

        // Assert
        expect([first, again, moved, linear]).toStrictEqual(["texture of https://example.com/oak.ktx2", first, "texture of https://cdn.example.com/oak.ktx2", first]);
        expect(create).toHaveBeenCalledTimes(3);
        expect(cache.size).toBe(3);
        expect(textureKeyOf({ url: "a|b" }, "linear")).not.toBe(textureKeyOf({ url: "a", sha256: "b|" }, "linear"));
    });

    it("should dispose a texture only when its last user lets it go, and ignore a release of what it does not hold", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        cache.acquire(OAK_IMAGE, "srgb", url => url);
        cache.acquire(OAK_IMAGE, "srgb", url => url);

        // Act
        cache.release(OAK_IMAGE, "srgb");
        const afterFirst = dispose.mock.calls.length;
        cache.release(OAK_IMAGE, "srgb");
        cache.release(OAK_IMAGE, "srgb");
        cache.release({ url: "never.png" }, "srgb");

        // Assert
        expect(afterFirst).toBe(0);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(dispose).toHaveBeenCalledWith("https://example.com/oak.ktx2");
        expect(cache.size).toBe(0);
    });

    it("should keep the textures of one image apart by their variant, and release each by its own", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        const create = vi.fn((url: string) => `${url} #${create.mock.calls.length}`);

        // Act
        const plain = cache.acquire(OAK_IMAGE, "linear", create);
        const strong = cache.acquire(OAK_IMAGE, "linear", create, "level:2");
        cache.release(OAK_IMAGE, "linear", "level:2");

        // Assert
        expect(strong).not.toBe(plain);
        expect(dispose.mock.calls).toStrictEqual([[strong]]);
        expect(textureKeyOf(OAK_IMAGE, "linear", "level:2")).not.toBe(textureKeyOf(OAK_IMAGE, "linear"));
        expect(cache.size).toBe(1);
    });

    it("should dispose every texture it holds when cleared, in use or not", () => {
        // Arrange
        const dispose = vi.fn();
        const cache = new TextureCache<string>(dispose);
        cache.acquire({ url: "a.png" }, "srgb", url => url);
        cache.acquire({ url: "b.png" }, "linear", url => url);

        // Act
        cache.clear();

        // Assert
        expect(dispose.mock.calls).toStrictEqual([["a.png"], ["b.png"]]);
        expect(cache.size).toBe(0);
    });
});

describe("the materials whose images are data links", () => {
    const linked = (text: string): string => `decal:${textureKeyOf({ url: `data:image/png;base64,${text}` }, "srgb")}`;

    it("should let go of the one asked for longest ago once more are kept than allowed, and leave other keys out of it", () => {
        // Arrange
        const order = new DataLinkMaterials(2);

        // Act
        const evicted = [order.used(linked("AAAA")), order.used("look:#ff0000"), order.used(`decal:${textureKeyOf({ url: "https://example.com/data:oak.png" }, "srgb")}`), order.used(linked("BBBB")), order.used(linked("AAAA")), order.used(linked("CCCC"))];

        // Assert
        expect(evicted).toStrictEqual([undefined, undefined, undefined, undefined, undefined, linked("BBBB")]);
        expect(order.size).toBe(2);
    });

    it("should keep as many as the cache configuration says when not told", () => {
        // Arrange
        const order = new DataLinkMaterials();
        const keys = Array.from({ length: CACHE_CONFIG.MAX_DATA_LINK_MATERIALS }, (_, at) => linked(`K${at}`));

        // Act
        const evicted = keys.map(key => order.used(key));
        const past = order.used(linked("one more"));

        // Assert
        expect(evicted.every(key => key === undefined)).toBe(true);
        expect(past).toBe(keys[0]);
    });

    it("should forget a material that went another way, and every one when cleared", () => {
        // Arrange
        const order = new DataLinkMaterials(2);
        order.used(linked("AAAA"));
        order.used(linked("BBBB"));

        // Act
        order.forget(linked("AAAA"));
        const afterForget = order.used(linked("CCCC"));
        order.clear();

        // Assert
        expect(afterForget).toBeUndefined();
        expect(order.size).toBe(0);
    });

    it("should show a material key in a log with each data link cut after its media type and every other key as it is", () => {
        // Act
        const shown = [materialKeyForLog(linked("QUJD")), materialKeyForLog("look:#ff0000:-:-"), materialKeyForLog(textureKeyOf({ url: "https://example.com/oak.png" }, "srgb"))];

        // Assert
        expect(shown).toStrictEqual([
            "decal:[\"data:image/png;base64,...\",null,\"srgb\",\"\"]",
            "look:#ff0000:-:-",
            "[\"https://example.com/oak.png\",null,\"srgb\",\"\"]",
        ]);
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
