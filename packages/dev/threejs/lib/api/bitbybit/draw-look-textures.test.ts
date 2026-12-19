import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import type { MeshPhysicalMaterial, Object3D, Texture } from "three";
import { BatchedMesh, Mesh, NoColorSpace, RepeatWrapping, SRGBColorSpace, Scene } from "three";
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

const surfaceOf = (group: Object3D): Mesh => group.children.find((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2))!;

const materialOf = (group: Object3D): MeshPhysicalMaterial => (surfaceOf(group).material as MeshPhysicalMaterial[])[0]!;

const tidy = (values: ArrayLike<number> | undefined): number[] => Array.from(values ?? []).map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("drawing shapes whose looks draw images in three.js", () => {
    let draw: Draw;
    let drawHelper: DrawHelper;

    beforeEach(() => {
        const context = new Context();
        context.scene = new Scene();
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context));
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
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
        const blue = await draw.drawAnyAsync({ entity: { shape: shapeB, appearance: { color: "#0000ff", maps: { ...image, baseColor: { url: "https://cdn.example.com/oak.png", sha256: "bb" } }, faces: [] } }, options: options() });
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
