import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import type { Group, Object3D, Texture } from "three";
import { BatchedMesh, CompressedTexture, ImageLoader, Mesh, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Scene } from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { CACHE_CONFIG, Tag, standInImageLinkOf } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { LOOK_MATERIAL_PRESETS } from "@bitbybit-dev/core/lib/api/bitbybit/look-presets.constants";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker/lib";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { Context } from "../context";
import type { KTX2TextureLoader } from "../context-types";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";
import { testLook } from "../__mocks__/test-helpers";

const SIDE = 2;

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

interface TwinLoader {
    loader: KTX2TextureLoader;
    asked: string[];
}

const twinLoader = (failing: ReadonlySet<string> = new Set()): TwinLoader => {
    const asked: string[] = [];
    const loadAsync = (url: string): Promise<CompressedTexture> => {
        asked.push(url);
        return failing.has(url) ? Promise.reject(new Error("offline")) : Promise.resolve(new CompressedTexture([], SIDE, SIDE));
    };
    return { asked, loader: { loadAsync } };
};

const broken: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: { url: "https://example.com/broken.png" }, emissive: { url: "https://example.com/broken.png" } };
const options = (): Inputs.Draw.DrawOcctShapeOptions => ({ ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false });

const surfaceOf = (group: Object3D): Mesh => group.children.find((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2))!;

const materialOf = (group: Object3D): MeshPhysicalMaterial => (surfaceOf(group).material as MeshPhysicalMaterial[])[0]!;

const tidy = (values: ArrayLike<number> | undefined): number[] => Array.from(values ?? []).map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("drawing shapes whose looks draw images in three.js", () => {
    let draw: Draw;
    let drawHelper: DrawHelper;
    let workerCall: Mock;
    let context: Context;

    beforeEach(() => {
        context = new Context();
        context.scene = new Scene();
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        workerCall = vi.fn((_method: string, inputs: DrawnInputs) => Promise.resolve(inputs.shapes.map((_shape, index) => floorLaidFlat(inputs.unwraps?.[index]))));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    it("should lay images whose mapping is unwrap by the faces the worker lays flat, and ask for none otherwise", async () => {
        // Arrange
        const lookOf = (mode: "unwrap" | "box"): Models.OCCT.DesignBuiltAppearance => ({ maps: wood, mapping: { mode }, faces: [] });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("unwrap") }, options: options() });
        const plain = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("box") }, options: options() });

        // Assert
        expect(tidy(surfaceOf(drawn).geometry.getAttribute("uv")?.array)).toStrictEqual([1.5, 0, 2.5, 0, 2.5, 1, 1.5, 1]);
        expect(tidy(surfaceOf(plain).geometry.getAttribute("uv")?.array)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(workerCall.mock.calls.map(([, inputs]) => (inputs as DrawnInputs).unwraps)).toStrictEqual([[[{ id: "[null,null,null]" }]], undefined]);
    });

    it("should lay the images' coordinates on the faces and put each image in its slot, read without a flip", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } }, options: options() });

        // Assert
        const material = materialOf(drawn);
        const textures = [material.map, material.normalMap, material.roughnessMap, material.emissiveMap] as Texture[];
        expect(tidy(surfaceOf(drawn).geometry.getAttribute("uv")?.array)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(textures.map(texture => texture.flipY)).toStrictEqual([false, false, false, false]);
        expect(textures.map(texture => texture.colorSpace)).toStrictEqual([SRGBColorSpace, NoColorSpace, NoColorSpace, SRGBColorSpace]);
        expect(textures.map(texture => [texture.wrapS, texture.wrapT])).toStrictEqual(textures.map(() => [RepeatWrapping, RepeatWrapping]));
        expect([material.normalScale.x, material.normalScale.y]).toStrictEqual([0.5, -0.5]);
        expect([material.aoMap, material.metalnessMap]).toStrictEqual([material.roughnessMap, material.roughnessMap]);
        expect(material.aoMapIntensity).toBe(0.8);
        expect([material.color.getHexString(), material.metalness, material.roughness, material.emissive.getHexString()]).toStrictEqual(["ffffff", 1, 1, "ffffff"]);
    });

    it("should upload no coordinates and put no images on a shape whose looks draw none", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [] } }, options: options() });

        // Assert
        expect(surfaceOf(drawn).geometry.getAttribute("uv")).toBeUndefined();
        expect(materialOf(drawn).map).toBeNull();
    });

    it("should share one texture between the materials that draw the same image, and dispose it with the last of them", async () => {
        // Arrange
        const image = { size: [SIDE, SIDE] as Inputs.Base.Vector2, baseColor: { url: "https://example.com/oak.png", sha256: "bb" } };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps: image, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: { ...image, baseColor: { url: "https://example.com/oak.png", sha256: "BB" } }, faces: [] } }, options: options() });
        const texture = materialOf(red).map!;
        const disposed = vi.fn();
        texture.addEventListener("dispose", disposed);

        // Act
        materialOf(red).dispose();
        const afterFirst = disposed.mock.calls.length;
        materialOf(blue).dispose();

        // Assert
        expect(materialOf(blue).map).toBe(texture);
        expect(afterFirst).toBe(0);
        expect(disposed).toHaveBeenCalledTimes(1);
    });

    it("should let go of the material of the data-link image asked for longest ago once more such materials are kept than allowed, with its texture", async () => {
        // Arrange
        const drawLinked = async (text: string): Promise<MeshPhysicalMaterial> => {
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked(text), faces: [] } }, options: options() });
            drawn.removeFromParent();
            return materialOf(drawn);
        };
        const kept = await drawLinked("QUFBQQ==");
        const dropped = await drawLinked("QkJCQg==");
        const disposed = { kept: vi.fn(), dropped: vi.fn(), droppedTexture: vi.fn() };
        kept.addEventListener("dispose", disposed.kept);
        dropped.addEventListener("dispose", disposed.dropped);
        dropped.map!.addEventListener("dispose", disposed.droppedTexture);
        for (let filler = 2; filler < CACHE_CONFIG.MAX_DATA_LINK_MATERIALS; filler++) {
            drawHelper["materialCache"].getOrCreate(`filler:"data:image/png;base64,${filler}"`, () => new MeshPhysicalMaterial());
        }

        // Act
        await drawLinked("QUFBQQ==");
        await drawLinked("Q0NDQw==");

        // Assert
        expect([disposed.dropped.mock.calls.length, disposed.droppedTexture.mock.calls.length, disposed.kept.mock.calls.length]).toStrictEqual([1, 1, 0]);
        expect([...drawHelper["materialCache"]["materials"].values()].includes(dropped)).toBe(false);
    });

    it("should keep the materials of shapes still shown when more of them draw their own data link than the cache keeps, and let the oldest go once taken out of the scene", async () => {
        // Arrange
        const drawLinked = (at: number): Promise<Group> => draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked(`TEXT${at}`), faces: [] } }, options: options() });
        const disposed = vi.spyOn(MeshPhysicalMaterial.prototype, "dispose");
        const [first, second] = [await drawLinked(0), await drawLinked(1)];
        for (let at = 2; at <= CACHE_CONFIG.MAX_DATA_LINK_MATERIALS; at++) {
            await drawLinked(at);
        }
        const whileShown = disposed.mock.calls.length;

        // Act
        second.removeFromParent();
        await drawLinked(CACHE_CONFIG.MAX_DATA_LINK_MATERIALS + 1);

        // Assert
        expect(whileShown).toBe(0);
        expect(disposed.mock.contexts.map(material => [material === materialOf(first), material === materialOf(second)])).toStrictEqual([[false, true]]);
    });

    it("should forget the material of a data-link image the full material cache lets go of", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        drawHelper["materialCache"].clear();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked("QUFBQQ=="), faces: [] } }, options: options() });
        drawn.removeFromParent();
        const kept = drawHelper["materialCache"]["dataLinked"].size;
        for (let filler = drawHelper["materialCache"].size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            drawHelper["materialCache"].getOrCreate(`filler-${filler}`, () => new MeshPhysicalMaterial());
        }

        // Act
        drawHelper["getOrCreateMaterial"]("#eeeeee", 1, 0, () => new MeshPhysicalMaterial());
        await Promise.resolve();

        // Assert
        expect([kept, drawHelper["materialCache"]["dataLinked"].size]).toStrictEqual([1, 0]);
    });

    it("should draw an image that fails to load as the stand-in of each slot it is in, each slot with a texture of its own", async () => {
        // Arrange
        const loaded = new Map<string, HTMLImageElement>();
        const load = vi.spyOn(ImageLoader.prototype, "load").mockImplementation((url: string, onLoad?: (image: HTMLImageElement) => void, _onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): HTMLImageElement => {
            const image = document.createElement("img");
            loaded.set(url, image);
            queueMicrotask(() => url.startsWith("data:") ? onLoad?.(image) : onError?.(new Error("offline")));
            return image;
        });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: broken, faces: [] } }, options: options() });
        const material = materialOf(drawn);
        await vi.waitFor(() => expect(loaded.size).toBe(3));
        load.mockRestore();

        // Assert
        expect([material.map!.image, material.emissiveMap!.image]).toStrictEqual([loaded.get(standInImageLinkOf("baseColor")), loaded.get(standInImageLinkOf("emissive"))]);
        expect(material.map).not.toBe(material.emissiveMap);
    });

    it("should put a library image's KTX2 twin in each slot it fills once the loader has loaded it, and load other images from themselves", async () => {
        // Arrange
        const twins = twinLoader();
        context.ktx2Loader = twins.loader;

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { ...oak, emissive: { url: "https://example.com/oak-glow.png" } }, faces: [] } }, options: options() });

        // Assert
        const material = materialOf(drawn);
        await vi.waitFor(() => expect(material.map).toBeInstanceOf(CompressedTexture));
        const [color, orm] = [material.map!, material.roughnessMap!];
        expect(twins.asked).toStrictEqual([`${oakHome}/base-color.ktx2`, `${oakHome}/orm.ktx2`]);
        expect([material.aoMap, material.metalnessMap]).toStrictEqual([orm, orm]);
        expect(orm).toBeInstanceOf(CompressedTexture);
        expect([color.colorSpace, orm.colorSpace]).toStrictEqual([SRGBColorSpace, NoColorSpace]);
        expect([color.wrapS, color.wrapT, orm.wrapS, orm.wrapT]).toStrictEqual([RepeatWrapping, RepeatWrapping, RepeatWrapping, RepeatWrapping]);
        expect([color.flipY, orm.flipY]).toStrictEqual([false, false]);
        expect(material.emissiveMap).not.toBeInstanceOf(CompressedTexture);
    });

    it("should load a library image from itself when no KTX2 loader is given", async () => {
        // Arrange
        const asked: string[] = [];
        const load = vi.spyOn(ImageLoader.prototype, "load").mockImplementation((url: string): HTMLImageElement => {
            asked.push(url);
            return document.createElement("img");
        });

        // Act
        await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: oak, faces: [] } }, options: options() });
        load.mockRestore();

        // Assert
        expect(asked).toStrictEqual([`${oakHome}/base-color.jpg`, `${oakHome}/orm.jpg`]);
    });

    it("should read a library image from its JPEG when its twin fails to load, and draw the stand-in when that fails too", async () => {
        // Arrange
        const twins = twinLoader(new Set([`${oakHome}/base-color.ktx2`, `${oakHome}/orm.ktx2`]));
        context.ktx2Loader = twins.loader;
        const loaded = new Map<string, HTMLImageElement>();
        const load = vi.spyOn(ImageLoader.prototype, "load").mockImplementation((url: string, onLoad?: (image: HTMLImageElement) => void, _onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): HTMLImageElement => {
            const image = document.createElement("img");
            loaded.set(url, image);
            queueMicrotask(() => url === `${oakHome}/orm.jpg` ? onError?.(new Error("offline")) : onLoad?.(image));
            return image;
        });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: oak, faces: [] } }, options: options() });
        const material = materialOf(drawn);
        await vi.waitFor(() => expect(loaded.size).toBe(3));
        load.mockRestore();

        // Assert
        expect([material.map!.image, material.roughnessMap!.image]).toStrictEqual([loaded.get(`${oakHome}/base-color.jpg`), loaded.get(standInImageLinkOf("orm"))]);
        expect(material.map).not.toBeInstanceOf(CompressedTexture);
    });

    it("should put a twin that has loaded on a material made later at once, and dispose the twin with its texture", async () => {
        // Arrange
        context.ktx2Loader = twinLoader().loader;
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps: oak, faces: [] } }, options: options() });
        await vi.waitFor(() => expect(materialOf(red).map).toBeInstanceOf(CompressedTexture));
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: oak, faces: [] } }, options: options() });
        const twin = materialOf(red).map!;
        const disposed = vi.fn();
        twin.addEventListener("dispose", disposed);

        // Act
        const shared = materialOf(blue).map;
        drawHelper.dispose();

        // Assert
        expect(shared).toBe(twin);
        expect(disposed).toHaveBeenCalledTimes(1);
    });

    it("should leave a material disposed before the twin loaded on the texture it wore", async () => {
        // Arrange
        let arrive: (texture: CompressedTexture) => void = () => undefined;
        context.ktx2Loader = { loadAsync: (): Promise<CompressedTexture> => new Promise(resolve => {
            arrive = resolve;
        }) };
        const maps: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: oak.baseColor! };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps, faces: [] } }, options: options() });
        const worn = materialOf(red).map;
        materialOf(red).dispose();

        // Act
        arrive(new CompressedTexture([], SIDE, SIDE));

        // Assert
        await vi.waitFor(() => expect(materialOf(blue).map).toBeInstanceOf(CompressedTexture));
        expect(materialOf(red).map).toBe(worn);
    });

    it("should let go of a material's images once, however often the material is disposed", async () => {
        // Arrange
        const image = { size: [SIDE, SIDE] as Inputs.Base.Vector2, baseColor: { url: "https://example.com/oak.png" } };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps: image, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: image, faces: [] } }, options: options() });
        const texture = materialOf(red).map!;
        const disposed = vi.fn();
        texture.addEventListener("dispose", disposed);

        // Act
        materialOf(red).dispose();
        materialOf(red).dispose();

        // Assert
        expect(disposed).not.toHaveBeenCalled();
        expect(materialOf(blue).map).toBe(texture);
    });

    it("should draw the parts of a design build that differ only in where their images lie in one batch, each with its own coordinates", async () => {
        // Arrange
        const partOf = (id: string, maps: Models.OCCT.DesignBuiltMaps): Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> => ({ id, itemKey: `${id}-item`, buildKey: `${id}-build`, name: id, body: id, shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps, mapping: { mode: "box" }, faces: [] } });
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [partOf("deck", wood), partOf("rail", { ...wood, size: [SIDE / 2, SIDE] })], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const batches = drawn.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh);
        expect(batches.map(batch => batch.instanceCount)).toStrictEqual([2]);
        expect(tidy(batches[0]!.geometry.getAttribute("uv")?.array).slice(0, 16)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1, 0, 0, 2, 0, 2, -1, 0, -1]);
    });

    it("should lay coordinates on the faces of a design build's textured part, in its batch", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const batch = drawn.children.find((child): child is BatchedMesh => child instanceof BatchedMesh)!;
        expect(tidy(batch.geometry.getAttribute("uv")?.array).slice(0, 8)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect((batch.material as MeshPhysicalMaterial).map?.flipY).toBe(false);
    });

    it("should lay the images of a shape and of a design build's batch for the coordinate system the options name", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeB, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };
        const seenLeftHanded = { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded };

        // Act
        const shape = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } }, options: seenLeftHanded });
        const design = await draw.drawAnyAsync({ entity: build, options: seenLeftHanded });

        // Assert
        const batch = design.children.find((child): child is BatchedMesh => child instanceof BatchedMesh)!;
        expect(tidy(surfaceOf(shape).geometry.getAttribute("uv")?.array)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
        expect(tidy(batch.geometry.getAttribute("uv")?.array).slice(0, 8)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
    });

    it("should dispose the textures it holds with the helper", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, faces: [] } }, options: options() });
        const disposed = vi.fn();
        materialOf(drawn).map!.addEventListener("dispose", disposed);

        // Act
        drawHelper.dispose();

        // Assert
        expect(disposed).toHaveBeenCalledTimes(1);
    });
});
