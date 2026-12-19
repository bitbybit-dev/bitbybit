import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as pc from "playcanvas";
import { CACHE_CONFIG, Tag } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";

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

const shapeA: Inputs.OCCT.TopoDSShapePointer = { hash: 101, type: "occ-shape" };
const shapeB: Inputs.OCCT.TopoDSShapePointer = { hash: 102, type: "occ-shape" };

const wood: Models.OCCT.DesignBuiltMaps = {
    size: [SIDE, SIDE],
    baseColor: { url: "https://example.com/wood.png", sha256: "aa" },
    normal: { url: "https://example.com/wood-normal.png", strength: 0.5 },
    orm: { url: "https://example.com/wood-orm.png", strength: 0.8 },
    emissive: { url: "https://example.com/wood-glow.png" },
};

const options = (): Inputs.Draw.DrawOcctShapeOptions => ({ ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false });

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

describe("drawing shapes whose looks draw images in PlayCanvas", () => {
    let app: pc.AppBase;
    let draw: Draw;
    let drawHelper: DrawHelper;

    beforeEach(() => {
        const canvas = document.createElement("canvas");
        const device = new pc.NullGraphicsDevice(canvas);
        app = new pc.AppBase(canvas);
        const appOptions = new pc.AppOptions();
        appOptions.graphicsDevice = device;
        appOptions.componentSystems = [pc.RenderComponentSystem];
        app.init(appOptions);
        const context = new Context();
        context.app = app;
        context.scene = app.root;
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context));
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        app.destroy();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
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
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: { ...image, baseColor: { url: "https://cdn.example.com/oak.png", sha256: "bb" } }, faces: [] } }, options: options() });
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
        for (let filler = materialCache.size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            materialCache.set(`filler-${filler}`, new pc.StandardMaterial());
        }

        // Act
        await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#123456", faces: [] } }, options: options() });

        // Assert
        expect(destroyed).toHaveBeenCalledTimes(1);
        expect(uvsOf(surfacesOf(drawn)[0]!).length).toBe(4 * UV_SIZE);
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
