import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as pc from "playcanvas";
import { Tag } from "@bitbybit-dev/core";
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
const FLOOR = [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0];
const FLOOR_TRIANGLES = [0, 1, 2, 0, 2, 3];

const floorBuffers = (): Inputs.OCCT.DecomposedMeshBuffersDto => {
    const face = new Inputs.OCCT.DecomposedFaceDto();
    face.faceIndex = 0;
    face.vertexCoord = FLOOR;
    face.normalCoord = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    face.triIndexes = FLOOR_TRIANGLES;
    face.numberOfTriangles = 2;
    const mesh = new Inputs.OCCT.DecomposedMeshDto([face], []);
    mesh.pointsList = [];
    return meshBuffersOf(mesh);
};

const floorSolid = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({ numProp: 3, vertProperties: Float32Array.from(FLOOR), triVerts: Uint32Array.from(FLOOR_TRIANGLES) });

const floorSolidWithUvs = (): Inputs.Manifold.DecomposedManifoldMeshDto => {
    const uvs = [0, 0, SIDE, 0, SIDE, SIDE, 0, SIDE];
    const vertProperties = [0, 1, 2, 3].flatMap(point => [...FLOOR.slice(point * 3, point * 3 + 3), 0, 0, 1, uvs[point * 2]!, uvs[point * 2 + 1]!]);
    return { numProp: 8, vertProperties: Float32Array.from(vertProperties), triVerts: Uint32Array.from(FLOOR_TRIANGLES) };
};

const FLOOR_ID = 1;
const WALL_ID = 2;
const WALL = [SIDE, 0, 0, SIDE, SIDE, 0, SIDE, SIDE, SIDE, SIDE, 0, SIDE];

const wallSolid = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({ numProp: 3, vertProperties: Float32Array.from(WALL), triVerts: Uint32Array.from(FLOOR_TRIANGLES) });

const floorAndWall = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({
    numProp: 3,
    vertProperties: Float32Array.from([...FLOOR, ...WALL]),
    triVerts: Uint32Array.from([...FLOOR_TRIANGLES, 4, 5, 6, 4, 6, 7]),
    runIndex: Uint32Array.from([0, 6, 12]),
    runOriginalID: Uint32Array.from([FLOOR_ID, WALL_ID]),
});

const wood: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: { url: "https://example.com/wood.png", sha256: "aa" } };

const occtOptions = (): Inputs.Draw.DrawOcctShapeOptions => ({ ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false });
const manifoldOptions = (look: Models.OCCT.DesignBuiltAppearance): Inputs.Draw.DrawManifoldOrCrossSectionOptions => ({ ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false, look });

const surfaceOf = (root: pc.Entity): pc.MeshInstance => {
    const found: pc.MeshInstance[] = [];
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render) {
            found.push(...node.render.meshInstances.filter(instance => instance.mesh!.primitive[0]!.type === pc.PRIMITIVE_TRIANGLES));
        }
    });
    return found[0]!;
};

const surfacesOf = (root: pc.Entity): pc.MeshInstance[] => {
    const found: pc.MeshInstance[] = [];
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render) {
            found.push(...node.render.meshInstances.filter(instance => instance.mesh!.primitive[0]!.type === pc.PRIMITIVE_TRIANGLES));
        }
    });
    return found;
};

const uvsOf = (instance: pc.MeshInstance): number[] => {
    const uvs: number[] = [];
    instance.mesh!.getUvs(0, uvs);
    return uvs.map(value => Math.round(value * 1e6) / 1e6 + 0);
};

describe("drawing Manifold meshes in a look in PlayCanvas", () => {
    let app: pc.AppBase;
    let draw: Draw;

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
        const drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        app.destroy();
        vi.restoreAllMocks();
    });

    it("should lay a look's images on a mesh that carries no coordinates as on an OCCT face in that look, in the same material", async () => {
        // Arrange
        const look = { maps: wood, mapping: { mode: "box" as const }, faces: [] };
        const occt = surfaceOf(await draw.drawAnyAsync({ entity: { shape: { hash: 101, type: "occ-shape" }, appearance: look }, options: occtOptions() }));

        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorSolid(), options: manifoldOptions(look) }));

        // Assert
        expect(uvsOf(solid)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        expect(uvsOf(solid)).toStrictEqual(uvsOf(occt));
        expect(solid.material).toBe(occt.material);
        expect((solid.material as pc.StandardMaterial).diffuseMap).not.toBeNull();
    });

    it("should place the coordinates a mesh carries as the look's maps say, whatever its mapping", async () => {
        // Arrange
        const look = { maps: { ...wood, size: [SIDE, SIDE / 2] as Inputs.Base.Vector2 }, mapping: { mode: "box" as const }, faces: [] };

        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorSolidWithUvs(), options: manifoldOptions(look) }));

        // Assert
        expect(uvsOf(solid)).toStrictEqual([0, 0, 1, 0, 1, 2, 0, 2]);
    });

    it("should draw a look without images in its own values, laying no coordinates", async () => {
        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorSolid(), options: manifoldOptions({ color: "#00ff00", roughness: 0.3, faces: [] }) }));

        // Assert
        const material = solid.material as pc.StandardMaterial;
        expect([material.diffuse.toString(false), material.gloss]).toStrictEqual(["#00ff00", 0.7]);
        expect(uvsOf(solid)).toStrictEqual([]);
    });

    it("should draw a face material in place of the look, laying no coordinates", async () => {
        // Arrange
        const given = new pc.StandardMaterial();

        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorSolid(), options: { ...manifoldOptions({ maps: wood, faces: [] }), faceMaterial: given } }));

        // Assert
        expect(solid.material).toBe(given);
        expect(uvsOf(solid)).toStrictEqual([]);
    });

    it("should draw the part each original solid's faces came from in that original's look, the rest in the base look", async () => {
        // Arrange
        const base = { color: "#0000ff", faces: [] };
        const brass = { color: "#b5a642", maps: wood, faces: [] };
        const wall = surfaceOf(await draw.drawAnyAsync({ entity: wallSolid(), options: manifoldOptions(brass) }));

        // Act
        const solid = surfacesOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...manifoldOptions(base), partLooks: [{ originalID: WALL_ID, look: brass }] } }));

        // Assert
        expect(solid.map(instance => (instance.material as pc.StandardMaterial).diffuse.toString(false))).toStrictEqual(["#0000ff", "#b5a642"]);
        expect(solid[1]!.material).toBe(wall.material);
        expect(solid.map(instance => instance.mesh!.primitive[0]!.count)).toStrictEqual([6, 6]);
        expect(uvsOf(solid[1]!)).toStrictEqual(uvsOf(wall));
    });

    it("should draw the parts no pair names in the plain face color when no base look is given", async () => {
        // Act
        const solid = surfacesOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false, faceColour: "#ff8800", partLooks: [{ originalID: FLOOR_ID, look: { color: "#00ff00", faces: [] } }] } }));

        // Assert
        expect(solid.map(instance => (instance.material as pc.StandardMaterial).diffuse.toString(false))).toStrictEqual(["#ff8800", "#00ff00"]);
        expect(solid.map(instance => instance.mesh!.primitive[0]!.count)).toStrictEqual([6, 6]);
    });

    it("should draw the back of every part's faces", async () => {
        // Act
        const solid = surfacesOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...manifoldOptions({ color: "#0000ff", faces: [] }), drawTwoSided: true, partLooks: [{ originalID: WALL_ID, look: { color: "#00ff00", faces: [] } }] } }));

        // Assert
        expect(solid.map(instance => instance.mesh!.primitive[0]!.count)).toStrictEqual([6, 6, 12]);
    });

    it("should draw a face material over every part's look", async () => {
        // Arrange
        const given = new pc.StandardMaterial();

        // Act
        const solid = surfacesOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...manifoldOptions({ color: "#0000ff", faces: [] }), faceMaterial: given, partLooks: [{ originalID: WALL_ID, look: { color: "#00ff00", faces: [] } }] } }));

        // Assert
        expect(solid.map(instance => instance.material)).toStrictEqual([given]);
    });
});
