import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import type { Object3D } from "three";
import { Mesh, MeshPhysicalMaterial, Scene } from "three";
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

const surfaceOf = (group: Object3D): Mesh => group.children.find((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2))!;

const materialOf = (mesh: Mesh): MeshPhysicalMaterial => (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshPhysicalMaterial;

const uvsOf = (mesh: Mesh): number[] => Array.from(mesh.geometry.getAttribute("uv")?.array ?? []).map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("drawing Manifold meshes in a look in three.js", () => {
    let draw: Draw;

    beforeEach(() => {
        const context = new Context();
        context.scene = new Scene();
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        const drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        const workerCall: Mock = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => floorBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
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
        expect(materialOf(solid)).toBe(materialOf(occt));
        expect(materialOf(solid).map).not.toBeNull();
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
        expect([materialOf(solid).color.getHexString(), materialOf(solid).roughness]).toStrictEqual(["00ff00", 0.3]);
        expect(uvsOf(solid)).toStrictEqual([]);
    });

    it("should draw a face material in place of the look, laying no coordinates", async () => {
        // Arrange
        const given = new MeshPhysicalMaterial();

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
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...manifoldOptions(base), partLooks: [{ originalID: WALL_ID, look: brass }] } }));

        // Assert
        const materials = solid.material as MeshPhysicalMaterial[];
        expect(materials.map(material => material.color.getHexString())).toStrictEqual(["0000ff", "b5a642"]);
        expect(materials[1]).toBe(materialOf(wall));
        expect(solid.geometry.groups.map(group => [group.start, group.count, group.materialIndex])).toStrictEqual([[0, 6, 0], [6, 6, 1]]);
        expect(uvsOf(solid).slice(8)).toStrictEqual(uvsOf(wall));
    });

    it("should draw the parts no pair names in the plain face color when no base look is given", async () => {
        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false, faceColour: "#ff8800", partLooks: [{ originalID: FLOOR_ID, look: { color: "#00ff00", faces: [] } }] } }));

        // Assert
        const materials = solid.material as MeshPhysicalMaterial[];
        expect(materials.map(material => material.color.getHexString())).toStrictEqual(["ff8800", "00ff00"]);
        expect(solid.geometry.groups.map(group => group.count)).toStrictEqual([6, 6]);
    });

    it("should draw a face material over every part's look", async () => {
        // Arrange
        const given = new MeshPhysicalMaterial();

        // Act
        const solid = surfaceOf(await draw.drawAnyAsync({ entity: floorAndWall(), options: { ...manifoldOptions({ color: "#0000ff", faces: [] }), faceMaterial: given, partLooks: [{ originalID: WALL_ID, look: { color: "#00ff00", faces: [] } }] } }));

        // Assert
        expect(solid.material).toBe(given);
        expect(solid.geometry.groups).toHaveLength(0);
    });
});
