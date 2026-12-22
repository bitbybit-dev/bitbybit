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
import { testLook } from "../__mocks__/test-helpers";

const SIDE = 2;
const LIFT = 0.001;

const floorBuffers = (analysisValues?: number[]): Inputs.OCCT.DecomposedMeshBuffersDto => {
    const face = new Inputs.OCCT.DecomposedFaceDto();
    face.faceIndex = 0;
    if (analysisValues !== undefined) {
        face.analysisValues = analysisValues;
    }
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

const logoImage: Models.OCCT.DesignBuiltImage = { url: "https://example.com/logo.png", sha256: "cd34" };

const logo = (more: Partial<Models.OCCT.DesignBuiltDecal> = {}): Models.OCCT.DesignBuiltDecal => ({
    id: "logo",
    image: logoImage,
    faces: [0],
    frame: { origin: [1, 1, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
    size: [1, 1],
    ...more,
});

const lettered = (): Models.OCCT.DesignBuiltDecal => ({
    id: "lettered",
    text: { text: "Oak", color: "#000000", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 32 },
    faces: [0],
    frame: { origin: [1, 1, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
    size: [1, 1],
});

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

const lookedEntityOf = (root: pc.Entity): pc.Entity & { faceRanges?: unknown } => {
    let found: pc.Entity | undefined;
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render && found === undefined) {
            found = node;
        }
    });
    return found!;
};

const tidy = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const cornersOf = (instance: pc.MeshInstance): number[][] => {
    const positions: number[] = [];
    const uvs: number[] = [];
    instance.mesh!.getPositions(positions);
    instance.mesh!.getUvs(0, uvs);
    const corners = Array.from({ length: positions.length / 3 }, (_, at) => [positions[at * 3]!, positions[at * 3 + 1]!, positions[at * 3 + 2]!, uvs[at * 2]!, uvs[at * 2 + 1]!].map(tidy));
    const unique = [...new Map(corners.map(corner => [corner.join(","), corner])).values()];
    return unique.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
};

describe("drawing the decals of shapes in PlayCanvas", () => {
    let app: pc.AppBase;
    let draw: Draw;
    let drawHelper: DrawHelper;
    let occtWorkerManager: OCCTWorkerManager;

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
        occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        app.destroy();
        vi.restoreAllMocks();
    });

    it("should draw a decal as a mesh instance after the looks, lifted off the face, its image the clamped diffuse map whose alpha is the opacity, blended in front of the faces", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [], decals: [logo()] } }, options: options() });

        // Assert
        const [look, decal, ...rest] = surfacesOf(drawn);
        const material = decal!.material as pc.StandardMaterial;
        const texture = material.diffuseMap!;
        expect(rest).toStrictEqual([]);
        expect((look!.material as pc.StandardMaterial).diffuseMap).toBeNull();
        expect(cornersOf(decal!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
        expect([texture.name, texture.flipY, texture.srgb, texture.addressU, texture.addressV]).toStrictEqual([logoImage.url, false, true, pc.ADDRESS_CLAMP_TO_EDGE, pc.ADDRESS_CLAMP_TO_EDGE]);
        expect([material.opacityMap, material.opacityMapChannel]).toStrictEqual([texture, "a"]);
        expect([material.diffuse.toString(false), material.useMetalness, material.metalness, material.gloss]).toStrictEqual(["#ffffff", true, 0, 0.5]);
        expect([material.opacity, material.blendType, material.depthWrite, material.depthBias, material.slopeDepthBias]).toStrictEqual([1, pc.BLEND_NORMAL, false, -1, -1]);
    });

    it("should draw a decal's text as the PNG it is drawn into, on a shape and on a design build's part, laid as an image decal is laid", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeB, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { faces: [], decals: [lettered()] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const [, onShape] = surfacesOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [lettered()] } }, options: options() }));
        const [, onPart] = surfacesOf(await draw.drawAnyAsync({ entity: build, options: options() }));

        // Assert
        const names = [onShape, onPart].map(instance => (instance!.material as pc.StandardMaterial).diffuseMap!.name);
        expect(names.every(name => name.startsWith("data:image/png;base64,"))).toBe(true);
        expect(names[1]).toBe(names[0]);
        expect(cornersOf(onShape!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
    });

    it("should keep where each face's triangles are for the decals too, so a pick on a decal finds the face under it", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: options() });

        // Assert
        expect(lookedEntityOf(drawn).faceRanges).toStrictEqual([[{ face: 0, start: 0, count: 6 }], [{ face: 0, start: 0, count: 6 }]]);
    });

    it("should fade a decal by its opacity times the faces' opacity and keep it in front of the faces when edges push them back", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo({ opacity: 0.5 })] } }, options: { ...options(), faceOpacity: 0.5, drawEdges: true } });

        // Assert
        const [look, decal] = surfacesOf(drawn).map(instance => instance.material as pc.StandardMaterial);
        expect([decal!.opacity, decal!.depthBias, decal!.slopeDepthBias]).toStrictEqual([0.25, 1, 1]);
        expect(look!.depthBias).toBe(2);
    });

    it("should lay a decal's image for a left-handed scene when the options name one", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded } });

        // Assert
        expect(cornersOf(surfacesOf(drawn)[1]!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 0], [0.5, 1.5, LIFT, 0, 1], [1.5, 0.5, LIFT, 1, 0], [1.5, 1.5, LIFT, 1, 1]]);
    });

    it("should share one texture between decals of the same image, apart from the repeating one a look draws it with, and destroy each with the helper", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: logoImage }, faces: [], decals: [logo(), logo({ id: "faded", opacity: 0.5 })] } }, options: options() });
        const [look, solid, faded] = surfacesOf(drawn).map(instance => instance.material as pc.StandardMaterial);
        const decalTexture = solid!.diffuseMap!;
        const lookTexture = look!.diffuseMap!;
        const destroyed = [vi.spyOn(decalTexture, "destroy"), vi.spyOn(lookTexture, "destroy")];

        // Act
        drawHelper.dispose();

        // Assert
        expect([faded!.diffuseMap, faded === solid, lookTexture === decalTexture, lookTexture.addressU]).toStrictEqual([decalTexture, false, false, pc.ADDRESS_REPEAT]);
        expect(destroyed.map(spy => spy.mock.calls.length)).toStrictEqual([1, 1]);
    });

    it("should let go of a decal's image when the cache evicts its material, destroying a texture no other material uses", async () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const materialCache = drawHelper["materialCache"];
        materialCache.clear();
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: options() });
        const destroyed = vi.spyOn(surfacesOf(drawn)[1]!.material as pc.StandardMaterial, "destroy");
        const texture = (surfacesOf(drawn)[1]!.material as pc.StandardMaterial).diffuseMap!;
        const textureDestroyed = vi.spyOn(texture, "destroy");
        drawn.remove();
        for (let filler = materialCache.size; filler < CACHE_CONFIG.MAX_MATERIALS; filler++) {
            materialCache.getOrCreate(`filler-${filler}`, () => new pc.StandardMaterial());
        }

        // Act
        await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#123456", faces: [] } }, options: options() });
        await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#654321", faces: [] } }, options: options() });

        // Assert
        expect([destroyed.mock.calls.length, textureDestroyed.mock.calls.length]).toStrictEqual([1, 1]);
    });

    it("should draw no decal that covers nothing", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo({ faces: [7] })] } }, options: options() });

        // Assert
        expect([surfacesOf(drawn).length, lookedEntityOf(drawn).faceRanges]).toStrictEqual([1, [[{ face: 0, start: 0, count: 6 }]]]);
    });

    it("should draw no decal on a shape drawn with its surface analysed", async () => {
        // Arrange
        const analysedCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers([1, 2, 3, 4]))));
        occtWorkerManager.genericCallToWorkerPromise = analysedCall;

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { faces: [], decals: [logo()] } }, options: options() });

        // Assert
        const surfaces = surfacesOf(drawn);
        expect([surfaces.length, (surfaces[0]!.material as pc.StandardMaterial).diffuseVertexColor]).toStrictEqual([1, true]);
    });

    it("should draw a design build's decals under its instances", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { faces: [], decals: [logo()] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const surfaces = surfacesOf(drawn);
        expect(surfaces.map(instance => instance.instancingCount)).toStrictEqual([1, 1]);
        expect((surfaces[1]!.material as pc.StandardMaterial).opacityMapChannel).toBe("a");
    });
});
