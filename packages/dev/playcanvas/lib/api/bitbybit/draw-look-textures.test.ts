import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as pc from "playcanvas";
import { CACHE_CONFIG, Tag, standInImageLinkOf } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { LOOK_MATERIAL_PRESETS } from "@bitbybit-dev/core/lib/api/bitbybit/look-presets.constants";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";
import { testLook } from "../__mocks__/test-helpers";

const SIDE = 2;
const UV_SIZE = 2;

const floorBuffers = (): Inputs.OCCT.DecomposedMeshBuffersDto => {
    const face = new Inputs.OCCT.DecomposedFaceDto();
    face.faceIndex = 0;
    face.vertexCoord = [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0];
    face.normalCoord = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    face.triIndexes = [0, 1, 2, 0, 2, 3];
    face.numberOfTriangles = 2;
    const mesh = new Inputs.OCCT.DecomposedMeshDto([face], []);
    mesh.pointsList = [];
    return meshBuffersOf(mesh);
};

interface DrawnInputs {
    shapes: unknown[];
    unwraps?: Inputs.OCCT.UnwrapFacesDto[][];
}

const floorLaidFlat = (sets: Inputs.OCCT.UnwrapFacesDto[] | undefined): Inputs.OCCT.DecomposedMeshBuffersDto => sets === undefined ? floorBuffers() : {
    ...floorBuffers(),
    unwraps: sets.map(({ id }) => ({ id, faces: [0], uvs: [Float32Array.from([3, 0, 5, 0, 5, 2, 3, 2])], pieces: [0], pieceCount: 1, overlapping: [], seams: [], width: 5, height: 2 })),
};

const shapeA: Inputs.OCCT.TopoDSShapePointer = { hash: 101, type: "occ-shape" };
const shapeB: Inputs.OCCT.TopoDSShapePointer = { hash: 102, type: "occ-shape" };

const wood: Models.OCCT.DesignBuiltMaps = {
    size: [SIDE, SIDE],
    baseColor: { url: "https://example.com/wood.png", sha256: "aa" },
    normal: { url: "https://example.com/wood-normal.png", strength: 0.5 },
    orm: { url: "https://example.com/wood-orm.png", strength: 0.8 },
    emissive: { url: "https://example.com/wood-glow.png" },
};

const linked = (text: string): Models.OCCT.DesignBuiltMaps => ({ size: [SIDE, SIDE], baseColor: { url: `data:image/png;base64,${text}` } });
const oakHome = "https://git-cdn.bitbybit.dev/v4.6.1/textures/materials/oak/v1";
const oak: Models.OCCT.DesignBuiltMaps = {
    size: [SIDE, SIDE],
    baseColor: { url: `${oakHome}/base-color.jpg`, sha256: LOOK_MATERIAL_PRESETS.oak.sha256.baseColor },
    orm: { url: `${oakHome}/orm.jpg`, sha256: LOOK_MATERIAL_PRESETS.oak.sha256.orm, strength: 0.8 },
};

interface TwinAssets {
    asked: pc.Asset[];
    deliver: (asset: pc.Asset | undefined) => void;
    fail: (asset: pc.Asset | undefined) => void;
}

const twinAssetsOf = (app: pc.AppBase): TwinAssets => {
    const asked: pc.Asset[] = [];
    vi.spyOn(app.assets, "load").mockImplementation((asset: pc.Asset) => {
        asked.push(asset);
    });
    const deliver = (asset: pc.Asset | undefined): void => {
        asset!.resource = new pc.Texture(app.graphicsDevice, { name: asset!.name, width: SIDE, height: SIDE });
        asset!.loaded = true;
        asset!.fire("load", asset);
    };
    const fail = (asset: pc.Asset | undefined): void => {
        asset!.fire("error", "offline", asset);
    };
    return { asked, deliver, fail };
};

const imagesMade = (): HTMLImageElement[] => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal("Image", function () {
        const image = document.createElement("img");
        images.push(image);
        return image;
    });
    return images;
};

const broken: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: { url: "https://example.com/broken.png" }, emissive: { url: "https://example.com/broken.png" } };
const options = (): Inputs.Draw.DrawOcctShapeOptions => ({ ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false });

type Appearance = Models.OCCT.DesignBuiltAppearance;

const partOf = (id: string, appearance: Appearance): Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> => ({ id, itemKey: `${id}-item`, buildKey: `${id}-build`, name: id, body: id, shape: shapeA, shapeHash: "one-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance });
const buildOf = (looks: Appearance[]): Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> => ({ parts: looks.map((look, at) => partOf(`part-${at}`, look)), report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" });
const colored = (at: number): Appearance => ({ color: `#${at.toString(16).padStart(6, "0")}`, faces: [] });
const lettered = (at: number): Appearance => ({ maps: linked(`TEXT${at}`), faces: [] });

const surfacesOf = (root: pc.Entity): pc.MeshInstance[] => {
    const found: pc.MeshInstance[] = [];
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render) {
            found.push(...node.render.meshInstances.filter(instance => instance.mesh!.primitive[0]!.type === pc.PRIMITIVE_TRIANGLES));
        }
    });
    return found;
};

const materialOf = (root: pc.Entity): pc.StandardMaterial => surfacesOf(root)[0]!.material as pc.StandardMaterial;

const uvsOf = (instance: pc.MeshInstance): number[] => {
    const uvs: number[] = [];
    instance.mesh!.getUvs(0, uvs);
    return uvs.map(value => Math.round(value * 1e6) / 1e6 + 0);
};

const drawHelperOf = (context: Context, occtWorkerManager: OCCTWorkerManager): DrawHelper => {
    const jscadWorkerManager = new JSCADWorkerManager();
    return new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
};

describe("drawing shapes whose looks draw images in PlayCanvas", () => {
    let app: pc.AppBase;
    let draw: Draw;
    let drawHelper: DrawHelper;
    let occtWorkerManager: OCCTWorkerManager;
    let workerCall: Mock;
    let context: Context;

    beforeEach(() => {
        const canvas = document.createElement("canvas");
        const device = new pc.NullGraphicsDevice(canvas);
        app = new pc.AppBase(canvas);
        const appOptions = new pc.AppOptions();
        appOptions.graphicsDevice = device;
        appOptions.componentSystems = [pc.RenderComponentSystem];
        app.init(appOptions);
        context = new Context();
        context.app = app;
        context.scene = app.root;
        occtWorkerManager = new OCCTWorkerManager();
        drawHelper = drawHelperOf(context, occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        workerCall = vi.fn((_method: string, inputs: DrawnInputs) => Promise.resolve(inputs.shapes.map((_shape, index) => floorLaidFlat(inputs.unwraps?.[index]))));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        app.destroy();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("should lay images whose mapping is unwrap by the faces the worker lays flat, and ask for none otherwise", async () => {
        // Arrange
        const lookOf = (mode: "unwrap" | "box"): Models.OCCT.DesignBuiltAppearance => ({ maps: wood, mapping: { mode }, faces: [] });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("unwrap") }, options: options() });
        const plain = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("box") }, options: options() });

        // Assert
        expect(uvsOf(surfacesOf(drawn)[0]!)).toStrictEqual([1.5, 0, 2.5, 0, 2.5, 1, 1.5, 1]);
        expect(uvsOf(surfacesOf(plain)[0]!)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(workerCall.mock.calls.map(([, inputs]) => (inputs as DrawnInputs).unwraps)).toStrictEqual([[[{ id: "[null,null,null]" }]], undefined]);
    });

    it("should lay the images' coordinates on the faces and put each image in its slot, read without a flip", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } }, options: options() });

        // Assert
        const material = materialOf(drawn);
        const textures = [material.diffuseMap, material.normalMap, material.glossMap, material.emissiveMap] as pc.Texture[];
        expect(uvsOf(surfacesOf(drawn)[0]!)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(textures.map(texture => texture.flipY)).toStrictEqual([false, false, false, false]);
        expect(textures.map(texture => texture.srgb)).toStrictEqual([true, false, false, true]);
        expect(textures.map(texture => texture.addressU)).toStrictEqual(textures.map(() => pc.ADDRESS_REPEAT));
        expect(material.bumpiness).toBe(0.5);
        expect([material.aoMap, material.metalnessMap]).toStrictEqual([material.glossMap, material.glossMap]);
        expect([material.aoMapChannel, material.glossMapChannel, material.metalnessMapChannel]).toStrictEqual(["r", "g", "b"]);
        expect([material.aoIntensity, material.glossInvert, material.gloss, material.useMetalness, material.metalness]).toStrictEqual([0.8, true, 1, true, 1]);
        expect([material.diffuse.toString(false), material.emissive.toString(false)]).toStrictEqual(["#ffffff", "#ffffff"]);
    });

    it("should size a texture to its image when the image arrives, before taking it, so no storage of the placeholder's size is kept", async () => {
        // Arrange
        const images: HTMLImageElement[] = [];
        vi.stubGlobal("Image", function () {
            const image = document.createElement("img");
            images.push(image);
            return image;
        });
        const steps: string[] = [];
        const resize = vi.spyOn(pc.Texture.prototype, "resize").mockImplementation(function (this: pc.Texture, width: number, height: number) {
            steps.push(`resize ${width}x${height}`);
        });
        const setSource = vi.spyOn(pc.Texture.prototype, "setSource").mockImplementation(function (this: pc.Texture) {
            steps.push("setSource");
        });
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: { url: "https://example.com/wood.png" } }, faces: [] } }, options: options() });
        const image = images[0]!;
        image.width = 512;
        image.height = 256;

        // Act
        image.onload!(new Event("load"));

        // Assert
        expect(images).toHaveLength(1);
        expect(steps).toStrictEqual(["resize 512x256", "setSource"]);
        expect(setSource.mock.calls[0]![0]).toBe(image);
        expect(materialOf(drawn).diffuseMap).toBe(resize.mock.contexts[0]);
    });

    it("should draw an image that fails to load as the stand-in of each slot it is in, and take no image that arrives after its texture is destroyed", async () => {
        // Arrange
        const images: HTMLImageElement[] = [];
        vi.stubGlobal("Image", function () {
            const image = document.createElement("img");
            images.push(image);
            return image;
        });
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: broken, faces: [] } }, options: options() });
        const [base, glow] = images;
        const material = materialOf(drawn);
        const resize = vi.spyOn(pc.Texture.prototype, "resize");

        // Act
        base!.onerror!(new Event("error"));
        glow!.onerror!(new Event("error"));
        material.diffuseMap!.destroy();
        base!.onload!(new Event("load"));

        // Assert
        expect([base!.src, glow!.src]).toStrictEqual([standInImageLinkOf("baseColor"), standInImageLinkOf("emissive")]);
        expect(material.diffuseMap).not.toBe(material.emissiveMap);
        expect(resize).not.toHaveBeenCalled();
    });

    it("should put a library image's KTX2 twin in each slot it fills once its asset has loaded, and load other images from themselves", async () => {
        // Arrange
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const images = imagesMade();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { ...oak, emissive: { url: "https://example.com/oak-glow.png" } }, faces: [] } }, options: options() });
        const material = materialOf(drawn);

        // Act
        twins.asked.forEach(asset => twins.deliver(asset));

        // Assert
        const [color, orm] = twins.asked.map(asset => asset.resource as pc.Texture);
        await vi.waitFor(() => expect(material.diffuseMap).toBe(color));
        expect(twins.asked.map(asset => [asset.getFileUrl(), (asset.data as { srgb?: boolean }).srgb])).toStrictEqual([[`${oakHome}/base-color.ktx2`, true], [`${oakHome}/orm.ktx2`, false]]);
        expect([material.aoMap, material.glossMap, material.metalnessMap]).toStrictEqual([orm, orm, orm]);
        expect(images.map(image => image.src)).toStrictEqual(["https://example.com/oak-glow.png"]);
    });

    it("should load a library image from itself when KTX2 is not read", async () => {
        // Arrange
        const twins = twinAssetsOf(app);
        const images = imagesMade();

        // Act
        await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: oak, faces: [] } }, options: options() });

        // Assert
        expect(twins.asked).toStrictEqual([]);
        expect(images.map(image => image.src)).toStrictEqual([`${oakHome}/base-color.jpg`, `${oakHome}/orm.jpg`]);
    });

    it("should read a library image from its JPEG when its twin fails to load, letting the failed asset go", async () => {
        // Arrange
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const images = imagesMade();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: oak, faces: [] } }, options: options() });
        const placeholder = materialOf(drawn).diffuseMap;

        // Act
        twins.fail(twins.asked[0]);
        twins.deliver(twins.asked[1]);

        // Assert
        await vi.waitFor(() => expect(images.map(image => image.src)).toStrictEqual([`${oakHome}/base-color.jpg`]));
        expect(materialOf(drawn).diffuseMap).toBe(placeholder);
        expect(app.assets.list().map(asset => asset.getFileUrl())).toStrictEqual([`${oakHome}/orm.ktx2`]);
    });

    it("should put a twin that has loaded on a material made later at once", async () => {
        // Arrange
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const maps: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: oak.baseColor! };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps, faces: [] } }, options: options() });
        twins.deliver(twins.asked[0]);
        await vi.waitFor(() => expect(materialOf(red).diffuseMap).toBe(twins.asked[0]!.resource));

        // Act
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps, faces: [] } }, options: options() });

        // Assert
        expect(materialOf(blue).diffuseMap).toBe(twins.asked[0]!.resource);
        expect(twins.asked).toHaveLength(1);
    });

    it("should let a twin's asset go with its texture, destroying the twin", async () => {
        // Arrange
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: oak.baseColor! }, faces: [] } }, options: options() });
        twins.deliver(twins.asked[0]);
        await vi.waitFor(() => expect(materialOf(drawn).diffuseMap).toBe(twins.asked[0]!.resource));
        const twin = twins.asked[0]!.resource as pc.Texture;
        const destroyed = vi.spyOn(twin, "destroy");

        // Act
        drawHelper.dispose();

        // Assert
        expect(destroyed).toHaveBeenCalledTimes(1);
        expect(app.assets.list()).toStrictEqual([]);
    });

    it("should share a twin between the drawers of one application, and let it go with the last of them", async () => {
        // Arrange
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const otherHelper = drawHelperOf(context, occtWorkerManager);
        const otherDraw = new Draw(otherHelper, context, new Tag(context), testLook());
        const entity = { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: oak.baseColor! } satisfies Models.OCCT.DesignBuiltMaps, faces: [] } };
        await draw.drawAnyAsync({ entity, options: options() });
        const kept = await otherDraw.drawAnyAsync({ entity, options: options() });
        const asked = twins.asked.length;
        twins.deliver(twins.asked[0]);
        const twin = twins.asked[0]!.resource as pc.Texture;
        await vi.waitFor(() => expect(materialOf(kept).diffuseMap).toBe(twin));
        const destroyed = vi.spyOn(twin, "destroy");

        // Act
        drawHelper.dispose();
        const destroyedByFirst = destroyed.mock.calls.length;
        otherHelper.dispose();

        // Assert
        expect(asked).toBe(1);
        expect(destroyedByFirst).toBe(0);
        expect(destroyed).toHaveBeenCalledTimes(1);
        expect(app.assets.list()).toStrictEqual([]);
    });

    it("should leave alone a material the cache let go of before the twin loaded", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        context.readsKtx2 = true;
        const twins = twinAssetsOf(app);
        const materialCache = drawHelper["materialCache"];
        materialCache.clear();
        const maps: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: oak.baseColor! };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps, faces: [] } }, options: options() });
        const evicted = materialOf(red);
        red.remove();
        for (let filler = materialCache.size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            materialCache.getOrCreate(`filler-${filler}`, () => new pc.StandardMaterial());
        }
        await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#123456", faces: [] } }, options: options() });
        const updated = vi.spyOn(evicted, "update");

        // Act
        twins.deliver(twins.asked[0]);

        // Assert
        await vi.waitFor(() => expect(materialOf(blue).diffuseMap).toBe(twins.asked[0]!.resource));
        expect(updated).not.toHaveBeenCalled();
    });

    it("should upload no coordinates and put no images on a shape whose looks draw none", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [] } }, options: options() });

        // Assert
        expect(uvsOf(surfacesOf(drawn)[0]!)).toStrictEqual([]);
        expect(materialOf(drawn).diffuseMap).toBeNull();
    });

    it("should share one texture between the materials that draw the same image, and destroy it with the helper", async () => {
        // Arrange
        const image = { size: [SIDE, SIDE] as Inputs.Base.Vector2, baseColor: { url: "https://example.com/oak.png", sha256: "bb" } };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps: image, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: { ...image, baseColor: { url: "https://example.com/oak.png", sha256: "BB" } }, faces: [] } }, options: options() });
        const texture = materialOf(red).diffuseMap!;
        const shared = materialOf(blue).diffuseMap;
        const separate = materialOf(red) !== materialOf(blue);
        const destroyed = vi.spyOn(texture, "destroy");

        // Act
        drawHelper.dispose();

        // Assert
        expect(shared).toBe(texture);
        expect(separate).toBe(true);
        expect(destroyed).toHaveBeenCalledTimes(1);
    });

    it("should release a material's images when the cache evicts it, destroying a texture no other material uses", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const materialCache = drawHelper["materialCache"];
        materialCache.clear();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: { url: "https://example.com/solo.png" } }, faces: [] } }, options: options() });
        const texture = materialOf(drawn).diffuseMap!;
        const destroyed = vi.spyOn(texture, "destroy");
        drawn.remove();
        for (let filler = materialCache.size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            materialCache.getOrCreate(`filler-${filler}`, () => new pc.StandardMaterial());
        }

        // Act
        await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#123456", faces: [] } }, options: options() });

        // Assert
        expect(destroyed).toHaveBeenCalledTimes(1);
        expect(uvsOf(surfacesOf(drawn)[0]!).length).toBe(4 * UV_SIZE);
    });

    it("should forget the material of a data-link image the full material cache lets go of", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        drawHelper["materialCache"].clear();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked("QUFBQQ=="), faces: [] } }, options: options() });
        drawn.remove();
        const kept = drawHelper["materialCache"]["dataLinked"].size;
        for (let filler = drawHelper["materialCache"].size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            drawHelper["materialCache"].getOrCreate(`filler-${filler}`, () => new pc.StandardMaterial());
        }

        // Act
        drawHelper["getOrCreateMaterial"]("#eeeeee", 1, 0, () => new pc.StandardMaterial());
        await Promise.resolve();

        // Assert
        expect([kept, drawHelper["materialCache"]["dataLinked"].size]).toStrictEqual([1, 0]);
    });

    it("should let go of the material of the data-link image asked for longest ago once more such materials are kept than allowed, with its texture", async () => {
        // Arrange
        const drawLinked = async (text: string): Promise<pc.StandardMaterial> => {
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked(text), faces: [] } }, options: options() });
            const material = materialOf(drawn);
            drawn.remove();
            return material;
        };
        const kept = await drawLinked("QUFBQQ==");
        const dropped = await drawLinked("QkJCQg==");
        const destroyed = { kept: vi.spyOn(kept, "destroy"), dropped: vi.spyOn(dropped, "destroy"), droppedTexture: vi.spyOn(dropped.diffuseMap!, "destroy") };
        for (let filler = 2; filler < CACHE_CONFIG.MAX_DATA_LINK_MATERIALS; filler++) {
            drawHelper["materialCache"].getOrCreate(`filler:"data:image/png;base64,${filler}"`, () => new pc.StandardMaterial());
        }

        // Act
        await drawLinked("QUFBQQ==");
        await drawLinked("Q0NDQw==");

        // Assert
        expect([destroyed.dropped.mock.calls.length, destroyed.droppedTexture.mock.calls.length, destroyed.kept.mock.calls.length]).toStrictEqual([1, 1, 0]);
        expect([...drawHelper["materialCache"]["materials"].values()].includes(dropped)).toBe(false);
    });

    it.each([
        ["data-link images", lettered, CACHE_CONFIG.MAX_DATA_LINK_MATERIALS + 1],
        ["colors", colored, CACHE_CONFIG.MAX_MATERIALS + 1],
    ])("should keep the material of every part drawn when more of them wear their own %s than the cache keeps", async (_name, look, count) => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const destroyed = vi.spyOn(pc.StandardMaterial.prototype, "destroy");

        // Act
        const drawn = await draw.drawAnyAsync({ entity: buildOf(Array.from({ length: count }, (_, at) => look(at))), options: options() });

        // Assert
        expect(new Set(surfacesOf(drawn).map(surface => surface.material)).size).toBe(count);
        expect(destroyed).not.toHaveBeenCalled();
    });

    it("should keep the materials of a shape still shown and of a part a rebuild keeps while the text drawn on another part changes more often than the cache keeps", async () => {
        // Arrange
        const shape = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { maps: linked("SHAPE"), faces: [] } }, options: options() });
        const shapeMaterial = materialOf(shape);
        let design = await draw.drawAnyAsync({ entity: buildOf([{ maps: linked("KEPT"), faces: [] }, lettered(0)]), options: options() });
        const keptMaterial = materialOf(design);
        const destroyed = vi.spyOn(pc.StandardMaterial.prototype, "destroy");

        // Act
        for (let edit = 1; edit <= CACHE_CONFIG.MAX_DATA_LINK_MATERIALS + 1; edit++) {
            design = await draw.drawAnyAsync({ entity: buildOf([{ maps: linked("KEPT"), faces: [] }, lettered(edit)]), options: options(), group: design });
        }

        // Assert
        expect([materialOf(shape) === shapeMaterial, materialOf(design) === keptMaterial]).toStrictEqual([true, true]);
        expect([shapeMaterial, keptMaterial].map(material => destroyed.mock.contexts.includes(material))).toStrictEqual([false, false]);
        expect(destroyed).toHaveBeenCalledTimes(4);
    });

    it("should lay coordinates on the faces of a design build's textured part, under its instances", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const surfaces = surfacesOf(drawn);
        expect(surfaces.map(uvsOf)).toStrictEqual([[0, 0, 1, 0, 1, -1, 0, -1]]);
        expect(surfaces[0]!.instancingCount).toBe(1);
        expect((surfaces[0]!.material as pc.StandardMaterial).diffuseMap?.flipY).toBe(false);
    });

    it("should lay the images of a shape and of a design build's part for the coordinate system the options name", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeB, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };
        const seenLeftHanded = { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded };

        // Act
        const shape = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } }, options: seenLeftHanded });
        const design = await draw.drawAnyAsync({ entity: build, options: seenLeftHanded });

        // Assert
        expect([...surfacesOf(shape), ...surfacesOf(design)].map(uvsOf)).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1], [0, 0, -1, 0, -1, -1, 0, -1]]);
    });
});
