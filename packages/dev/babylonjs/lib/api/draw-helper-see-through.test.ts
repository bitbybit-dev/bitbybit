import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { GeometryHelper, MathBitByBit, Vector, resolveDto } from "@bitbybit-dev/base";
import { createMockJSCADText, createMockWorkerManagers, type MockWorkerManagers } from "./__mocks__/test-helpers";
import { Context } from "./context";
import { DrawHelper } from "./draw-helper";
import * as Inputs from "./inputs";
import type * as Resolved from "./resolved-inputs";

interface Blend {
    alpha: number;
    alphaMode: number;
}

const IDENTITY: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const squareMesh: Inputs.OCCT.DecomposedMeshDto = {
    faceList: [{
        faceIndex: 0,
        vertexCoord: [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0],
        vertexCoordVec: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]],
        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
        triIndexes: [0, 1, 2, 0, 2, 3],
        numberOfTriangles: 2,
        centerPoint: [1, 1, 0],
        centerNormal: [0, 0, 1],
        uvs: [],
    }],
    edgeList: [],
    pointsList: [],
};

describe("see-through drawings in BabylonJS", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let context: Context;
    let workers: MockWorkerManagers;
    let drawHelper: DrawHelper;

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        context = new Context();
        context.scene = scene;
        workers = createMockWorkerManagers();
        drawHelper = new DrawHelper(context, createMockJSCADText(vi.fn().mockResolvedValue([])), new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
    });

    const blendsOf = (drawn: BABYLON.AbstractMesh): Blend[] => [drawn, ...drawn.getChildMeshes(false)]
        .filter(mesh => mesh.getTotalVertices() > 0 && !(mesh instanceof BABYLON.GreasedLineBaseMesh))
        .map(mesh => mesh.material)
        .filter((material): material is BABYLON.PBRMetallicRoughnessMaterial => material instanceof BABYLON.PBRMetallicRoughnessMaterial)
        .map(material => ({ alpha: material.alpha, alphaMode: material.alphaMode }));
    const mixed = (alpha: number): Blend => ({ alpha, alphaMode: BABYLON.Constants.ALPHA_COMBINE });

    it("should blend a kernel shape's faces, front and back, over what is behind them by their opacity rather than add their colour to it", async () => {
        // Arrange
        const options = resolveDto(Inputs.OCCT.DrawShapeDto, { faceColour: "#202020", faceOpacity: 0.5, backFaceOpacity: 0.4, drawEdges: false, drawTwoSided: true }) as Resolved.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>;

        // Act
        const drawn = await drawHelper.handleDecomposedMesh(options, squareMesh, {});

        // Assert
        expect(blendsOf(drawn)).toStrictEqual([mixed(0.5), mixed(0.4)]);
    });

    it("should blend a JSCAD solid, front and back, by its opacity", async () => {
        // Arrange
        workers.jscadWorkerCall.mockResolvedValueOnce({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [], indices: [0, 1, 2], transforms: IDENTITY });

        // Act
        const drawn = await drawHelper.drawSolidOrPolygonMesh({ mesh: { polygons: [], transforms: IDENTITY }, opacity: 0.5, backFaceOpacity: 0.4, drawTwoSided: true });

        // Assert
        expect(blendsOf(drawn)).toStrictEqual([mixed(0.5), mixed(0.4)]);
    });

    it("should blend a Manifold mesh, front and back, by its opacity", () => {
        // Arrange
        const mesh: Inputs.Manifold.DecomposedManifoldMeshDto = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };

        // Act
        const drawn = drawHelper.drawManifoldMesh(mesh, { drawTwoSided: true, faceOpacity: 0.5, backFaceOpacity: 0.4 });

        // Assert
        expect(drawn === undefined ? [] : blendsOf(drawn)).toStrictEqual([mixed(0.5), mixed(0.4)]);
    });

    it("should blend a surface, front and back, by its opacity", () => {
        // Arrange
        const surface: Inputs.Base.VerbSurface = { tessellate: () => ({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]], normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]], uvs: [[0, 0], [1, 0], [0, 1]] }) };

        // Act
        const drawn = drawHelper.drawSurface({ ...new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(), surface, opacity: 0.5, backFaceOpacity: 0.4 });

        // Assert
        expect(blendsOf(drawn)).toStrictEqual([mixed(0.5), mixed(0.4)]);
    });
});
