import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { CACHE_CONFIG, Tag, standInImageLinkOf } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { LOOK_MATERIAL_PRESETS } from "@bitbybit-dev/core/lib/api/bitbybit/look-presets.constants";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { BabylonNode } from "./babylon/node";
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
    normal: { url: `${oakHome}/normal.jpg`, sha256: LOOK_MATERIAL_PRESETS.oak.sha256.normal },
};
const broken: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: { url: "https://example.com/broken.png" }, emissive: { url: "https://example.com/broken.png" } };
const options = (): Inputs.Draw.DrawOcctShapeOptions => ({ ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false });

const surfaceOf = (drawn: BABYLON.Mesh): BABYLON.Mesh => drawn.getChildMeshes(true).find((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh)!;

type Appearance = Models.OCCT.DesignBuiltAppearance;

const partOf = (id: string, appearance: Appearance): Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> => ({ id, itemKey: `${id}-item`, buildKey: `${id}-build`, name: id, body: id, shape: shapeA, shapeHash: "one-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance });
const buildOf = (looks: Appearance[]): Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> => ({ parts: looks.map((look, at) => partOf(`part-${at}`, look)), report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" });
const colored = (at: number): Appearance => ({ color: `#${at.toString(16).padStart(6, "0")}`, faces: [] });
const lettered = (at: number): Appearance => ({ maps: linked(`TEXT${at}`), faces: [] });

const tidy = (values: ArrayLike<number> | null): number[] => Array.from(values ?? []).map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("drawing shapes whose looks draw images in BabylonJS", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let draw: Draw;
    let drawHelper: DrawHelper;
    let workerCall: Mock;

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        const context = new Context();
        context.scene = scene;
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, new BabylonNode(context, drawHelper), new Tag(context), context, testLook());
        workerCall = vi.fn((_method: string, inputs: DrawnInputs) => Promise.resolve(inputs.shapes.map((_shape, index) => floorLaidFlat(inputs.unwraps?.[index]))));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
    });

    it("should lay images whose mapping is unwrap by the faces the worker lays flat, turned for a left-handed scene, and ask for none otherwise", async () => {
        // Arrange
        const lookOf = (mode: "unwrap" | "box"): Models.OCCT.DesignBuiltAppearance => ({ maps: wood, mapping: { mode }, faces: [] });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("unwrap") }, options: options() });
        const plain = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: lookOf("box") }, options: options() });

        // Assert
        expect(tidy(surfaceOf(drawn).getVerticesData(BABYLON.VertexBuffer.UVKind))).toStrictEqual([1, 0, 0, 0, 0, 1, 1, 1]);
        expect(tidy(surfaceOf(plain).getVerticesData(BABYLON.VertexBuffer.UVKind))).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
        expect(workerCall.mock.calls.map(([, inputs]) => (inputs as DrawnInputs).unwraps)).toStrictEqual([[[{ id: "[null,null,null]" }]], undefined]);
    });

    it("should lay the images' coordinates as a left-handed scene shows the faces and put each image in its slot, read without a flip", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } }, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        const material = surface.material as BABYLON.PBRMetallicRoughnessMaterial;
        const [base, normal, orm, glow] = [material.baseTexture, material.normalTexture, material.metallicRoughnessTexture, material.emissiveTexture] as BABYLON.Texture[];
        expect(tidy(surface.getVerticesData(BABYLON.VertexBuffer.UVKind))).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
        expect([base!.url, normal!.url, orm!.url, glow!.url]).toStrictEqual([wood.baseColor!.url, wood.normal!.url, wood.orm!.url, wood.emissive!.url]);
        expect([base!.invertY, normal!.invertY, orm!.invertY, glow!.invertY]).toStrictEqual([false, false, false, false]);
        expect([base!.gammaSpace, normal!.gammaSpace, orm!.gammaSpace, glow!.gammaSpace]).toStrictEqual([true, false, false, true]);
        expect(normal!.level).toBe(0.5);
        expect([material.invertNormalMapX, material.invertNormalMapY]).toStrictEqual([true, false]);
        expect(material.occlusionTexture).toBe(orm);
        expect(material.occlusionStrength).toBe(0.8);
        expect([material.baseColor.toHexString(), material.metallic, material.roughness, material.emissiveColor.toHexString()]).toStrictEqual(["#FFFFFF", 1, 1, "#FFFFFF"]);
    });

    it("should upload no coordinates and put no images on a shape whose looks draw none", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [] } }, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        expect(surface.getVerticesData(BABYLON.VertexBuffer.UVKind)).toBeNull();
        expect((surface.material as BABYLON.PBRMetallicRoughnessMaterial).baseTexture).toBeNull();
    });

    it("should share one texture between the materials that draw the same image, and dispose it with the last of them", async () => {
        // Arrange
        const image = { size: [SIDE, SIDE] as Inputs.Base.Vector2, baseColor: { url: "https://example.com/oak.png", sha256: "bb" } };
        const red = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", maps: image, faces: [] } }, options: options() });
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: { ...image, baseColor: { url: "https://example.com/oak.png", sha256: "BB" } }, faces: [] } }, options: options() });
        const [redMaterial, blueMaterial] = [surfaceOf(red).material!, surfaceOf(blue).material!] as BABYLON.PBRMetallicRoughnessMaterial[];
        const texture = redMaterial!.baseTexture!;

        // Act
        redMaterial!.dispose();
        const afterFirst = scene.textures.includes(texture);
        blueMaterial!.dispose();

        // Assert
        expect(blueMaterial!.baseTexture).toBe(texture);
        expect(afterFirst).toBe(true);
        expect(scene.textures.includes(texture)).toBe(false);
    });

    it("should let go of the material of the data-link image asked for longest ago once more such materials are kept than allowed, with its texture", async () => {
        // Arrange
        const drawLinked = async (text: string): Promise<BABYLON.PBRMetallicRoughnessMaterial> => {
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked(text), faces: [] } }, options: options() });
            const material = surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial;
            drawn.dispose();
            return material;
        };
        const kept = await drawLinked("QUFBQQ==");
        const dropped = await drawLinked("QkJCQg==");
        const droppedTexture = dropped.baseTexture!;
        for (let filler = 2; filler < CACHE_CONFIG.MAX_DATA_LINK_MATERIALS; filler++) {
            drawHelper["materialCache"].getOrCreate(`filler:"data:image/png;base64,${filler}"`, () => new BABYLON.PBRMetallicRoughnessMaterial(`filler-${filler}`, scene));
        }

        // Act
        await drawLinked("QUFBQQ==");
        await drawLinked("Q0NDQw==");

        // Assert
        expect(scene.materials.includes(dropped)).toBe(false);
        expect(scene.textures.includes(droppedTexture)).toBe(false);
        expect(scene.materials.includes(kept)).toBe(true);
        expect(scene.textures.includes(kept.baseTexture!)).toBe(true);
    });

    it.each([
        ["data-link images", lettered, CACHE_CONFIG.MAX_DATA_LINK_MATERIALS + 1],
        ["colors", colored, CACHE_CONFIG.MAX_MATERIALS + 1],
    ])("should keep the material of every part drawn when more of them wear their own %s than the cache keeps", async (_name, look, count) => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: buildOf(Array.from({ length: count }, (_, at) => look(at))), options: options() });

        // Assert
        const worn = new Set(drawn.getChildMeshes(false).map(surface => surface.material));
        expect(worn.size).toBe(count);
        expect([...worn].filter(material => !scene.materials.includes(material!))).toStrictEqual([]);
    });

    it("should keep the materials of a shape still shown and of a part a rebuild keeps while the text drawn on another part changes more often than the cache keeps", async () => {
        // Arrange
        const shape = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { maps: linked("SHAPE"), faces: [] } }, options: options() });
        const shapeMaterial = surfaceOf(shape).material as BABYLON.PBRMetallicRoughnessMaterial;
        let design = await draw.drawAnyAsync({ entity: buildOf([{ maps: linked("KEPT"), faces: [] }, lettered(0)]), options: options() });
        const keptMaterial = surfaceOf(design).material as BABYLON.PBRMetallicRoughnessMaterial;

        // Act
        for (let edit = 1; edit <= CACHE_CONFIG.MAX_DATA_LINK_MATERIALS + 1; edit++) {
            design = await draw.drawAnyAsync({ entity: buildOf([{ maps: linked("KEPT"), faces: [] }, lettered(edit)]), options: options(), babylonMesh: design });
        }

        // Assert
        expect(surfaceOf(design).material === keptMaterial).toBe(true);
        expect([shapeMaterial, keptMaterial].map(material => [scene.materials.includes(material), scene.textures.includes(material.baseTexture!)])).toStrictEqual([[true, true], [true, true]]);
        expect(scene.materials.length).toBe(CACHE_CONFIG.MAX_DATA_LINK_MATERIALS);
    });

    it("should forget the material of a data-link image once it is disposed elsewhere, so it holds no place among the kept ones", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: linked("QUFBQQ=="), faces: [] } }, options: options() });
        const material = surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial;
        const kept = drawHelper["materialCache"]["dataLinked"].size;

        // Act
        material.dispose();

        // Assert
        expect([kept, drawHelper["materialCache"]["dataLinked"].size]).toStrictEqual([1, 0]);
    });

    it("should draw an image that fails to load as the stand-in of each slot it is in, each slot with a texture of its own", async () => {
        // Arrange
        const create = engine.createTexture.bind(engine);
        vi.spyOn(engine, "createTexture").mockImplementation((...args: Parameters<BABYLON.NullEngine["createTexture"]>) => {
            const made = create(...args);
            if (args[0] === broken.baseColor!.url) {
                const onError = args[6];
                made.isReady = false;
                queueMicrotask(() => {
                    made.onErrorObservable.notifyObservers({ message: "offline" });
                    onError?.("offline", undefined);
                });
            }
            return made;
        });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: broken, faces: [] } }, options: options() });
        const material = surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial;
        const textures = [material.baseTexture as BABYLON.Texture, material.emissiveTexture as BABYLON.Texture];

        // Assert
        await vi.waitFor(() => expect(textures.map(texture => texture.url)).toStrictEqual([standInImageLinkOf("baseColor"), standInImageLinkOf("emissive")]));
        expect(textures[0]).not.toBe(textures[1]);
    });

    it("should load an image of the texture library from its KTX2 twin, and another image from itself", async () => {
        // Act
        const orm = { url: "https://example.com/oak-orm.png" };
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { ...oak, orm }, faces: [] } }, options: options() });

        // Assert
        const material = surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial;
        const textures = [material.baseTexture, material.normalTexture, material.metallicRoughnessTexture] as BABYLON.Texture[];
        expect(textures.map(texture => texture.url)).toStrictEqual([`${oakHome}/base-color.ktx2`, `${oakHome}/normal.ktx2`, orm.url]);
    });

    it("should fall back from a twin that fails to load to its image, and from an image that fails too to the stand-in", async () => {
        // Arrange
        const failing = new Set([`${oakHome}/base-color.ktx2`, `${oakHome}/normal.ktx2`, `${oakHome}/normal.jpg`]);
        const create = engine.createTexture.bind(engine);
        vi.spyOn(engine, "createTexture").mockImplementation((...args: Parameters<BABYLON.NullEngine["createTexture"]>) => {
            const made = create(...args);
            if (args[0] !== null && failing.has(args[0])) {
                const onError = args[6];
                made.isReady = false;
                queueMicrotask(() => {
                    made.onErrorObservable.notifyObservers({ message: "offline" });
                    onError?.("offline", undefined);
                });
            }
            return made;
        });

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: oak, faces: [] } }, options: options() });

        // Assert
        const material = surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial;
        const textures = [material.baseTexture, material.normalTexture] as BABYLON.Texture[];
        await vi.waitFor(() => expect(textures.map(texture => texture.url)).toStrictEqual([`${oakHome}/base-color.jpg`, standInImageLinkOf("normal")]));
    });

    it("should move a texture whose image fails to the next source only while it is in use, though another texture reads the same image", async () => {
        // Arrange
        const pending: BABYLON.InternalTexture[] = [];
        const create = engine.createTexture.bind(engine);
        vi.spyOn(engine, "createTexture").mockImplementation((...args: Parameters<BABYLON.NullEngine["createTexture"]>) => {
            const made = create(...args);
            if (args[0] === `${oakHome}/normal.ktx2`) {
                made.isReady = false;
                pending.push(made);
            }
            return made;
        });
        const bumpy = (strength: number): Models.OCCT.DesignBuiltAppearance => ({ maps: { size: [SIDE, SIDE], normal: { ...oak.normal!, strength } }, faces: [] });
        const soft = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: bumpy(0.5) }, options: options() });
        const hard = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: bumpy(2) }, options: options() });
        const normalOf = (drawn: BABYLON.Mesh): BABYLON.Texture => (surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial).normalTexture as BABYLON.Texture;
        const [softNormal, hardNormal] = [normalOf(soft), normalOf(hard)];
        surfaceOf(soft).material!.dispose();

        // Act
        pending.forEach(texture => texture.onErrorObservable.notifyObservers({ message: "offline" }));

        // Assert
        await vi.waitFor(() => expect(hardNormal.url).toBe(`${oakHome}/normal.jpg`));
        expect(pending).toHaveLength(1);
        expect(softNormal.url).toBe(`${oakHome}/normal.ktx2`);
    });

    it("should give the same normal image a texture of its own for each strength", async () => {
        // Arrange
        const bumpy = (strength: number): Models.OCCT.DesignBuiltAppearance => ({ maps: { size: [SIDE, SIDE], normal: { url: "https://example.com/n.png", strength } }, faces: [] });

        // Act
        const soft = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: bumpy(0.5) }, options: options() });
        const hard = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: bumpy(2) }, options: options() });

        // Assert
        const [softNormal, hardNormal] = [soft, hard].map(drawn => (surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial).normalTexture!);
        expect(softNormal).not.toBe(hardNormal);
        expect([softNormal!.level, hardNormal!.level]).toStrictEqual([0.5, 2]);
    });

    it("should lay the images and read a normal map for the scene's handedness, with a material for each handedness", async () => {
        // Arrange
        const bumpy: Models.OCCT.DesignBuiltAppearance = { maps: { size: [SIDE, SIDE], normal: { url: "https://example.com/n.png" } }, faces: [] };
        const left = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: bumpy }, options: options() });
        scene.useRightHandedSystem = true;

        // Act
        const right = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: bumpy }, options: options() });

        // Assert
        const [leftMaterial, rightMaterial] = [left, right].map(drawn => surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial);
        expect([leftMaterial!.invertNormalMapX, leftMaterial!.invertNormalMapY]).toStrictEqual([true, false]);
        expect([rightMaterial!.invertNormalMapX, rightMaterial!.invertNormalMapY]).toStrictEqual([false, true]);
        expect(rightMaterial).not.toBe(leftMaterial);
        expect([left, right].map(drawn => tidy(surfaceOf(drawn).getVerticesData(BABYLON.VertexBuffer.UVKind)))).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1], [0, 0, 1, 0, 1, -1, 0, -1]]);
    });

    it("should lay the images for the coordinate system the options name, reading the normal map for the scene's", async () => {
        // Arrange
        const bumpy: Models.OCCT.DesignBuiltAppearance = { maps: { size: [SIDE, SIDE], normal: { url: "https://example.com/n.png" } }, faces: [] };
        const seenRightHanded = { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.rightHanded };
        const mirrored = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: bumpy }, options: seenRightHanded });
        scene.useRightHandedSystem = true;

        // Act
        const seenLeftHanded = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: bumpy }, options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded } });

        // Assert
        const material = surfaceOf(mirrored).material as BABYLON.PBRMetallicRoughnessMaterial;
        expect([mirrored, seenLeftHanded].map(drawn => tidy(surfaceOf(drawn).getVerticesData(BABYLON.VertexBuffer.UVKind)))).toStrictEqual([[0, 0, 1, 0, 1, -1, 0, -1], [0, 0, -1, 0, -1, -1, 0, -1]]);
        expect([material.invertNormalMapX, material.invertNormalMapY]).toStrictEqual([true, false]);
    });

    it("should lay a design build's images for the coordinate system the options name, and lay them again when it changes", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };
        const textured = (drawn: BABYLON.Mesh): number[][] => drawn.getChildMeshes(false).filter((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && child.getVerticesData(BABYLON.VertexBuffer.UVKind) !== null).map(surface => tidy(surface.getVerticesData(BABYLON.VertexBuffer.UVKind)));
        const first = await draw.drawAnyAsync({ entity: build, options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.rightHanded } });
        const seenRightHanded = textured(first);

        // Act
        const again = await draw.drawAnyAsync({ entity: build, options: options(), babylonMesh: first });

        // Assert
        expect(seenRightHanded).toStrictEqual([[0, 0, 1, 0, 1, -1, 0, -1]]);
        expect(textured(again)).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1]]);
    });

    it("should lay coordinates on the faces of a design build's textured part", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const surfaces = drawn.getChildMeshes(false).filter((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && child.getVerticesData(BABYLON.VertexBuffer.UVKind) !== null);
        expect(surfaces.map(surface => tidy(surface.getVerticesData(BABYLON.VertexBuffer.UVKind)))).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1]]);
    });

    it("should lay a placed part's images on its own faces, the same at every placement and after the placements move and turn", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } };
        const placed = (worlds: Inputs.Base.TransformMatrix[]): Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> => ({
            parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y",
            components: worlds.map((world, index): Models.OCCT.DesignBuiltComponent => ({ path: `deck/${index}`, name: `deck ${index}`, part: "deck", matrix: world, world, properties: {} })),
        });
        const textured = (drawn: BABYLON.Mesh): BABYLON.Mesh[] => drawn.getChildMeshes(false).filter((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && child.getVerticesData(BABYLON.VertexBuffer.UVKind) !== null);
        const movedAlongX: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1];
        const turnedAboutZ: Inputs.Base.TransformMatrix = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 30, 0, 1];
        const drawn = await draw.drawAnyAsync({ entity: placed([movedAlongX, turnedAboutZ]), options: options() });
        const first = textured(drawn).map(surface => tidy(surface.getVerticesData(BABYLON.VertexBuffer.UVKind)));

        // Act
        const moved = await draw.drawAnyAsync({ entity: placed([turnedAboutZ, movedAlongX]), options: options(), babylonMesh: drawn });

        // Assert
        const surfaces = textured(moved);
        expect(first).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1]]);
        expect(surfaces.map(surface => tidy(surface.getVerticesData(BABYLON.VertexBuffer.UVKind)))).toStrictEqual(first);
        expect(surfaces.map(surface => surface.thinInstanceCount)).toStrictEqual([2]);
    });

    it("should dispose the textures it holds with the helper", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: wood, faces: [] } }, options: options() });
        const texture = (surfaceOf(drawn).material as BABYLON.PBRMetallicRoughnessMaterial).baseTexture!;

        // Act
        drawHelper.dispose();

        // Assert
        expect(scene.textures.includes(texture)).toBe(false);
    });
});
