import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { Tag } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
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
const LIFT = 0.001;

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

const surfaceOf = (drawn: BABYLON.Mesh): BABYLON.Mesh => drawn.getChildMeshes(false).find((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && child.getTotalIndices() > 0)!;

const materialsOf = (surface: BABYLON.Mesh): BABYLON.PBRMetallicRoughnessMaterial[] => {
    const material = surface.material!;
    return (material instanceof BABYLON.MultiMaterial ? material.subMaterials : [material]) as BABYLON.PBRMetallicRoughnessMaterial[];
};

const tidy = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const cornersOf = (surface: BABYLON.Mesh, subMesh: BABYLON.SubMesh): number[][] => {
    const positions = surface.getVerticesData(BABYLON.VertexBuffer.PositionKind)!;
    const uvs = surface.getVerticesData(BABYLON.VertexBuffer.UVKind)!;
    const corners = Array.from({ length: subMesh.verticesCount }, (_, offset) => {
        const at = subMesh.verticesStart + offset;
        return [positions[at * 3]!, positions[at * 3 + 1]!, positions[at * 3 + 2]!, uvs[at * 2]!, uvs[at * 2 + 1]!].map(tidy);
    });
    const unique = [...new Map(corners.map(corner => [corner.join(","), corner])).values()];
    return unique.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
};

describe("drawing the decals of shapes in BabylonJS", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let draw: Draw;

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        const context = new Context();
        context.scene = scene;
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        const drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, new BabylonNode(context, drawHelper), new Tag(context), context, testLook());
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
    });

    it("should draw a decal as a sub-mesh after the looks, lifted off the face and laid for the left-handed scene, its image clamped and read with its alpha, blended over the faces by its alpha rather than added to them", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [], decals: [logo()] } }, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        const [look, decal, ...rest] = materialsOf(surface);
        const texture = decal!.baseTexture as BABYLON.Texture;
        expect(rest).toStrictEqual([]);
        expect(look!.baseTexture).toBeNull();
        expect(surface.subMeshes.map(subMesh => subMesh.materialIndex)).toStrictEqual([0, 1]);
        expect(cornersOf(surface, surface.subMeshes[1]!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 0], [0.5, 1.5, LIFT, 0, 1], [1.5, 0.5, LIFT, 1, 0], [1.5, 1.5, LIFT, 1, 1]]);
        expect([texture.url, texture.invertY, texture.gammaSpace, texture.hasAlpha, texture.wrapU, texture.wrapV]).toStrictEqual([logoImage.url, false, true, true, BABYLON.Texture.CLAMP_ADDRESSMODE, BABYLON.Texture.CLAMP_ADDRESSMODE]);
        expect([decal!.baseColor.toHexString(), decal!.metallic, decal!.roughness]).toStrictEqual(["#FFFFFF", 0, 0.5]);
        expect([decal!.alpha, decal!.transparencyMode, decal!.alphaMode, decal!.backFaceCulling, decal!.zOffset]).toStrictEqual([1, BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND, BABYLON.Constants.ALPHA_COMBINE, true, -1]);
    });

    it("should draw a decal's text as the PNG it is drawn into, on a shape and on a design build's part, laid as an image decal is laid", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeB, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { faces: [], decals: [lettered()] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const shape = surfaceOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [lettered()] } }, options: options() }));
        const parts = surfaceOf(await draw.drawAnyAsync({ entity: build, options: options() }));

        // Assert
        const urls = [shape, parts].map(surface => (materialsOf(surface)[1]!.baseTexture as BABYLON.Texture).url);
        expect(urls.every(url => url?.startsWith("data:image/png;base64,"))).toBe(true);
        expect(urls[1]).toBe(urls[0]);
        expect(cornersOf(shape, shape.subMeshes[1]!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 0], [0.5, 1.5, LIFT, 0, 1], [1.5, 0.5, LIFT, 1, 0], [1.5, 1.5, LIFT, 1, 1]]);
    });

    it("should wind a decal's triangles as the faces are wound, reversed for the engine", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        const positions = surface.getVerticesData(BABYLON.VertexBuffer.PositionKind)!;
        const indices = surface.getIndices()!;
        const facings = surface.subMeshes.map(subMesh => {
            const [a, b, c] = [indices[subMesh.indexStart]!, indices[subMesh.indexStart + 1]!, indices[subMesh.indexStart + 2]!];
            return Math.sign((positions[b * 3]! - positions[a * 3]!) * (positions[c * 3 + 1]! - positions[a * 3 + 1]!) - (positions[b * 3 + 1]! - positions[a * 3 + 1]!) * (positions[c * 3]! - positions[a * 3]!));
        });
        expect(facings).toStrictEqual([-1, -1]);
    });

    it("should keep where each face's triangles are for the decals too, so a pick on a decal finds the face under it", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: options() });

        // Assert
        expect(surfaceOf(drawn).metadata.faceRanges).toStrictEqual([{ face: 0, start: 0, count: 6 }, { face: 0, start: 6, count: 6 }]);
    });

    it("should fade a decal by its opacity times the faces' opacity and keep it in front of the faces when edges push them back", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo({ opacity: 0.5 })] } }, options: { ...options(), faceOpacity: 0.5, drawEdges: true } });

        // Assert
        const [look, decal] = materialsOf(surfaceOf(drawn));
        expect([decal!.alpha, decal!.zOffset, look!.zOffset]).toStrictEqual([0.25, 1, 2]);
    });

    it("should lay a decal's image for a right-handed scene when the options name one", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.rightHanded } });

        // Assert
        const surface = surfaceOf(drawn);
        expect(cornersOf(surface, surface.subMeshes[1]!)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
    });

    it("should share one texture between decals of the same image, apart from the repeating one a look draws it with, and dispose it with the last of them", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: logoImage }, faces: [], decals: [logo(), logo({ id: "faded", opacity: 0.5 })] } }, options: options() });
        const [look, solid, faded] = materialsOf(surfaceOf(drawn));
        const texture = solid!.baseTexture as BABYLON.Texture;
        const lookTexture = look!.baseTexture as BABYLON.Texture;

        // Act
        solid!.dispose();
        const afterFirst = scene.textures.includes(texture);
        faded!.dispose();

        // Assert
        expect([faded!.baseTexture, faded === solid, lookTexture === texture, lookTexture.wrapU]).toStrictEqual([texture, false, false, BABYLON.Texture.WRAP_ADDRESSMODE]);
        expect([afterFirst, scene.textures.includes(texture), scene.textures.includes(lookTexture)]).toStrictEqual([true, false, true]);
    });

    it("should draw no decal that covers nothing", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { faces: [], decals: [logo({ faces: [7] })] } }, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        expect([materialsOf(surface).length, surface.getTotalIndices(), surface.metadata.faceRanges]).toStrictEqual([1, 6, [{ face: 0, start: 0, count: 6 }]]);
    });

    it("should draw a design build's decals on its part, under its instances", async () => {
        // Arrange
        const part: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> = { id: "deck", itemKey: "deck-item", buildKey: "deck-build", name: "deck", body: "deck", shape: shapeA, shapeHash: "deck-shape", faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { faces: [], decals: [logo()] } };
        const build: Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> = { parts: [part], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const surface = surfaceOf(drawn);
        expect([surface.thinInstanceCount, surface.subMeshes.length, materialsOf(surface)[1]!.zOffset]).toStrictEqual([1, 2, -1]);
    });
});
