import { describe, it, expect, vi } from "vitest";
import { DrawCore } from "./draw-core";
import { TextureCache, isLookMapping, isLookMaps, lookImagesOf, lookMapsKeyOf, lookUvsOf, textureKeyOf } from "./draw-look-maps";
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
});

describe("the key of a look's images", () => {
    it("should be empty for a look with no images, so plain looks keep their keys", () => {
        // Act
        const key = lookMapsKeyOf({ mapping: { mode: "box" } });

        // Assert
        expect(key).toBe("");
    });

    it("should know an image by its digest across urls, and by its url without one", () => {
        // Arrange
        const moved = { ...oak, baseColor: { url: "https://cdn.example.com/oak.ktx2", sha256: "ab12" } };
        const bare = { size: oak.size, baseColor: { url: "https://example.com/oak.ktx2" } };
        const elsewhere = { size: oak.size, baseColor: { url: "https://cdn.example.com/oak.ktx2" } };

        // Act
        const keys = [oak, moved, bare, elsewhere].map(maps => lookMapsKeyOf({ maps }));

        // Assert
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[3]);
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
        const unframed = lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar" } }, faces: [ground()] }], false);

        // Act
        const uvs = lookUvsOf([{ look: { maps: oak, mapping: { mode: "planar", frame: flat } }, faces: [ground()] }], false);

        // Assert
        expect(tidy(uvs)).toStrictEqual(tidy(unframed));
        expect(tidy(uvs)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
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
    it("should make a texture once per image and color space, knowing an image by its digest, and share it", () => {
        // Arrange
        const cache = new TextureCache<string>(vi.fn());
        const create = vi.fn((url: string) => `texture of ${url}`);

        // Act
        const first = cache.acquire(OAK_IMAGE, "srgb", create);
        const again = cache.acquire({ url: "https://cdn.example.com/oak.ktx2", sha256: "ab12" }, "srgb", create);
        const linear = cache.acquire(OAK_IMAGE, "linear", create);

        // Assert
        expect(first).toBe("texture of https://example.com/oak.ktx2");
        expect(again).toBe(first);
        expect(linear).toBe(first);
        expect(create).toHaveBeenCalledTimes(2);
        expect(cache.size).toBe(2);
        expect(textureKeyOf({ url: "u.png" }, "linear")).toBe("u.png|linear");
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
        expect(textureKeyOf(OAK_IMAGE, "linear", "level:2")).toBe("ab12|linear|level:2");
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
