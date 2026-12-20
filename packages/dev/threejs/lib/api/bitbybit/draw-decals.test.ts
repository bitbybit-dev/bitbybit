import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import type { BufferGeometry, MeshPhysicalMaterial, Object3D, Texture } from "three";
import { BatchedMesh, ClampToEdgeWrapping, Mesh, RepeatWrapping, SRGBColorSpace, Scene, TextureLoader } from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { Tag } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker/lib";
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

const surfaceOf = (group: Object3D): Mesh => group.children.find((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2))!;

const materialsOf = (group: Object3D): MeshPhysicalMaterial[] => surfaceOf(group).material as MeshPhysicalMaterial[];

const tidy = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const cornersOf = (geometry: BufferGeometry, indexStart: number, indexCount: number): number[][] => {
    const positions = geometry.getAttribute("position").array;
    const uvs = geometry.getAttribute("uv").array;
    const indices = Array.from(geometry.getIndex()!.array).slice(indexStart, indexStart + indexCount);
    const corners = indices.map(at => [positions[at * 3]!, positions[at * 3 + 1]!, positions[at * 3 + 2]!, uvs[at * 2]!, uvs[at * 2 + 1]!].map(tidy));
    const unique = [...new Map(corners.map(corner => [corner.join(","), corner])).values()];
    return unique.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
};

const designOf = (parts: Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer>[]): Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> => ({ parts, report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" });

const partOf = (id: string, shape: Inputs.OCCT.TopoDSShapePointer, decals: Models.OCCT.DesignBuiltDecal[]): Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> => ({ id, itemKey: `${id}-item`, buildKey: `${id}-build`, name: id, body: id, shape, shapeHash: `${id}-shape`, faceNames: [], properties: {}, connectors: [], parameters: {}, appearance: { faces: [], decals } });

describe("drawing the decals of shapes in three.js", () => {
    let draw: Draw;
    let drawHelper: DrawHelper;
    let occtWorkerManager: OCCTWorkerManager;
    let scene: Scene;

    beforeEach(() => {
        const context = new Context();
        scene = new Scene();
        context.scene = scene;
        const jscadWorkerManager = new JSCADWorkerManager();
        occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    it("should draw a decal as a group of the shape's mesh after the looks, lifted off the face, its image clamped, blended in front of the faces without writing depth", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [], decals: [logo()] } }, options: options() });

        // Assert
        const { geometry } = surfaceOf(drawn);
        const [look, decal, ...rest] = materialsOf(drawn);
        const texture = decal!.map as Texture;
        expect(rest).toStrictEqual([]);
        expect(look!.map).toBeNull();
        expect(geometry.groups).toStrictEqual([{ start: 0, count: 6, materialIndex: 0 }, { start: 6, count: 6, materialIndex: 1 }]);
        expect(cornersOf(geometry, 6, 6)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
        expect([texture.flipY, texture.colorSpace, texture.wrapS, texture.wrapT]).toStrictEqual([false, SRGBColorSpace, ClampToEdgeWrapping, ClampToEdgeWrapping]);
        expect([decal!.color.getHexString(), decal!.metalness, decal!.roughness]).toStrictEqual(["ffffff", 0, 0.5]);
        expect([decal!.transparent, decal!.opacity, decal!.depthWrite, decal!.polygonOffset, decal!.polygonOffsetFactor]).toStrictEqual([true, 1, false, true, -1]);
    });

    it("should let go of a decal's image once, however often its material is disposed", async () => {
        // Arrange
        const first = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ff0000", faces: [], decals: [logo()] } }, options: options() });
        const second = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", faces: [], decals: [logo({ opacity: 0.5 })] } }, options: options() });
        const texture = materialsOf(first)[1]!.map!;
        const disposed = vi.fn();
        texture.addEventListener("dispose", disposed);

        // Act
        materialsOf(first)[1]!.dispose();
        materialsOf(first)[1]!.dispose();

        // Assert
        expect(disposed).not.toHaveBeenCalled();
        expect(materialsOf(second)[1]!.map).toBe(texture);
    });

    it("should add a list of shapes to the scene only once the text of their decals is drawn", async () => {
        // Arrange
        let answer: (bytes: Uint8Array) => void = () => undefined;
        const readFont = vi.fn((_url: string) => new Promise<Uint8Array>(resolve => { answer = resolve; }));
        drawHelper.useDecalFontReader(readFont);
        const serif = { ...lettered(), text: { ...lettered().text!, font: { url: "https://cdn.example.com/serif.ttf" } } };
        const drawing = draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: { faces: [], decals: [serif] } }, { shape: shapeB, appearance: { faces: [] } }], options: options() });
        await vi.waitFor(() => expect(readFont).toHaveBeenCalled());

        // Act
        const whileReading = scene.children.length;
        answer(new Uint8Array([1, 2, 3, 4]));
        const drawn = await drawing;

        // Assert
        expect(whileReading).toBe(0);
        expect(scene.children).toStrictEqual([drawn]);
        expect(drawn.children).toHaveLength(2);
    });

    it("should draw a decal's text as the PNG it is drawn into, on a shape and on a design build's part, laid as an image decal is laid", async () => {
        // Arrange
        const load = vi.spyOn(TextureLoader.prototype, "load");

        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [lettered()] } }, options: options() });
        const parts = await draw.drawAnyAsync({ entity: designOf([partOf("deck", shapeB, [lettered()])]), options: options() });

        // Assert
        const urls = load.mock.calls.map(([url]) => url);
        const batched = parts.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh).map(batch => (batch.material as MeshPhysicalMaterial).map);
        load.mockRestore();
        expect(urls).toHaveLength(1);
        expect(urls[0]!.startsWith("data:image/png;base64,")).toBe(true);
        expect(batched).toStrictEqual([null, materialsOf(drawn)[1]!.map]);
        expect(cornersOf(surfaceOf(drawn).geometry, 6, 6)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
    });

    it("should keep where each face's triangles are for the decals too, so a pick on a decal finds the face under it", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: options() });

        // Assert
        expect(surfaceOf(drawn).userData["faceRanges"]).toStrictEqual([{ face: 0, start: 0, count: 6 }, { face: 0, start: 6, count: 6 }]);
    });

    it("should fade a decal by its opacity times the faces' opacity and keep it in front of the faces when edges push them back", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo({ opacity: 0.5 })] } }, options: { ...options(), faceOpacity: 0.5, drawEdges: true } });

        // Assert
        const [, decal] = materialsOf(drawn);
        expect([decal!.opacity, decal!.polygonOffsetFactor]).toStrictEqual([0.25, 1]);
    });

    it("should lay a decal's image for a left-handed scene when the options name one", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { faces: [], decals: [logo()] } }, options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded } });

        // Assert
        expect(cornersOf(surfaceOf(drawn).geometry, 6, 6)).toStrictEqual([[0.5, 0.5, LIFT, 0, 0], [0.5, 1.5, LIFT, 0, 1], [1.5, 0.5, LIFT, 1, 0], [1.5, 1.5, LIFT, 1, 1]]);
    });

    it("should share one texture between decals of the same image, apart from the repeating one a look draws it with, and dispose it with the last of them", async () => {
        // Arrange
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { maps: { size: [SIDE, SIDE], baseColor: logoImage }, faces: [], decals: [logo(), logo({ id: "faded", opacity: 0.5 })] } }, options: options() });
        const [look, solid, faded] = materialsOf(drawn);
        const texture = solid!.map!;
        const disposed = vi.fn();
        texture.addEventListener("dispose", disposed);

        // Act
        solid!.dispose();
        const afterFirst = disposed.mock.calls.length;
        faded!.dispose();

        // Assert
        expect([faded!.map, faded === solid, look!.map === texture, look!.map!.wrapS]).toStrictEqual([texture, false, false, RepeatWrapping]);
        expect([afterFirst, disposed.mock.calls.length]).toStrictEqual([0, 1]);
    });

    it("should draw no decal that covers nothing", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { faces: [], decals: [logo({ faces: [7] })] } }, options: options() });

        // Assert
        expect([materialsOf(drawn).length, surfaceOf(drawn).geometry.groups.length]).toStrictEqual([1, 1]);
    });

    it("should batch a design build's decals by image and opacity after its looks, each geometry naming its part and the face under it", async () => {
        // Arrange
        const build = designOf([partOf("deck", shapeA, [logo()]), partOf("lid", shapeB, [logo(), logo({ id: "faded", opacity: 0.5 })])]);

        // Act
        const drawn = await draw.drawAnyAsync({ entity: build, options: options() });

        // Assert
        const batches = drawn.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh);
        const materials = batches.map(batch => batch.material as MeshPhysicalMaterial);
        expect(batches.map(batch => batch.userData["geometries"].map((geometry: { part: string }) => geometry.part))).toStrictEqual([["deck", "lid"], ["deck", "lid"], ["lid"]]);
        expect(materials.map(material => [material.map === null, material.opacity])).toStrictEqual([[true, 1], [false, 1], [false, 0.5]]);
        expect(batches[1]!.userData["geometries"][0].faceRanges).toStrictEqual([{ face: 0, start: 0, count: 6 }]);
        expect(cornersOf(batches[1]!.geometry, 0, 6)).toStrictEqual([[0.5, 0.5, LIFT, 0, 1], [0.5, 1.5, LIFT, 0, 0], [1.5, 0.5, LIFT, 1, 1], [1.5, 1.5, LIFT, 1, 0]]);
    });

    it("should lay a design build's decals for a left-handed scene when the options name one", async () => {
        // Act
        const drawn = await draw.drawAnyAsync({ entity: designOf([partOf("deck", shapeA, [logo()])]), options: { ...options(), shownIn: Inputs.Base.coordinateSystemEnum.leftHanded } });

        // Assert
        const batches = drawn.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh);
        expect(cornersOf(batches[1]!.geometry, 0, 6)).toStrictEqual([[0.5, 0.5, LIFT, 0, 0], [0.5, 1.5, LIFT, 0, 1], [1.5, 0.5, LIFT, 1, 0], [1.5, 1.5, LIFT, 1, 1]]);
    });

    it("should leave the decals off a design build's part drawn with its surface analysed", async () => {
        // Arrange
        const analysedCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers([1, 2, 3, 4]))));
        occtWorkerManager.genericCallToWorkerPromise = analysedCall;

        // Act
        const drawn = await draw.drawAnyAsync({ entity: designOf([partOf("deck", shapeA, [logo()])]), options: options() });

        // Assert
        const batches = drawn.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh);
        expect(batches.map(batch => (batch.material as MeshPhysicalMaterial).vertexColors)).toStrictEqual([true]);
    });
});
