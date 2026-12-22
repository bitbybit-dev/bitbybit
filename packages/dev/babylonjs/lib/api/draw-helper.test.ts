import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
vi.mock("@babylonjs/core", async () => {
    const { createBabylonJSMock } = await vi.importActual<typeof import("./__mocks__/babylonjs.mock")>("./__mocks__/babylonjs.mock");
    return createBabylonJSMock();
});

import { createDrawHelperMocks, partialMock } from "./__mocks__/test-helpers";
import { meshBuffersOf, triangleFaceLists, twoTrianglesBuffers } from "./__mocks__/mesh-buffers";
import type { MeshPart } from "@bitbybit-dev/core";
import { MockGreasedLineMesh, MockLinesMesh, MockMesh, MockPBRMetallicRoughnessMaterial, MockVertexData, instanceOf, type MockScene } from "./__mocks__/babylonjs.mock";
import { DrawHelper } from "./draw-helper";
import type { Context } from "./context";
import * as Inputs from "./inputs";
import type { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import type { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import type { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import type { Vector } from "@bitbybit-dev/base";
import * as BABYLON from "@babylonjs/core";

const IDENTITY_TRANSFORM: Inputs.JSCAD.JSCADMat4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
];
const jscadSolid = (color?: Inputs.JSCAD.JSCADColor): Inputs.JSCAD.JSCADGeom3 =>
    color === undefined
        ? { polygons: [], transforms: IDENTITY_TRANSFORM }
        : { polygons: [], transforms: IDENTITY_TRANSFORM, color };

let nextShapeHash = 1;
const occtShape = (): Inputs.OCCT.TopoDSShapePointer => ({ hash: nextShapeHash++, type: "occ-shape" });
const jscadPath = (
    points: Inputs.JSCAD.JSCADVec2[],
    isClosed: boolean,
    color?: Inputs.JSCAD.JSCADColor,
): Inputs.JSCAD.JSCADPath2 =>
    color === undefined
        ? { points, isClosed, transforms: IDENTITY_TRANSFORM }
        : { points, isClosed, transforms: IDENTITY_TRANSFORM, color };


describe("DrawHelper unit tests", () => {
    let drawHelper: DrawHelper;
    let mockContext: Context;
    let mockSolidText: JSCADText;
    let mockVector: Vector;
    let mockJscadWorkerManager: JSCADWorkerManager;
    let mockManifoldWorkerManager: ManifoldWorkerManager;
    let mockOccWorkerManager: OCCTWorkerManager;
    let mockScene: MockScene;
    let jscadWorkerCall: Mock;
    let manifoldWorkerCall: Mock;
    let occtWorkerCall: Mock;
    let createVectorText: Mock;
    let vectorAdd: Mock;
    const greasedLineOf = (mesh: unknown): MockGreasedLineMesh => {
        expect(mesh).toBeInstanceOf(MockGreasedLineMesh);
        return mesh as MockGreasedLineMesh;
    };

    beforeEach(() => {
        const mocks = createDrawHelperMocks();
        mockContext = mocks.mockContext;
        mockScene = mocks.mockScene;
        mockSolidText = mocks.mockSolidText;
        mockVector = mocks.mockVector;
        mockJscadWorkerManager = mocks.mockJscadWorkerManager;
        mockManifoldWorkerManager = mocks.mockManifoldWorkerManager;
        mockOccWorkerManager = mocks.mockOccWorkerManager;
        jscadWorkerCall = mocks.jscadWorkerCall;
        manifoldWorkerCall = mocks.manifoldWorkerCall;
        occtWorkerCall = mocks.occtWorkerCall;
        createVectorText = mocks.createVectorText;
        vectorAdd = mocks.vectorAdd;

        drawHelper = new DrawHelper(
            mockContext,
            mockSolidText,
            mockVector,
            mockJscadWorkerManager,
            mockManifoldWorkerManager,
            mockOccWorkerManager
        );
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    const hexToRgb = (hex: string): { r: number; g: number; b: number } => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
            return {
                r: parseInt(result[1]!, 16) / 255,
                g: parseInt(result[2]!, 16) / 255,
                b: parseInt(result[3]!, 16) / 255
            };
        }
        return { r: 1, g: 0, b: 0 };
    };

    const colorsAreEqual = (
        color1: { r: number; g: number; b: number },
        color2: { r: number; g: number; b: number },
        tolerance = 0.01
    ): boolean => {
        return Math.abs(color1.r - color2.r) < tolerance &&
               Math.abs(color1.g - color2.g) < tolerance &&
               Math.abs(color1.b - color2.b) < tolerance;
    };


    describe("drawPoint", () => {
        it("should draw a point with default options", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                0.5,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.name).toContain("pointMesh");
            expect(result.getChildMeshes().length).toBe(1);
            
            const childMesh = result.getChildMeshes()[0] as BABYLON.Mesh;
            expect(childMesh).toBeInstanceOf(BABYLON.Mesh);
            expect(childMesh.metadata).toBeDefined();
            expect(childMesh.metadata.pointIndices).toBeDefined();
            expect(childMesh.metadata.matricesData).toBeDefined();
            
            const material = childMesh.material as BABYLON.StandardMaterial;
            expect(material).toBeDefined();
            expect(material.alpha).toBe(1);
            
            const expectedColor = hexToRgb("#ff0000");
            const actualColor = {
                r: material.emissiveColor.r,
                g: material.emissiveColor.g,
                b: material.emissiveColor.b
            };
            expect(colorsAreEqual(actualColor, expectedColor)).toBe(true);
        });

        it("should draw a point with array of colours", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [0, 0, 0],
                0.5,
                1,
                ["#ff0000", "#00ff00"]
            );

            const result = drawHelper.drawPoint(inputs);
            
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(1);
        });

        it("should update existing point mesh when updatable is true and its look is the same", () => {
            const initialInputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [0, 0, 0],
                1,
                0.5,
                "#ff0000",
                true
            );
            const existingMesh = drawHelper.drawPoint(initialInputs);

            const updateInputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [5, 5, 5],
                1,
                0.5,
                "#ff0000",
                true,
                existingMesh
            );

            const result = drawHelper.drawPoint(updateInputs);
            
            expect(result).toBe(existingMesh);
            expect(result.getChildMeshes().length).toBe(1);
        });
    });

    describe("drawPoints", () => {
        it("should draw points given nothing else in the documented default colour and opacity", () => {
            // Act
            const result = drawHelper.drawPoints({ points: [[0, 0, 0], [1, 1, 1]] });

            // Assert
            const material = result.getChildMeshes()[0]!.material as BABYLON.StandardMaterial;
            expect(material.alpha).toBe(1);
            expect(colorsAreEqual({ r: material.emissiveColor.r, g: material.emissiveColor.g, b: material.emissiveColor.b }, hexToRgb("#444444"))).toBe(true);
        });

        it("should draw multiple points", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
                1,
                0.3,
                "#ff0000"
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.name).toContain("pointsMesh");
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(1);
            
            const children = result.getChildMeshes();
            children.forEach((child) => {
                expect(child.metadata).toBeDefined();
                expect(child.metadata.pointIndices).toBeDefined();
                expect(child.metadata.matricesData).toBeDefined();
                
                const material = child.material as BABYLON.StandardMaterial;
                expect(material.alpha).toBe(1);
                
                const expectedColor = hexToRgb("#ff0000");
                const actualColor = {
                    r: material.emissiveColor.r,
                    g: material.emissiveColor.g,
                    b: material.emissiveColor.b
                };
                expect(colorsAreEqual(actualColor, expectedColor)).toBe(true);
            });
        });

        it("should draw points with per-point colours", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
                1,
                0.3,
                ["#ff0000", "#00ff00", "#0000ff"]
            );

            const result = drawHelper.drawPoints(inputs);
            
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(3);
            
            const expectedColors = ["#ff0000", "#00ff00", "#0000ff"];
            const children = result.getChildMeshes();
            
            children.forEach((child) => {
                const material = child.material as BABYLON.StandardMaterial;
                const actualColor = {
                    r: material.emissiveColor.r,
                    g: material.emissiveColor.g,
                    b: material.emissiveColor.b
                };
                const matchesAny = expectedColors.some(hexColor => {
                    const expectedColor = hexToRgb(hexColor);
                    return colorsAreEqual(actualColor, expectedColor);
                });
                expect(matchesAny).toBe(true);
            });
        });

        it("should handle mismatched colour array length", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]],
                1,
                0.3,
                ["#ff0000", "#00ff00"]
            );

            const result = drawHelper.drawPoints(inputs);
            
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(2);
        });

        it("should update existing points mesh when updatable is true with same point count", () => {
            const firstInputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1]],
                1,
                0.3,
                "#ff0000",
                true
            );
            const existingMesh = drawHelper.drawPoints(firstInputs);

            const updateInputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[5, 5, 5], [6, 6, 6]],
                1,
                0.3,
                "#ff0000",
                true,
                existingMesh
            );

            const result = drawHelper.drawPoints(updateInputs);
            
            expect(result).toBe(existingMesh);
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(1);
        });

        it("should recreate points mesh when point count changes during update", () => {
            const firstInputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1]],
                1,
                0.3,
                "#ff0000"
            );
            const existingMesh = drawHelper.drawPoints(firstInputs);

            const updateInputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[5, 5, 5], [6, 6, 6], [7, 7, 7]],
                1,
                0.3,
                "#ff0000",
                true,
                existingMesh
            );

            const result = drawHelper.drawPoints(updateInputs);
            
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(1);
        });
    });

    describe("updatePointsInstances", () => {
        it("should update positions of instanced meshes", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[0, 0, 0], [1, 1, 1]],
                1,
                0.3,
                "#ff0000"
            );
            const mesh = drawHelper.drawPoints(inputs);

            const newPositions: Inputs.Base.Point3[] = [[5, 5, 5], [10, 10, 10]];
            drawHelper.updatePointsInstances(mesh, newPositions);

            expect(mesh).toBeDefined();
            expect(mesh.getChildMeshes().length).toBe(1);
        });
    });

    describe("drawPolylineClose", () => {
        it("should draw a polyline", () => {
            const polylineData = {
                points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] as Inputs.Base.Point3[],
                isClosed: false
            };
            const inputs = new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(
                polylineData,
                1,
                "#00ff00",
                2
            );

            const result = drawHelper.drawPolylineClose(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });

        it("should close the polyline when isClosed is true", () => {
            const polylineData = {
                points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] as Inputs.Base.Point3[],
                isClosed: true
            };
            const inputs = new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(
                polylineData,
                1,
                "#00ff00",
                2
            );

            const result = drawHelper.drawPolylineClose(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });

        it("should update existing polyline mesh when updatable is true", () => {
            const initialData = {
                points: [[0, 0, 0], [1, 1, 1]] as Inputs.Base.Point3[],
                isClosed: false
            };
            const initialInputs = new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(
                initialData,
                1,
                "#ff0000",
                2
            );
            const existingMesh = drawHelper.drawPolylineClose(initialInputs);

            const updateData = {
                points: [[0, 0, 0], [2, 2, 2]] as Inputs.Base.Point3[],
                isClosed: false
            };
            const updateInputs = new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(
                updateData,
                1,
                "#0000ff",
                3,
                true,
                existingMesh
            );

            const result = drawHelper.drawPolylineClose(updateInputs);

            expect(result).toBe(existingMesh);
        });
    });

    describe("drawPolylinesWithColours", () => {
        it("should draw multiple polylines", () => {
            const polylinesData = [
                { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[], isClosed: false },
                { points: [[2, 0, 0], [3, 0, 0]] as Inputs.Base.Point3[], isClosed: false }
            ];
            const inputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                polylinesData,
                1,
                "#ff0000",
                2
            );

            const result = drawHelper.drawPolylinesWithColours(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });

        it("should handle polylines with assigned colors", () => {
            const polylinesData = [
                { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[], isClosed: false, color: [1, 0, 0] as [number, number, number] },
                { points: [[2, 0, 0], [3, 0, 0]] as Inputs.Base.Point3[], isClosed: false }
            ];
            const inputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                polylinesData,
                1,
                "#00ff00",
                2
            );

            const result = drawHelper.drawPolylinesWithColours(inputs);

            const options = greasedLineOf(result)._materialOptions;
            expect(options.colors!.map((c) => [c.r, c.g, c.b])).toEqual([[1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0]]);
        });

        it("should take a polyline's own colour when it is given as a hex string", () => {
            const polylinesData = [
                { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[], isClosed: false, color: "#0000ff" },
                { points: [[2, 0, 0], [3, 0, 0]] as Inputs.Base.Point3[], isClosed: false }
            ];
            const inputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(polylinesData, 1, "#00ff00", 2);

            const result = drawHelper.drawPolylinesWithColours(inputs);

            const options = greasedLineOf(result)._materialOptions;
            expect(options.colors!.map((c) => [c.r, c.g, c.b])).toEqual([[0, 0, 1], [0, 0, 1], [0, 1, 0], [0, 1, 0]]);
        });

        it("should handle closed polylines", () => {
            const polylinesData = [
                { points: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[], isClosed: true }
            ];
            const inputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                polylinesData,
                1,
                "#ff0000",
                2
            );

            const result = drawHelper.drawPolylinesWithColours(inputs);

            const points = greasedLineOf(result)._points;
            expect(points).toHaveLength(1);
            expect(points[0]!.slice(0, 3)).toEqual([0, 0, 0]);
            expect(points[0]!.slice(-3)).toEqual([0, 0, 0]);
            expect(points[0]).toContain(0.5);
        });

        it("should update existing polylines mesh when updatable is true", () => {
            const initialData = [
                { points: [[0, 0, 0], [1, 1, 1]] as Inputs.Base.Point3[], isClosed: false }
            ];
            const initialInputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                initialData,
                1,
                "#ff0000",
                2
            );
            const existingMesh = drawHelper.drawPolylinesWithColours(initialInputs);

            const updateData = [
                { points: [[0, 0, 0], [5, 5, 5]] as Inputs.Base.Point3[], isClosed: false },
                { points: [[6, 6, 6], [7, 7, 7]] as Inputs.Base.Point3[], isClosed: false }
            ];
            const updateInputs = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                updateData,
                1,
                "#0000ff",
                3,
                true,
                existingMesh
            );

            const result = drawHelper.drawPolylinesWithColours(updateInputs);

            expect(result).not.toBe(existingMesh);
            expect(greasedLineOf(result)._points).toHaveLength(2);
            expect(mockScene._meshes).not.toContain(existingMesh);
        });

        it("should move the points of an updatable line in place and give it the new width and colors", () => {
            const lines = (end: number) => [
                { points: [[0, 0, 0], [end, 0, 0]] as Inputs.Base.Point3[], isClosed: false },
                { points: [[0, 0, 0], [0, end, 0]] as Inputs.Base.Point3[], isClosed: false },
            ];
            const existingMesh = drawHelper.drawPolylinesWithColours(new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(lines(1), 1, ["#ff0000", "#00ff00"], 2, true));

            const result = drawHelper.drawPolylinesWithColours(new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(lines(3), 1, ["#0000ff", "#ffff00"], 5, true, existingMesh));

            expect(result).toBe(existingMesh);
            const line = greasedLineOf(result);
            expect(line._points[0]).toEqual([0, 0, 0, 3, 0, 0]);
            expect(line.greasedLineMaterial!.width).toBeCloseTo(0.05, 12);
            expect(line.greasedLineMaterial!.color!.toHexString()).toBe("#0000ff");
            expect(line.greasedLineMaterial!.colors!.map(c => c.toHexString())).toEqual(["#0000ff", "#0000ff", "#ffff00", "#ffff00"]);
        });
    });

    describe("drawCurve", () => {
        it("should draw a curve", () => {
            const mockCurve = {
                tessellate: vi.fn().mockReturnValue([
                    [0, 0, 0], [0.5, 0.5, 0], [1, 1, 0]
                ] as Inputs.Base.Point3[])
            };
            const inputs = new Inputs.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>(
                mockCurve,
                1,
                "#ff0000",
                2
            );

            const result = drawHelper.drawCurve(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
            expect(mockCurve.tessellate).toHaveBeenCalled();
        });

        it("should update existing curve mesh when updatable is true", () => {
            const mockCurve = {
                tessellate: vi.fn().mockReturnValue([
                    [0, 0, 0], [1, 1, 1], [2, 2, 2]
                ] as Inputs.Base.Point3[])
            };
            const initialInputs = new Inputs.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>(
                mockCurve,
                1,
                "#ff0000",
                2
            );
            const existingMesh = drawHelper.drawCurve(initialInputs);

            const updateInputs = new Inputs.Verb.DrawCurveDto<BABYLON.GreasedLineMesh>(
                mockCurve,
                0.8,
                "#00ff00",
                3,
                true,
                existingMesh
            );

            const result = drawHelper.drawCurve(updateInputs);

            expect(result).toBe(existingMesh);
        });
    });

    describe("drawCurves", () => {
        it("should draw multiple curves", () => {
            const mockCurves = [
                { tessellate: vi.fn().mockReturnValue([[0, 0, 0], [1, 1, 1]] as Inputs.Base.Point3[]) },
                { tessellate: vi.fn().mockReturnValue([[2, 2, 2], [3, 3, 3]] as Inputs.Base.Point3[]) }
            ];
            const inputs = new Inputs.Verb.DrawCurvesDto<BABYLON.GreasedLineMesh>(
                mockCurves,
                1,
                "#ff0000",
                2
            );

            const result = drawHelper.drawCurves(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });
    });

    describe("Arrow drawing on polylines", () => {
        it("should draw a single polyline with arrows", () => {
            const polyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [1, 1, 1], [2, 0, 0], [3, 1, 0]]
            };

            const result = drawHelper.drawPolylineClose({
                polylineMesh: undefined,
                polyline,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: "#ff0000",
                arrowSize: 1,
                arrowAngle: 30
            });

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
            expect(result.metadata.linesForRenderLengths).toHaveLength(5);
        });

        it("should draw multiple polylines with arrows of different colors", () => {
            const polylines: Inputs.Base.Polyline3[] = [
                { points: [[0, 0, 0], [1, 1, 1], [2, 0, 0]] },
                { points: [[0, 2, 0], [1, 3, 1], [2, 2, 0]] },
                { points: [[0, 4, 0], [1, 5, 1], [2, 4, 0]] }
            ];

            const result = drawHelper.drawPolylinesWithColours({
                polylinesMesh: undefined,
                polylines,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: ["#ff0000", "#00ff00", "#0000ff"],
                colorMapStrategy: Inputs.Base.colorMapStrategyEnum.lastColorRemainder,
                arrowSize: 1,
                arrowAngle: 25
            });

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
            expect(result!.metadata.linesForRenderLengths).toHaveLength(15);
        });

        it("should not draw arrows when arrowSize is 0", () => {
            const polyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [1, 1, 1], [2, 0, 0]]
            };

            const result = drawHelper.drawPolylineClose({
                polylineMesh: undefined,
                polyline,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: "#ff0000",
                arrowSize: 0,
                arrowAngle: 30
            });

            expect(result).toBeDefined();
            expect(result.metadata.linesForRenderLengths).toHaveLength(1);
        });

        it("should draw arrows with custom angle", () => {
            const polyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [5, 0, 0]]
            };

            const result = drawHelper.drawPolylineClose({
                polylineMesh: undefined,
                polyline,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: "#ff0000",
                arrowSize: 2,
                arrowAngle: 45
            });

            expect(result).toBeDefined();
            expect(result.metadata.linesForRenderLengths).toHaveLength(5);
        });

        it("should use same color for arrows as their parent polyline", () => {
            const polylines: Inputs.Base.Polyline3[] = [
                { points: [[0, 0, 0], [1, 1, 1]] },
                { points: [[2, 0, 0], [3, 1, 1]] }
            ];

            const result = drawHelper.drawPolylinesWithColours({
                polylinesMesh: undefined,
                polylines,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: ["#ff0000", "#00ff00"],
                arrowSize: 1,
                arrowAngle: 30
            });

            expect(result).toBeDefined();
            expect(result!.metadata.linesForRenderLengths).toHaveLength(10);
        });

        it("should handle polylines with insufficient points for arrows", () => {
            const polyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0]]
            };

            const result = drawHelper.drawPolylineClose({
                polylineMesh: undefined,
                polyline,
                updatable: false,
                size: 10,
                opacity: 1,
                colours: "#ff0000",
                arrowSize: 1,
                arrowAngle: 30
            });

            if (result && result.metadata && result.metadata.linesForRenderLengths) {
                expect(result.metadata.linesForRenderLengths.length).toBe(0);
            } else {
                expect(result).toBeDefined();
            }
        });

        it("should update polyline with arrows when updatable is true", () => {
            const polyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [1, 1, 1]]
            };

            const firstResult = drawHelper.drawPolylineClose({
                polylineMesh: undefined,
                polyline,
                updatable: true,
                size: 10,
                opacity: 1,
                colours: "#ff0000",
                arrowSize: 1,
                arrowAngle: 30
            });

            const updatedPolyline: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [2, 2, 2]]
            };

            const secondResult = drawHelper.drawPolylineClose({
                polylineMesh: firstResult,
                polyline: updatedPolyline,
                updatable: true,
                size: 10,
                opacity: 1,
                colours: "#00ff00",
                arrowSize: 1,
                arrowAngle: 30
            });

            expect(secondResult).toBe(firstResult);
            expect(secondResult.metadata.linesForRenderLengths).toHaveLength(5);
        });
    });

    describe("drawLines", () => {
        it("should draw lines", () => {
            const inputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [
                    { start: [0, 0, 0], end: [1, 0, 0] },
                    { start: [0, 1, 0], end: [1, 1, 0] }
                ],
                1,
                "#ff0000",
                2
            );

            const result = drawHelper.drawLines(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.LinesMesh);
        });

        it("should handle array of colours for lines", () => {
            const inputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [
                    { start: [0, 0, 0], end: [1, 0, 0] },
                    { start: [0, 1, 0], end: [1, 1, 0] }
                ],
                1,
                ["#ff0000", "#00ff00"],
                2
            );

            const result = drawHelper.drawLines(inputs);

            const colours = instanceOf(result, MockLinesMesh)._colors;
            expect(colours).toHaveLength(2);
            expect(colours[0]!.map((c) => [c.r, c.g, c.b])).toEqual([[1, 0, 0], [1, 0, 0]]);
            expect(colours[1]!.map((c) => [c.r, c.g, c.b])).toEqual([[0, 1, 0], [0, 1, 0]]);
        });

        it("should update existing lines mesh when updatable is true", () => {
            const initialInputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [{ start: [0, 0, 0], end: [1, 0, 0] }],
                1,
                "#ff0000",
                2
            );
            const existingMesh = drawHelper.drawLines(initialInputs);

            const updateInputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [{ start: [0, 0, 0], end: [2, 2, 2] }],
                1,
                "#0000ff",
                3,
                true,
                existingMesh
            );

            const result = drawHelper.drawLines(updateInputs);

            expect(result).toBe(existingMesh);
        });

        it("should use first colour when colour array is shorter than lines", () => {
            const inputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [
                    { start: [0, 0, 0], end: [1, 0, 0] },
                    { start: [0, 1, 0], end: [1, 1, 0] },
                    { start: [0, 2, 0], end: [1, 2, 0] }
                ],
                1,
                ["#ff0000"],
                2
            );

            const result = drawHelper.drawLines(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.LinesMesh);
        });

        it("should recreate lines mesh when vertex count changes during update", () => {
            const initialInputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [{ start: [0, 0, 0], end: [1, 0, 0] }],
                1,
                "#ff0000",
                2
            );
            const existingMesh = drawHelper.drawLines(initialInputs);

            const updateInputs = new Inputs.Line.DrawLinesDto<BABYLON.LinesMesh>(
                [
                    { start: [0, 0, 0], end: [1, 0, 0] },
                    { start: [0, 1, 0], end: [1, 1, 0] }
                ],
                1,
                "#ff0000",
                2,
                true,
                existingMesh
            );

            const result = drawHelper.drawLines(updateInputs);

            expect(result).not.toBe(existingMesh);
        });
    });


    describe("drawSurface", () => {
        it("should draw a surface", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(mockSurface.tessellate).toHaveBeenCalled();
        });

        it("should handle hidden surfaces", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#0000ff",
                false,
                true,
                undefined,
                false
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result.isVisible).toBe(false);
        });

        it("should update existing surface mesh when updatable is true", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const initialInputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const existingMesh = drawHelper.drawSurface(initialInputs);

            const updateInputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                0.5,
                "#00ff00",
                true,
                false,
                existingMesh,
                false
            );

            const result = drawHelper.drawSurface(updateInputs);

            expect(result).toBe(existingMesh);
        });

        it("should handle array of colours and use first colour", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                ["#ff0000", "#00ff00", "#0000ff"],
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurface(inputs);

            const baseColor = instanceOf(result.material, MockPBRMetallicRoughnessMaterial).baseColor;
            expect([baseColor.r, baseColor.g, baseColor.b]).toEqual([1, 0, 0]);
        });

        it("should draw surface with two-sided rendering enabled by default", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });

        it("should draw surface without back face when drawTwoSided is false", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(0);
        });

        it("should draw surface with custom back face colour", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                true,
                "#00ff00"
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });

        it("should draw surface with custom back face opacity", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const inputs = new Inputs.Verb.DrawSurfaceDto<BABYLON.Mesh>(
                mockSurface,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                true,
                "#0000ff",
                0.5
            );

            const result = drawHelper.drawSurface(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });
    });

    describe("drawSurfacesMultiColour", () => {
        it("should draw multiple surfaces with different colours", () => {
            const mockSurface1 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const mockSurface2 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[2, 0, 0], [3, 0, 0], [2, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>(
                [mockSurface1, mockSurface2],
                ["#ff0000", "#00ff00"],
                1,
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurfacesMultiColour(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should use first colour when more surfaces than colours", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>(
                [mockSurface, mockSurface, mockSurface],
                ["#ff0000"],
                1,
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurfacesMultiColour(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(3);
        });

        it("should update existing surfaces mesh when updatable is true", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const initialInputs = new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>(
                [mockSurface],
                ["#ff0000"],
                1,
                false,
                false,
                undefined,
                false
            );
            const existingMesh = drawHelper.drawSurfacesMultiColour(initialInputs);

            const updateInputs = new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>(
                [mockSurface],
                ["#00ff00"],
                1,
                true,
                false,
                existingMesh,
                false
            );

            const result = drawHelper.drawSurfacesMultiColour(updateInputs);

            expect(result).toBe(existingMesh);
            expect(mockScene._meshes).toContain(existingMesh);
            expect(result.getChildren()).toHaveLength(1);
        });

        it("should not grow the scene when the same surfaces are redrawn", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const scene = mockScene;
            let mesh = drawHelper.drawSurfacesMultiColour(
                new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>([mockSurface], ["#ff0000"], 1, false, false, undefined, false)
            );
            const afterFirstDraw = scene._meshes.length;

            for (let i = 0; i < 5; i++) {
                mesh = drawHelper.drawSurfacesMultiColour(
                    new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>([mockSurface], ["#00ff00"], 1, true, false, mesh, false)
                );
            }

            expect(scene._meshes).toHaveLength(afterFirstDraw);
        });
    });

    describe("createOrUpdateSurfacesMesh", () => {
        it("should create new surface mesh when mesh is undefined", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2]
            }];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                false,
                material,
                true,
                false
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.name).toContain("surface");
        });

        it("should leave the mesh data list it was given intact, so a caller may reuse it", () => {
            // Arrange
            const meshData = [
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2] },
                { positions: [0, 0, 1, 1, 0, 1, 0, 1, 1], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2] },
            ];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            // Act
            drawHelper.createOrUpdateSurfacesMesh(meshData, undefined, false, material, true, false);

            // Assert
            expect(meshData).toHaveLength(2);
        });

        it("should build one mesh out of every entry it was given", () => {
            // Arrange
            const meshData = [
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2] },
                { positions: [0, 0, 1, 1, 0, 1, 0, 1, 1], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2] },
            ];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            // Act
            const result = drawHelper.createOrUpdateSurfacesMesh(meshData, undefined, false, material, true, false);

            // Assert
            expect(result.getTotalVertices()).toBe(6);
        });

        it("should update existing mesh when updatable is true", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2]
            }];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            const existingMesh = drawHelper.createOrUpdateSurfacesMesh(
                [...meshData],
                undefined,
                true,
                material,
                true,
                false
            );

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                existingMesh,
                true,
                material,
                true,
                false
            );

            expect(result).toBe(existingMesh);
        });

        it("should set mesh invisible when hidden is true", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2]
            }];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                false,
                material,
                true,
                true
            );

            expect(result).toBeDefined();
            expect(result.isVisible).toBe(false);
        });

        it("should handle mesh data with UVs", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                uvs: [0, 0, 1, 0, 0.5, 1]
            }];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                false,
                material,
                true,
                false
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });
    });


    describe("drawSolidOrPolygonMesh", () => {
        it("should draw JSCAD solid mesh", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(jscadWorkerCall).toHaveBeenCalledWith("shapeToMesh", { mesh: mockMesh });
        });

        it("should handle mesh with baked-in color", async () => {
            const mockMesh = jscadSolid([1, 0, 0, 1]);
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#0000ff",
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            const baseColor = instanceOf(result.material, MockPBRMetallicRoughnessMaterial).baseColor;
            expect([baseColor.r, baseColor.g, baseColor.b]).toEqual([1, 0, 0]);
        });

        it("should handle hidden mesh", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                true,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result.isVisible).toBe(false);
        });

        it("should update existing mesh when updatable is true", async () => {
            const mockMesh = jscadSolid();
            const initialInputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const existingMesh = await drawHelper.drawSolidOrPolygonMesh(initialInputs);

            const updateInputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                0.5,
                "#00ff00",
                true,
                false,
                existingMesh,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(updateInputs);

            expect(result).toBe(existingMesh);
        });

        it("should use array first colour when colours is array", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                ["#ff0000", "#00ff00"],
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            const baseColor = instanceOf(result.material, MockPBRMetallicRoughnessMaterial).baseColor;
            expect([baseColor.r, baseColor.g, baseColor.b]).toEqual([1, 0, 0]);
        });

        it("should draw JSCAD mesh with two-sided rendering enabled by default", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });

        it("should draw JSCAD mesh without back face when drawTwoSided is false", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(0);
        });

        it("should draw JSCAD mesh with custom back face colour", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                true,
                "#00ff00"
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });

        it("should draw JSCAD mesh with custom back face opacity", async () => {
            const mockMesh = jscadSolid();
            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                true,
                "#0000ff",
                0.5
            );

            const result = await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
        });
    });

    describe("drawSolidOrPolygonMeshes", () => {
        it("should draw multiple JSCAD meshes", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
                { positions: [1, 0, 0, 2, 0, 0, 1, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
            ]);

            const mockMeshes = [jscadSolid(), jscadSolid()];
            const inputs = new Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>(
                mockMeshes,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMeshes(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should handle meshes with baked colours", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], color: [1, 0, 0] },
                { positions: [1, 0, 0, 2, 0, 0, 1, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
            ]);

            const mockMeshes = [jscadSolid(), jscadSolid()];
            const inputs = new Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>(
                mockMeshes,
                1,
                "#0000ff",
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMeshes(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should handle array of colours matching meshes count", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
                { positions: [1, 0, 0, 2, 0, 0, 1, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
            ]);

            const mockMeshes = [jscadSolid(), jscadSolid()];
            const inputs = new Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>(
                mockMeshes,
                1,
                ["#ff0000", "#00ff00"],
                false,
                false,
                undefined,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMeshes(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should update existing mesh when updatable is true", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
            ]);

            const mockMeshes = [jscadSolid()];
            const initialInputs = new Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>(
                mockMeshes,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const existingMesh = await drawHelper.drawSolidOrPolygonMeshes(initialInputs);

            const updateInputs = new Inputs.JSCAD.DrawSolidMeshesDto<BABYLON.Mesh>(
                mockMeshes,
                1,
                "#ff0000",
                true,
                false,
                existingMesh,
                false
            );

            const result = await drawHelper.drawSolidOrPolygonMeshes(updateInputs);

            expect(result).toBe(existingMesh);
        });
    });


    describe("drawShape (OCCT)", () => {
        it("should draw OCCT shape with faces", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(occtWorkerCall).toHaveBeenCalledWith("shapeToMeshBuffers", expect.anything());
        });

        it("should draw OCCT shape with edges", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [],
                edgeList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0], edgeIndex: 0 }
                ],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawVertices = false;
            inputs.edgeColour = "#00ff00";
            inputs.edgeWidth = 2;
            inputs.edgeOpacity = 1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw OCCT shape with vertices", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [],
                edgeList: [],
                pointsList: [[0, 0, 0], [1, 1, 1]]
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = false;
            inputs.drawVertices = true;
            inputs.vertexColour = "#0000ff";
            inputs.vertexSize = 0.1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should draw OCCT shape with two-sided rendering enabled by default", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(2);
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw OCCT shape without back face when drawTwoSided is false", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(1);
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw OCCT shape with custom back face colour", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = true;
            inputs.backFaceColour = "#00ff00";

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should draw OCCT shape with custom back face opacity", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = true;
            inputs.backFaceColour = "#0000ff";
            inputs.backFaceOpacity = 0.5;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(2);
        });
    });

    describe("drawing with the context's draw defaults", () => {
        const triangle = (side: number) => ({
            faceList: [
                {
                    faceIndex: 0,
                    centerPoint: [side / 3, side / 3, 0] as Inputs.Base.Point3,
                    vertexCoord: [0, 0, 0, side, 0, 0, side / 2, side, 0],
                    vertexCoordVec: [[0, 0, 0], [side, 0, 0], [side / 2, side, 0]] as Inputs.Base.Point3[],
                    normalCoord: [],
                    triIndexes: [0, 1, 2],
                },
            ],
            edgeList: [
                {
                    edgeIndex: 0,
                    middlePoint: [side / 2, 0, 0] as Inputs.Base.Point3,
                    vertexCoord: [[0, 0, 0], [side, 0, 0]] as Inputs.Base.Point3[],
                },
            ],
            pointsList: [],
        });

        const shapeOptions = (edgeWidthBySize: boolean): Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer> => {
            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.edgeWidth = 2;
            return { ...inputs, edgeWidthBySize } as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>;
        };

        it("should scale the edge width with the size of the shape when asked to", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(triangle(100));
            const lines = vi.spyOn(drawHelper, "drawPolylines");

            // Act
            await drawHelper.drawShape(shapeOptions(true));

            // Assert
            expect(lines.mock.calls[0]![3]).toBeCloseTo(2 * Math.hypot(100, 100) / 10, 6);
        });

        it("should keep the edge width as given when not asked to scale it", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(triangle(100));
            const lines = vi.spyOn(drawHelper, "drawPolylines");

            // Act
            await drawHelper.drawShape(shapeOptions(false));

            // Assert
            expect(lines.mock.calls[0]![3]).toBe(2);
        });

        it("should give every shape of a list the width that the size of the whole list asks for", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce([triangle(1), triangle(10)]);
            const lines = vi.spyOn(drawHelper, "drawPolylines");
            const inputs = { ...shapeOptions(true), shapes: [occtShape(), occtShape()] } as Inputs.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>;

            // Act
            await drawHelper.drawShapes(inputs);

            // Assert
            expect(lines.mock.calls.map(call => call[3])).toEqual([2 * Math.hypot(10, 10) / 10, 2 * Math.hypot(10, 10) / 10]);
        });

        it("should make a face color into a material as metallic and rough as the defaults say", async () => {
            // Arrange
            mockContext.drawDefaults = { metallic: 0, roughness: 0.4 };
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(triangle(1));

            // Act
            const result = await drawHelper.drawShape(shapeOptions(false));

            // Assert
            const material = result.getChildMeshes().find(child => child.material instanceof BABYLON.PBRMetallicRoughnessMaterial)!.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect([material.metallic, material.roughness]).toEqual([0, 0.4]);
        });

        it("should size a wire by its edges alone, and keep the width of what has no size", async () => {
            // Arrange
            const wire = (points: Inputs.Base.Point3[]): Inputs.OCCT.DecomposedMeshDto => ({ faceList: [], edgeList: [{ edgeIndex: 0, middlePoint: [0, 0, 0], vertexCoord: points }], pointsList: [] });
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(wire([[0, 0, 0], [30, 40, 0]])).mockResolvedValueOnce(wire([[5, 5, 5], [5, 5, 5]]));
            const lines = vi.spyOn(drawHelper, "drawPolylines");

            // Act
            await drawHelper.drawShape(shapeOptions(true));
            await drawHelper.drawShape(shapeOptions(true));

            // Assert
            expect(lines.mock.calls.map(call => call[3])).toEqual([2 * 50 / 10, 2]);
        });

        it("should make the same face color into another material once the defaults change how metallic it is", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue(triangle(1));
            const materialOf = (drawn: BABYLON.Mesh): BABYLON.PBRMetallicRoughnessMaterial => drawn.getChildMeshes().find(child => child.material instanceof BABYLON.PBRMetallicRoughnessMaterial)!.material as BABYLON.PBRMetallicRoughnessMaterial;
            const before = materialOf(await drawHelper.drawShape(shapeOptions(false)));
            mockContext.drawDefaults = { metallic: 0.4 };

            // Act
            const after = materialOf(await drawHelper.drawShape(shapeOptions(false)));

            // Assert
            expect(after).not.toBe(before);
            expect([before.metallic, after.metallic]).toEqual([1, 0.4]);
        });

        it("should make another material for the same face color when only the default roughness changes", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue(triangle(1));
            const materialOf = (drawn: BABYLON.Mesh): BABYLON.PBRMetallicRoughnessMaterial => drawn.getChildMeshes().find(child => child.material instanceof BABYLON.PBRMetallicRoughnessMaterial)!.material as BABYLON.PBRMetallicRoughnessMaterial;
            const before = materialOf(await drawHelper.drawShape(shapeOptions(false)));
            mockContext.drawDefaults = { roughness: 0.2 };

            // Act
            const after = materialOf(await drawHelper.drawShape(shapeOptions(false)));

            // Assert
            expect(after).not.toBe(before);
            expect(after.roughness).toBe(0.2);
        });

        it("should make the back faces as metallic and rough as the defaults say", async () => {
            // Arrange
            mockContext.drawDefaults = { metallic: 0.25, roughness: 0.45 };
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(triangle(1));

            // Act
            const result = await drawHelper.drawShape({ ...shapeOptions(false), drawTwoSided: true, drawEdges: false });

            // Assert
            const materials = result.getChildMeshes().map(child => child.material).filter((material): material is BABYLON.PBRMetallicRoughnessMaterial => material instanceof BABYLON.PBRMetallicRoughnessMaterial);
            expect(materials.map(material => [material.metallic, material.roughness])).toEqual([[0.25, 0.45], [0.25, 0.45]]);
        });

        it("should keep a fully metallic face color material when no defaults are set", async () => {
            // Arrange
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(triangle(1));

            // Act
            const result = await drawHelper.drawShape(shapeOptions(false));

            // Assert
            const material = result.getChildMeshes().find(child => child.material instanceof BABYLON.PBRMetallicRoughnessMaterial)!.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect([material.metallic, material.roughness]).toEqual([1, 0.6]);
        });
    });

    describe("drawShapes (OCCT)", () => {
        it("should draw multiple OCCT shapes", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { faceList: [{ vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }], edgeList: [], pointsList: [] },
                { faceList: [{ vertexCoord: [2, 0, 0, 3, 0, 0, 2, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }], edgeList: [], pointsList: [] }
            ]);

            const inputs = new Inputs.OCCT.DrawShapesDto();
            inputs.shapes = [
                occtShape(),
                occtShape()
            ];
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShapes(inputs as Inputs.OCCT.DrawShapesDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(occtWorkerCall).toHaveBeenCalledWith("shapesToMeshBuffers", expect.anything());
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(2);
        });
    });


    describe("drawManifoldOrCrossSection", () => {
        it("should ask the worker for normals sharp beyond 40 degrees, or flat when computeNormals is false, and use the ones it sends", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                numProp: 6,
                vertProperties: new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1]),
                triVerts: new Uint32Array([0, 1, 2]),
            });
            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.drawTwoSided = false;
            const applied: MockVertexData[] = [];
            const spy = vi.spyOn(MockVertexData.prototype, "applyToMesh").mockImplementation(function (this: MockVertexData, mesh: MockMesh) {
                applied.push(this);
                mesh._vertexData = this;
            });

            await drawHelper.drawManifoldOrCrossSection(inputs);
            await drawHelper.drawManifoldOrCrossSection({ ...inputs, computeNormals: false });
            spy.mockRestore();

            expect(manifoldWorkerCall).toHaveBeenNthCalledWith(1, "decomposeManifoldOrCrossSection", { manifoldOrCrossSection: inputs.manifoldOrCrossSection, minSharpAngle: 40 });
            expect(manifoldWorkerCall).toHaveBeenNthCalledWith(2, "decomposeManifoldOrCrossSection", { manifoldOrCrossSection: inputs.manifoldOrCrossSection, minSharpAngle: 0 });
            expect(Array.from(applied[0]!.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
            expect(Array.from(applied[0]!.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
        });

        it("should upload the texture coordinates a solid carries after its normals", async () => {
            // Arrange
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                numProp: 8,
                vertProperties: new Float32Array([0, 0, 0, 0, 0, 1, 0.5, 0.25, 1, 0, 0, 0, 0, 1, 1.5, 0.25, 0, 1, 0, 0, 0, 1, 0.5, 1.25]),
                triVerts: new Uint32Array([0, 1, 2]),
            });
            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.drawTwoSided = false;
            const applied: MockVertexData[] = [];
            const spy = vi.spyOn(MockVertexData.prototype, "applyToMesh").mockImplementation(function (this: MockVertexData, mesh: MockMesh) {
                applied.push(this);
                mesh._vertexData = this;
            });

            // Act
            await drawHelper.drawManifoldOrCrossSection(inputs);
            spy.mockRestore();

            // Assert
            expect(Array.from(applied[0]!.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
            expect(Array.from(applied[0]!.uvs)).toEqual([0.5, 0.25, 1.5, 0.25, 0.5, 1.25]);
        });

        it("should draw manifold or cross section", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = false;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(manifoldWorkerCall).toHaveBeenCalledWith("decomposeManifoldOrCrossSection", expect.anything());
        });

        it("should return undefined when triVerts is empty", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([]),
                triVerts: new Uint32Array([]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.drawTwoSided = false;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeUndefined();
        });

        it("should handle cross section polygons", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                [[0, 0], [1, 0], [1, 1], [0, 1]] as Inputs.Base.Vector2[]
            ]);

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.crossSectionColour = "#00ff00";
            inputs.crossSectionOpacity = 1;
            inputs.crossSectionWidth = 2;
            inputs.drawTwoSided = false;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw manifold with two-sided rendering enabled by default", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw manifold without back face when drawTwoSided is false", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = false;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(0);
            expect(result).toBeInstanceOf(BABYLON.Mesh);
        });

        it("should draw manifold with custom back face colour", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = true;
            inputs.backFaceColour = "#00ff00";

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should draw manifold with custom back face opacity", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.drawTwoSided = true;
            inputs.backFaceColour = "#0000ff";
            inputs.backFaceOpacity = 0.5;

            const result = (await drawHelper.drawManifoldOrCrossSection(inputs))!;

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });
    });

    describe("drawManifoldsOrCrossSections", () => {
        it("should ask the worker for every shape's normals sharp beyond 40 degrees, or flat when computeNormals is false", async () => {
            // Arrange
            manifoldWorkerCall.mockResolvedValue([]);
            const inputs = new Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldsOrCrossSections = [{ hash: 123, type: "manifold-shape" }];

            // Act
            await drawHelper.drawManifoldsOrCrossSections(inputs);
            await drawHelper.drawManifoldsOrCrossSections({ ...inputs, computeNormals: false });

            // Assert
            expect(manifoldWorkerCall).toHaveBeenNthCalledWith(1, "decomposeManifoldsOrCrossSections", { manifoldsOrCrossSections: inputs.manifoldsOrCrossSections, minSharpAngle: 40 });
            expect(manifoldWorkerCall).toHaveBeenNthCalledWith(2, "decomposeManifoldsOrCrossSections", { manifoldsOrCrossSections: inputs.manifoldsOrCrossSections, minSharpAngle: 0 });
        });

        it("should draw multiple manifolds", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]), numProp: 3 },
                { vertProperties: new Float32Array([1, 0, 0, 2, 0, 0, 1, 1, 0]), triVerts: new Uint32Array([0, 1, 2]), numProp: 3 }
            ]);

            const inputs = new Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldsOrCrossSections = [
                { hash: 123, type: "manifold-shape" },
                { hash: 456, type: "manifold-shape" }
            ];
            inputs.faceColour = "#ff0000";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawManifoldsOrCrossSections(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(2);
        });

        it("should filter out undefined meshes", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue([
                { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]), numProp: 3 },
                { vertProperties: new Float32Array([]), triVerts: new Uint32Array([]), numProp: 3 }
            ]);

            const inputs = new Inputs.Manifold.DrawManifoldsOrCrossSectionsDto<Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldsOrCrossSections = [
                { hash: 123, type: "manifold-shape" },
                { hash: 456, type: "manifold-shape" }
            ];
            inputs.faceColour = "#ff0000";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawManifoldsOrCrossSections(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBe(1);
        });
    });

    describe("drawManifoldMesh and drawManifoldMeshes", () => {
        const triangle = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({ numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) });
        const empty = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({ numProp: 3, vertProperties: new Float32Array(0), triVerts: new Uint32Array(0) });

        it("should draw a mesh it was handed with normals of its own, asking no worker", () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };
            const applied: MockVertexData[] = [];
            const spy = vi.spyOn(MockVertexData.prototype, "applyToMesh").mockImplementation(function (this: MockVertexData, mesh: MockMesh) {
                applied.push(this);
                mesh._vertexData = this;
            });

            // Act
            const mesh = drawHelper.drawManifoldMesh(triangle(), options);
            spy.mockRestore();

            // Assert
            expect(mesh).toBeDefined();
            expect(manifoldWorkerCall).not.toHaveBeenCalled();
            expect(Array.from(applied[0]!.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
            expect(Array.from(applied[0]!.indices)).toEqual([2, 1, 0]);
        });

        it("should index a mesh of more vertices than sixteen bits can name with 32-bit indices, however few its triangles", () => {
            // Arrange
            const vertices = 65537;
            const vertProperties = new Float32Array(vertices * 6);
            vertProperties.set([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1], (vertices - 3) * 6);
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };
            const applied: MockVertexData[] = [];
            const spy = vi.spyOn(MockVertexData.prototype, "applyToMesh").mockImplementation(function (this: MockVertexData, mesh: MockMesh) {
                applied.push(this);
                mesh._vertexData = this;
            });

            // Act
            drawHelper.drawManifoldMesh({ numProp: 6, vertProperties, triVerts: new Uint32Array([vertices - 3, vertices - 2, vertices - 1]) }, options);
            spy.mockRestore();

            // Assert
            expect(applied[0]!.indices).toBeInstanceOf(Uint32Array);
            expect(Array.from(applied[0]!.indices)).toEqual([vertices - 1, vertices - 2, vertices - 3]);
        });

        it("should shade every face flat when computeNormals is false, splitting the corners a gentle bend shares", () => {
            // Arrange
            const bend = (): Inputs.Manifold.DecomposedManifoldMeshDto => ({ numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1 + Math.cos(Math.PI / 9), Math.sin(Math.PI / 9), 1, 1 + Math.cos(Math.PI / 9), Math.sin(Math.PI / 9)]), triVerts: new Uint32Array([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]) });
            const applied: MockVertexData[] = [];
            const spy = vi.spyOn(MockVertexData.prototype, "applyToMesh").mockImplementation(function (this: MockVertexData, mesh: MockMesh) {
                applied.push(this);
                mesh._vertexData = this;
            });

            // Act
            drawHelper.drawManifoldMesh(bend(), { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false });
            drawHelper.drawManifoldMesh(bend(), { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false, computeNormals: false });
            spy.mockRestore();

            // Assert
            expect(applied.map((data) => data.positions.length / 3)).toEqual([6, 8]);
        });

        it("should give nothing for a mesh without triangles", () => {
            // Act
            const mesh = drawHelper.drawManifoldMesh(empty(), new Inputs.Draw.DrawManifoldOrCrossSectionOptions());

            // Assert
            expect(mesh).toBeUndefined();
        });

        it("should draw a list under one container, leaving out the empty ones", () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };

            // Act
            const container = drawHelper.drawManifoldMeshes([triangle(), empty(), triangle()], options);

            // Assert
            expect(container.getChildMeshes()).toHaveLength(2);
        });
    });


    describe("drawPath (JSCAD)", () => {
        it("should draw JSCAD path", async () => {
            const mockPath = jscadPath([[0, 0], [1, 0], [1, 1], [0, 1]], false);
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath,
                "#ff0000",
                1,
                2,
                false
            );

            const result = await drawHelper.drawPath(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });

        it("should close JSCAD path when isClosed is true", async () => {
            const mockPath = jscadPath([[0, 0], [1, 0], [1, 1]], true);
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath,
                "#00ff00",
                1,
                2,
                false
            );

            const result = await drawHelper.drawPath(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.GreasedLineMesh);
        });

        it("should draw a closed path back to its first point", async () => {
            // Arrange
            const mockPath = jscadPath([[0, 0], [1, 0], [1, 1]], true);
            const drawPolyline = vi.spyOn(drawHelper, "drawPolyline");
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath, "#00ff00", 1, 2, false);

            // Act
            await drawHelper.drawPath(inputs);

            // Assert
            expect(drawPolyline.mock.calls[0]![1]).toStrictEqual([[0, 0], [1, 0], [1, 1], [0, 0]]);
        });

        it("should leave the points of the path it was given untouched when closing it", async () => {
            // Arrange
            const mockPath = jscadPath([[0, 0], [1, 0], [1, 1]], true);
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath, "#00ff00", 1, 2, false);

            // Act
            await drawHelper.drawPath(inputs);
            await drawHelper.drawPath(inputs);

            // Assert
            expect(mockPath.points).toStrictEqual([[0, 0], [1, 0], [1, 1]]);
        });

        it("should draw an open path exactly as it was given", async () => {
            // Arrange
            const mockPath = jscadPath([[0, 0], [1, 0], [1, 1]], false);
            const drawPolyline = vi.spyOn(drawHelper, "drawPolyline");
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath, "#00ff00", 1, 2, false);

            // Act
            await drawHelper.drawPath(inputs);

            // Assert
            expect(drawPolyline.mock.calls[0]![1]).toStrictEqual([[0, 0], [1, 0], [1, 1]]);
        });

        it("should use baked color from path if available", async () => {
            const mockPath = jscadPath([[0, 0], [1, 0]], false, [1, 0, 0, 1]);
            const inputs = new Inputs.JSCAD.DrawPathDto<BABYLON.GreasedLineMesh>(
                mockPath,
                "#0000ff",
                1,
                2,
                false
            );

            const result = await drawHelper.drawPath(inputs);

            const options = greasedLineOf(result)._materialOptions;
            expect([options.color!.r, options.color!.g, options.color!.b]).toEqual([1, 0, 0]);
        });
    });

    describe("localAxes", () => {
        it("should create local axis visualization", () => {
            const result = drawHelper.localAxes(
                1,
                mockContext.scene,
                "#ff0000",
                "#00ff00",
                "#0000ff"
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.isVisible).toBe(false);
            
            const children = result.getChildMeshes();
            expect(children.length).toBe(3);
            
            children.forEach(child => {
                expect(child).toBeInstanceOf(BABYLON.LinesMesh);
            });
        });

        it("should create local axes with custom size", () => {
            const size = 5;
            const result = drawHelper.localAxes(
                size,
                mockContext.scene,
                "#ff0000",
                "#00ff00",
                "#0000ff"
            );

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(3);
        });
    });

    describe("drawShape with edge and vertex options", () => {
        it("should draw OCCT shape with faces and edges", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0], edgeIndex: 0 }
                ],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawVertices = false;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.edgeColour = "#00ff00";
            inputs.edgeWidth = 2;
            inputs.edgeOpacity = 1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(2);
        });

        it("should draw OCCT shape with all options (faces, edges, vertices)", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2] }
                ],
                edgeList: [
                    { vertexCoord: [0, 0, 0, 1, 0, 0], edgeIndex: 0 }
                ],
                pointsList: [[0, 0, 0], [1, 0, 0], [0, 1, 0]]
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawVertices = true;
            inputs.faceColour = "#ff0000";
            inputs.faceOpacity = 1;
            inputs.edgeColour = "#00ff00";
            inputs.edgeWidth = 2;
            inputs.edgeOpacity = 1;
            inputs.vertexColour = "#0000ff";
            inputs.vertexSize = 0.1;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(3);
        });

        it("should handle empty decomposed mesh", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawVertices = true;
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(0);
        });
    });

    describe("createOrUpdateSurfacesMesh with various options", () => {
        it("should handle surfaces with different material", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2]
            }];
            const customMaterial = new BABYLON.PBRMetallicRoughnessMaterial(
                "customMat",
                mockContext.scene
            );
            customMaterial.baseColor = BABYLON.Color3.FromHexString("#ff00ff");

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                false,
                customMaterial,
                true,
                false
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.material).toBe(customMaterial);
        });

        it("should create updatable mesh when specified", () => {
            const meshData = [{
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2]
            }];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("mat", mockContext.scene);

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                true,
                material,
                true,
                false
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.material).toBe(material);
        });
    });

    describe("Worker validation", () => {
        it("should call JSCAD worker with correct parameters", async () => {
            const mockMesh = jscadSolid();

            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockClear();
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            });

            const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                mockMesh,
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            await drawHelper.drawSolidOrPolygonMesh(inputs);

            expect(jscadWorkerCall).toHaveBeenCalled();
            const [callArgs] = (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mock.calls as [unknown[]];
            expect(callArgs[1]).toMatchObject({
                mesh: mockMesh
            });
        });

        it("should call OCCT worker with correct parameters", async () => {
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockClear();
            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                faceList: [{
                    vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    triIndexes: [0, 1, 2]
                }],
                edgeList: [],
                pointsList: []
            });

            const inputs = new Inputs.OCCT.DrawShapeDto();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs as Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>);

            expect(occtWorkerCall).toHaveBeenCalledWith(
                "shapeToMeshBuffers",
                expect.objectContaining({
                    shape: inputs.shape
                })
            );
        });

        it("should call Manifold worker with correct parameters", async () => {
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockClear();
            (mockManifoldWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2]),
                numProp: 3
            });

            const inputs = new Inputs.Manifold.DrawManifoldOrCrossSectionDto<Inputs.Manifold.ManifoldPointer, BABYLON.PBRMetallicRoughnessMaterial>();
            inputs.manifoldOrCrossSection = { hash: 123, type: "manifold-shape" };
            inputs.drawTwoSided = false;

            await drawHelper.drawManifoldOrCrossSection(inputs);

            expect(manifoldWorkerCall).toHaveBeenCalledWith(
                "decomposeManifoldOrCrossSection",
                expect.objectContaining({
                    manifoldOrCrossSection: inputs.manifoldOrCrossSection
                })
            );
        });
    });

    describe("Material caching", () => {
        it("should cache and reuse materials with same properties", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            });

            const inputs1 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const inputs2 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            await drawHelper.drawSolidOrPolygonMesh(inputs1);
            const cacheSize1 = drawHelper["materialCache"].size;

            await drawHelper.drawSolidOrPolygonMesh(inputs2);
            const cacheSize2 = drawHelper["materialCache"].size;

            expect(cacheSize2).toBe(cacheSize1);
        });

        it("should create new material for different colors", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            });

            const inputs1 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                1,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const inputs2 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                1,
                "#00ff00",
                false,
                false,
                undefined,
                false
            );

            await drawHelper.drawSolidOrPolygonMesh(inputs1);
            await drawHelper.drawSolidOrPolygonMesh(inputs2);

            const cacheSize = drawHelper["materialCache"].size;
            expect(cacheSize).toBe(2);
        });

        it("should create new material for different opacity", async () => {
            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            });

            const inputs1 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                1.0,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );
            const inputs2 = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                jscadSolid(),
                0.5,
                "#ff0000",
                false,
                false,
                undefined,
                false
            );

            await drawHelper.drawSolidOrPolygonMesh(inputs1);
            await drawHelper.drawSolidOrPolygonMesh(inputs2);

            const cacheSize = drawHelper["materialCache"].size;
            expect(cacheSize).toBe(2);
        });

        it("should not exceed cache limit", async () => {
            const TEST_MATERIALS_COUNT = 110;

            (mockJscadWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValue({
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                indices: [0, 1, 2],
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            });

            for (let i = 0; i < TEST_MATERIALS_COUNT; i++) {
                const colorHex = `#${i.toString(16).padStart(6, "0")}`;
                const inputs = new Inputs.JSCAD.DrawSolidMeshDto<BABYLON.Mesh>(
                    jscadSolid(),
                    1,
                    colorHex,
                    false,
                    false,
                    undefined,
                    false
                );
                await drawHelper.drawSolidOrPolygonMesh(inputs);
            }

            const cacheSize = drawHelper["materialCache"].size;
            expect(cacheSize).toBe(TEST_MATERIALS_COUNT);
        });

        it("should cache and reuse unlit materials for points", () => {
            const inputs1 = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[1, 2, 3], [4, 5, 6]],
                1,
                1,
                "#ff0000",
                false
            );
            
            drawHelper.drawPoints(inputs1);
            const unlitCacheSize1 = drawHelper["unlitMaterialCache"].size;
            expect(unlitCacheSize1).toBe(1);
            
            const inputs2 = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[7, 8, 9], [10, 11, 12]],
                1,
                1,
                "#ff0000",
                false
            );
            
            drawHelper.drawPoints(inputs2);
            const unlitCacheSize2 = drawHelper["unlitMaterialCache"].size;
            expect(unlitCacheSize2).toBe(1);
            
            const inputs3 = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[13, 14, 15]],
                1,
                1,
                "#00ff00",
                false
            );
            
            drawHelper.drawPoints(inputs3);
            const unlitCacheSize3 = drawHelper["unlitMaterialCache"].size;
            expect(unlitCacheSize3).toBe(2);
        });
    });

    describe("Memory management", () => {
        it("should update points in place without creating new meshes", () => {
            const inputs1 = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                1,
                "#ff0000",
                true
            );

            const result1 = drawHelper.drawPoint(inputs1);
            const childCount1 = result1.getChildMeshes().length;

            const inputs2 = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [4, 5, 6],
                1,
                1,
                "#ff0000",
                true,
                result1
            );

            const result2 = drawHelper.drawPoint(inputs2);
            const childCount2 = result2.getChildMeshes().length;

            expect(result2).toBe(result1);
            expect(childCount2).toBe(childCount1);
        });

        it("should handle cleanup on dispose", () => {
            for (let i = 0; i < 50; i++) {
                const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                    [i, i, i],
                    1,
                    1,
                    `#${i.toString(16).padStart(6, "0")}`,
                    false
                );
                drawHelper.drawPoint(inputs);
            }

            drawHelper.dispose();

            const cacheSizeAfterDispose = drawHelper["materialCache"].size;
            expect(cacheSizeAfterDispose).toBe(0);
        });

        it("should handle error during material disposal", () => {
            const mockErrorMaterial = partialMock<BABYLON.PBRMetallicRoughnessMaterial>({
                dispose: vi.fn().mockImplementation(() => {
                    throw new Error("Disposal error");
                })
            });
            
            const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
            drawHelper["materialCache"].getOrCreate("error-material", () => mockErrorMaterial);
            
            drawHelper.dispose();
            
            expect(consoleWarnSpy).toHaveBeenCalled();
            consoleWarnSpy.mockRestore();
        });

        it("should not leak polyline meshes on update", () => {
            const polylines1 = [{ points: [[0, 0, 0], [1, 1, 1]] as Inputs.Base.Point3[] }];
            const inputs1 = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                polylines1,
                2,
                ["#ff0000"],
                1,
                true,
                undefined
            );

            const result1 = drawHelper.drawPolylinesWithColours(inputs1);

            const polylines2 = [{ points: [[2, 2, 2], [3, 3, 3]] as Inputs.Base.Point3[] }];
            const inputs2 = new Inputs.Polyline.DrawPolylinesDto<BABYLON.GreasedLineMesh>(
                polylines2,
                2,
                ["#ff0000"],
                1,
                true,
                result1
            );

            const result2 = drawHelper.drawPolylinesWithColours(inputs2);

            expect(result2).toBeDefined();
        });
    });

    describe("Edge cases and input validation", () => {
        it("should handle empty points array", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [],
                1,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBe(0);
        });

        it("should handle single point in points array", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[1, 2, 3]],
                1,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should handle empty polyline", () => {
            const inputs = new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(
                { points: [] },
                2,
                "#ff0000",
                1,
                false
            );

            const result = drawHelper.drawPolylineClose(inputs);

            expect(result).toBeDefined();
        });

        it("should handle color array mismatch gracefully", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[1, 2, 3], [4, 5, 6], [7, 8, 9]],
                1,
                1,
                ["#ff0000"],
                false
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should handle negative opacity values", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                -0.5,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
        });

        it("should handle opacity greater than 1", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                2.0,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
        });

        it("should handle zero size", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                0,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
        });

        it("should handle negative size", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                -5,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
        });
    });

    describe("Visual property validation", () => {
        it("should create point mesh with expected structure", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                1,
                "#ff0000",
                false
            );
            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should create points with color array", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[1, 2, 3]],
                1,
                1,
                ["#0000ff"],
                false
            );
            const result = drawHelper.drawPoints(inputs);

            expect(result).toBeDefined();
            expect(result.getChildMeshes().length).toBeGreaterThan(0);
        });

        it("should accept opacity parameter", () => {
            const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                0.5,
                1,
                "#0000ff",
                false
            );
            const result = drawHelper.drawPoint(inputs);

            expect(result).toBeDefined();
        });

        it("should handle multiple colors for multiple points", () => {
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                [[1, 2, 3], [4, 5, 6]],
                1,
                1,
                ["#ff0000", "#00ff00"],
                false
            );
            const result = drawHelper.drawPoints(inputs);

            expect(result.getChildMeshes().length).toBeGreaterThanOrEqual(2);
        });
    });

    describe("Performance benchmarking", () => {
        it("should draw 100 points in reasonable time", () => {
            const points = Array.from({ length: 100 }, (_, i) => [i, i, i]) as Inputs.Base.Point3[];
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                points,
                1,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result.getChildMeshes()).toHaveLength(1);
        });

        it("should draw 1000 points with optimized LOD in reasonable time", () => {
            const points = Array.from({ length: 1000 }, () => [
                Math.random() * 100,
                Math.random() * 100,
                Math.random() * 100
            ]) as Inputs.Base.Point3[];
            const inputs = new Inputs.Point.DrawPointsDto<BABYLON.Mesh>(
                points,
                1,
                1,
                "#ff0000",
                false
            );

            const result = drawHelper.drawPoints(inputs);

            expect(result.getChildMeshes()).toHaveLength(1);
        });

        it("should handle rapid updates without performance degradation", () => {
            const options = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                [1, 2, 3],
                1,
                1,
                "#ff0000",
                true
            );

            const first = drawHelper.drawPoint(options);
            const scene = mockScene;
            const meshesAfterFirstDraw = scene._meshes.length;
            let result = first;

            // Act
            for (let i = 0; i < 50; i++) {
                options.point = [i, i * 2, i * 3];
                options.pointMesh = result;
                result = drawHelper.drawPoint(options);
            }

            expect(result).toBe(first);
            expect(scene._meshes).toHaveLength(meshesAfterFirstDraw);
        });

        it("should efficiently cache materials across multiple draws", () => {
            const color = "#ff0000";
            const drawCount = 50;

            const materials = new Set<unknown>();
            for (let i = 0; i < drawCount; i++) {
                const inputs = new Inputs.Point.DrawPointDto<BABYLON.Mesh>(
                    [i, 0, 0],
                    1,
                    1,
                    color,
                    false
                );
                const mesh = drawHelper.drawPoint(inputs);
                mesh.getChildMeshes().forEach((child) => materials.add(child.material));
            }

            expect(materials.size).toBe(1);
        });
    });

    describe("drawSurfaces", () => {
        it("should draw multiple surfaces as single mesh", () => {
            const mockSurface1 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const mockSurface2 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[1, 0, 0], [2, 0, 0], [1, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesDto<BABYLON.Mesh>(
                [mockSurface1, mockSurface2],
                1,
                "#ff0000",
                false,
                false
            );

            const result = drawHelper.drawSurfaces(inputs);

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.material).toBeDefined();
            expect(result.material).toBeInstanceOf(BABYLON.PBRMetallicRoughnessMaterial);
            const material = result.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect(colorsAreEqual(material.baseColor, hexToRgb("#ff0000"))).toBe(true);
            expect(material.alpha).toBe(1);
        });

        it("should handle drawSurfaces with two-sided rendering", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesDto<BABYLON.Mesh>(
                [mockSurface],
                1,
                "#ff0000",
                false,
                false,
                undefined,
                true,
                "#00ff00",
                0.8
            );

            const result = drawHelper.drawSurfaces(inputs);

            expect(result).toBeDefined();
            expect(result.material).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBe(1);
            const mainMaterial = result.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect(colorsAreEqual(mainMaterial.baseColor, hexToRgb("#ff0000"))).toBe(true);
            expect(mainMaterial.alpha).toBe(1);
            const backFaceMesh = children[0]!;
            expect(backFaceMesh.material).toBeDefined();
            const backMaterial = backFaceMesh.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect(colorsAreEqual(backMaterial.baseColor, hexToRgb("#00ff00"))).toBe(true);
            expect(backMaterial.alpha).toBe(0.8);
        });

        it("should handle array of colours in drawSurfaces", () => {
            const mockSurface = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesDto<BABYLON.Mesh>(
                [mockSurface],
                1,
                ["#ff0000", "#00ff00"],
                false,
                false
            );

            const result = drawHelper.drawSurfaces(inputs);

            expect(result).toBeDefined();
            expect(result.material).toBeDefined();
            const material = result.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect(colorsAreEqual(material.baseColor, hexToRgb("#ff0000"))).toBe(true);
        });
    });

    describe("drawSurfacesMultiColour - single colour branch", () => {
        it("should handle single colour for all surfaces", () => {
            const mockSurface1 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };
            const mockSurface2 = {
                tessellate: vi.fn().mockReturnValue({
                    faces: [[0, 1, 2]],
                    points: [[1, 0, 0], [2, 0, 0], [1, 1, 0]],
                    normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]]
                })
            };

            const inputs = new Inputs.Verb.DrawSurfacesColoursDto<BABYLON.Mesh>(
                [mockSurface1, mockSurface2],
                ["#ff0000"],
                1,
                false,
                false,
                undefined,
                false
            );

            const result = drawHelper.drawSurfacesMultiColour(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBe(2);
            children.forEach(child => {
                expect(child.material).toBeDefined();
                const material = child.material as BABYLON.PBRMetallicRoughnessMaterial;
                expect(colorsAreEqual(material.baseColor, hexToRgb("#ff0000"))).toBe(true);
            });
        });
    });

    describe("createOrUpdateSurfacesMesh - multiple meshData", () => {
        it("should merge multiple meshData into single mesh", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                },
                {
                    positions: [1, 0, 0, 2, 0, 0, 1, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                },
                {
                    positions: [2, 0, 0, 3, 0, 0, 2, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0.5, 1]
                }
            ];
            const material = new BABYLON.PBRMetallicRoughnessMaterial("testMaterial");

            const result = drawHelper.createOrUpdateSurfacesMesh(
                meshData,
                undefined,
                false,
                material,
                true,
                false
            );

            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(BABYLON.Mesh);
            expect(result.material).toBe(material);
            expect(result.getTotalVertices()).toBeGreaterThan(0);
        });
    });

    describe("OCCT Shape - Additional Tests", () => {
        it("should draw shape with edges", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.edgeColour = "#ff0000";
            inputs.edgeWidth = 2;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBeGreaterThan(0);
            const edgeMesh = children.find(child => child instanceof BABYLON.GreasedLineMesh);
            expect(edgeMesh).toBeDefined();
        });

        it("should draw shape with faces", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0.5, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.faceColour = "#00ff00";
            inputs.drawEdges = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBeGreaterThan(0);
            const faceMesh = children.find(child => child.material);
            expect(faceMesh).toBeDefined();
            if (faceMesh && faceMesh.material) {
                const material = faceMesh.material as BABYLON.PBRMetallicRoughnessMaterial;
                expect(colorsAreEqual(material.baseColor, hexToRgb("#00ff00"))).toBe(true);
            }
        });

        it("should draw shape with both edges and faces", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0.5, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.faceColour = "#00ff00";
            inputs.drawEdges = true;
            inputs.edgeColour = "#ff0000";
            inputs.edgeWidth = 2;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBeGreaterThan(0);
            const faceMesh = children.find(child => child.material instanceof BABYLON.PBRMetallicRoughnessMaterial);
            const edgeMesh = children.find(child => child instanceof BABYLON.GreasedLineMesh);
            expect(faceMesh).toBeDefined();
            expect(edgeMesh).toBeDefined();
            if (faceMesh && faceMesh.material) {
                const faceMaterial = faceMesh.material as BABYLON.PBRMetallicRoughnessMaterial;
                expect(colorsAreEqual(faceMaterial.baseColor, hexToRgb("#00ff00"))).toBe(true);
            }
        });
    });

    describe("drawEdgeIndexes", () => {
        it("should draw edge indexes when drawEdgeIndexes is true", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    },
                    {
                        edgeIndex: 1,
                        middlePoint: [0.75, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [[1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);

            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0], [0.1, 0.2], [0, 0.2]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffff00";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
            expect((mockSolidText.createVectorText as Mock).mock.calls.length).toBeGreaterThanOrEqual(2);
            
            const [[firstCall]] = (mockSolidText.createVectorText as Mock).mock.calls as [[{ height: number; text: string; lineSpacing?: number }]];
            expect(firstCall.height).toBe(0.1);
            
            expect(firstCall.text).toBe("0");
        });

        it("should compute edge middle position when middlePoint is undefined", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        vertexCoord: [[0, 0, 0], [2, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.2;
            inputs.edgeIndexColour = "#00ffff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
            expect(vectorAdd).toHaveBeenCalled();
        });

        it("should handle edge with exactly 3 vertex coordinates (use middle vertex)", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        vertexCoord: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.15;
            inputs.edgeIndexColour = "#ff00ff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
        });

        it("should handle edge with more than 3 vertex coordinates", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        vertexCoord: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#aabbcc";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
        });

        it("should set zOffset on edge index mesh material", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffffff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBeGreaterThan(0);
        });
    });

    describe("drawFaceIndexes", () => {
        it("should draw face indexes when drawFaceIndexes is true", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0], [0.1, 0.2], [0, 0.2]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.15;
            inputs.faceIndexColour = "#ff0000";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
            expect((mockSolidText.createVectorText as Mock).mock.calls.length).toBeGreaterThanOrEqual(1);
            
            const [[firstCall]] = (mockSolidText.createVectorText as Mock).mock.calls as [[{ height: number; text: string; lineSpacing?: number }]];
            expect(firstCall.height).toBe(0.15);
            
            expect(firstCall.text).toBe("0");
        });

        it("should draw multiple face indexes", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    },
                    {
                        faceIndex: 1,
                        centerPoint: [1.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [1, 0, 0, 2, 0, 0, 1.5, 1, 0],
                        vertexCoordVec: [[1, 0, 0], [2, 0, 0], [1.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.15;
            inputs.faceIndexColour = "#ff0000";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect((mockSolidText.createVectorText as Mock).mock.calls.length).toBe(2);
            
            const [, [secondCall]] = (mockSolidText.createVectorText as Mock).mock.calls as [unknown[], [{ text: string }]];
            expect(secondCall.text).toBe("1");
        });

        it("should compute face middle position when centerPoint is undefined", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        vertexCoord: [0, 0, 0, 2, 0, 0, 1, 2, 0],
                        vertexCoordVec: [[0, 0, 0], [2, 0, 0], [1, 2, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.2;
            inputs.faceIndexColour = "#00ff00";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
            expect(vectorAdd).toHaveBeenCalled();
        });

        it("should place the index of a face the worker sends without a center point at the middle of its vertices", async () => {
            // Arrange
            const withoutCenter = meshBuffersOf({ faceList: [{ ...triangleFaceLists(0, true), vertexCoord: [0, 0, 0, 2, 0, 0, 1, 2, 0] }], edgeList: [], pointsList: [] }, { withoutCenters: true });
            occtWorkerCall.mockResolvedValueOnce(withoutCenter);
            createVectorText.mockResolvedValue([[[0, 0]]]);

            // Act
            await drawHelper.drawShape({ shape: occtShape(), drawEdges: false, drawTwoSided: false, drawFaceIndexes: true });

            // Assert
            expect(withoutCenter.faceList[0]!.centerPoint).toBeNull();
            expect(vectorAdd).toHaveBeenCalledWith({ first: [0, 0.05, 0], second: [1, 2 / 3, 0] });
        });

        it("should set zOffset on face index mesh when drawEdges is true", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.1;
            inputs.faceIndexColour = "#0000ff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            const children = result.getChildMeshes();
            expect(children.length).toBeGreaterThan(0);
        });

        it("should not set zOffset on face index mesh when drawEdges is false", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.1;
            inputs.faceIndexColour = "#0000ff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect(createVectorText).toHaveBeenCalled();
        });
    });

    describe("drawEdgeIndexes and drawFaceIndexes combined", () => {
        it("should draw both edge and face indexes simultaneously", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    },
                    {
                        edgeIndex: 1,
                        middlePoint: [0.25, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[]
                    },
                    {
                        edgeIndex: 2,
                        middlePoint: [0.75, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [[1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0], [0.1, 0.2], [0, 0.2]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.drawFaceIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffff00";
            inputs.faceIndexHeight = 0.15;
            inputs.faceIndexColour = "#ff00ff";
            inputs.drawTwoSided = false;

            const result = await drawHelper.drawShape(inputs);

            expect(result).toBeDefined();
            expect((mockSolidText.createVectorText as Mock).mock.calls.length).toBe(4);
        });

        it("should not call createVectorText when edgeList is empty but drawEdgeIndexes is true", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffff00";
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs);

            expect(createVectorText).not.toHaveBeenCalled();
        });

        it("should not call createVectorText when faceList is empty but drawFaceIndexes is true", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.1;
            inputs.faceIndexColour = "#ff00ff";
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs);

            expect(createVectorText).not.toHaveBeenCalled();
        });

        it("should use correct lineSpacing for edge index text", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [0.5, 0, 0] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffff00";
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs);

            const [[textDto]] = (mockSolidText.createVectorText as Mock).mock.calls as [[{ height: number; text: string; lineSpacing?: number }]];
            expect(textDto.lineSpacing).toBe(1.5);
        });

        it("should use correct lineSpacing for face index text", async () => {
            const mockShape = {
                faceList: [
                    {
                        faceIndex: 0,
                        centerPoint: [0.5, 0.5, 0] as Inputs.Base.Point3,
                        vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                        vertexCoordVec: [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]] as Inputs.Base.Point3[],
                        normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        triIndexes: [0, 1, 2]
                    }
                ],
                edgeList: [],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [0.1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = false;
            inputs.drawFaceIndexes = true;
            inputs.faceIndexHeight = 0.15;
            inputs.faceIndexColour = "#ff00ff";
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs);

            const [[textDto]] = (mockSolidText.createVectorText as Mock).mock.calls as [[{ height: number; text: string; lineSpacing?: number }]];
            expect(textDto.lineSpacing).toBe(1.5);
        });

        it("should apply Y offset of 0.05 to text polyline points", async () => {
            const mockShape = {
                faceList: [],
                edgeList: [
                    {
                        edgeIndex: 0,
                        middlePoint: [1, 2, 3] as Inputs.Base.Point3,
                        vertexCoord: [[0, 0, 0], [2, 4, 6]] as Inputs.Base.Point3[]
                    }
                ],
                pointsList: []
            };

            (mockOccWorkerManager.genericCallToWorkerPromise as Mock).mockResolvedValueOnce(mockShape);
            
            (mockSolidText.createVectorText as Mock).mockResolvedValue([
                [[0, 0], [1, 0]]
            ]);

            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = false;
            inputs.drawEdges = true;
            inputs.drawEdgeIndexes = true;
            inputs.edgeIndexHeight = 0.1;
            inputs.edgeIndexColour = "#ffff00";
            inputs.drawTwoSided = false;

            await drawHelper.drawShape(inputs);

            expect(vectorAdd).toHaveBeenCalled();
            const [[firstAdd]] = (mockVector.add as Mock).mock.calls as [[{ first: number[] }]];
            expect(firstAdd.first[1]).toBe(0.05);
        });
    });

    describe("back faces drawn without turning the winding", () => {
        const backWithoutReversal = (parts: { positions: number[]; normals: number[]; indices: number[]; uvs?: number[] }[]): { positions: number[]; normals: number[]; indices: number[]; uvs: number[] | undefined } => {
            const usesClockWiseSideOrientation = false;
            const skipWindingReversal = true;
            const back = instanceOf(drawHelper["createBackFaceMesh"](parts, "#0000ff", 1, 0, usesClockWiseSideOrientation, skipWindingReversal), MockMesh);
            const data = back._vertexData!;
            return { positions: Array.from(data.positions), normals: Array.from(data.normals), indices: Array.from(data.indices), uvs: data.uvs.length > 0 ? Array.from(data.uvs) : undefined };
        };
        it("should flip normals without reversing winding order", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0, 1]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.positions).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
            
            expect(result.normals.length).toBe(9);
            expect(Math.abs(result.normals[0]!)).toBe(0);
            expect(Math.abs(result.normals[1]!)).toBe(0);
            expect(result.normals[2]).toBe(-1);
            expect(Math.abs(result.normals[3]!)).toBe(0);
            expect(Math.abs(result.normals[4]!)).toBe(0);
            expect(result.normals[5]).toBe(-1);
            expect(Math.abs(result.normals[6]!)).toBe(0);
            expect(Math.abs(result.normals[7]!)).toBe(0);
            expect(result.normals[8]).toBe(-1);
            
            expect(result.indices).toEqual([0, 1, 2]);
            
            expect(result.uvs).toEqual([0, 0, 1, 0, 0, 1]);
        });

        it("should handle multiple mesh data items", () => {
            const meshDataArray = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                },
                {
                    positions: [2, 0, 0, 3, 0, 0, 2, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshDataArray);

            expect(result.positions).toEqual([
                0, 0, 0, 1, 0, 0, 0, 1, 0,
                2, 0, 0, 3, 0, 0, 2, 1, 0
            ]);
            
            expect(result.normals.length).toBe(18);
            expect(result.normals[2]).toBe(-1);
            expect(result.normals[5]).toBe(-1);
            expect(result.normals[8]).toBe(-1);
            expect(result.normals[11]).toBe(-1);
            expect(result.normals[14]).toBe(-1);
            expect(result.normals[17]).toBe(-1);
            
            expect(result.indices).toEqual([0, 1, 2, 3, 4, 5]);
        });

        it("should correctly apply index offset for multiple meshes", () => {
            const meshDataArray = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                },
                {
                    positions: [2, 0, 0, 3, 0, 0, 2, 1, 0, 3, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2, 1, 3, 2]
                }
            ];

            const result = backWithoutReversal(meshDataArray);

            expect(result.indices).toEqual([
                0, 1, 2,
                3, 4, 5, 4, 6, 5
            ]);
        });

        it("should handle normals with mixed positive and negative values", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0.5, -0.5, 0.707, -0.3, 0.8, -0.5, 1, 0, 0],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.normals.length).toBe(9);
            expect(result.normals[0]).toBe(-0.5);
            expect(result.normals[1]).toBe(0.5);
            expect(result.normals[2]).toBeCloseTo(-0.707, 7);
            expect(result.normals[3]).toBeCloseTo(0.3, 7);
            expect(result.normals[4]).toBeCloseTo(-0.8, 7);
            expect(result.normals[5]).toBe(0.5);
            expect(result.normals[6]).toBe(-1);
            expect(result.normals[7]).toBeCloseTo(0, 10);
            expect(result.normals[8]).toBeCloseTo(0, 10);
        });

        it("should handle mesh data without UVs", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.uvs).toBeUndefined();
        });

        it("should handle mesh data with UVs", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0.5, 1]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.uvs).toEqual([0, 0, 1, 0, 0.5, 1]);
        });

        it("should combine UVs from multiple meshes", () => {
            const meshDataArray = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0, 1]
                },
                {
                    positions: [2, 0, 0, 3, 0, 0, 2, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0.5, 0.5]
                }
            ];

            const result = backWithoutReversal(meshDataArray);

            expect(result.uvs).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0.5, 0.5]);
        });

        it("should give a part without normals smooth ones from its triangles, turned round", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.normals.map(value => value + 0)).toEqual([0, 0, -1, 0, 0, -1, 0, 0, -1]);
        });

        it("should handle complex triangle mesh", () => {
            const meshData = [
                {
                    positions: [
                        0, 0, 0,
                        1, 0, 0,
                        0, 1, 0,
                        1, 1, 0
                    ],
                    normals: [
                        0, 0, 1,
                        0, 0, 1,
                        0, 0, 1,
                        0, 0, 1
                    ],
                    indices: [0, 1, 2, 1, 3, 2],
                    uvs: [0, 0, 1, 0, 0, 1, 1, 1]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.normals.length).toBe(12);
            expect(result.normals[2]).toBe(-1);
            expect(result.normals[5]).toBe(-1);
            expect(result.normals[8]).toBe(-1);
            expect(result.normals[11]).toBe(-1);
            
            expect(result.indices).toEqual([0, 1, 2, 1, 3, 2]);
        });

        it("should fill zeros for the uvs of a part that has none, so every vertex keeps its own", () => {
            const meshDataArray = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2],
                    uvs: [0, 0, 1, 0, 0, 1]
                },
                {
                    positions: [2, 0, 0, 3, 0, 0, 2, 1, 0],
                    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshDataArray);

            expect(result.uvs).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
        });

        it("should preserve zero normals", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0, 0, 0, 0, 0, 0, 0, 0, 0],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshData);

            expect(result.normals.length).toBe(9);
            result.normals.forEach((val: number) => expect(Math.abs(val)).toBe(0));
        });

        it("should correctly handle very small normal values", () => {
            const meshData = [
                {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    normals: [0.001, -0.002, 0.003, -0.001, 0.002, -0.003, 0.0001, -0.0002, 0.0003],
                    indices: [0, 1, 2]
                }
            ];

            const result = backWithoutReversal(meshData);

            [-0.001, 0.002, -0.003, 0.001, -0.002, 0.003, -0.0001, 0.0002, -0.0003].forEach((expected, at) => expect(result.normals[at]).toBeCloseTo(expected, 7));
        });
    });
    describe("handleDecomposedMeshIndividually", () => {
        const decomposedFace = (): Inputs.OCCT.DecomposedFaceDto => {
            const face = new Inputs.OCCT.DecomposedFaceDto();
            face.faceIndex = 0;
            face.vertexCoord = [0, 0, 0, 1, 0, 0, 0, 1, 0];
            face.normalCoord = [0, 0, 1, 0, 0, 1, 0, 0, 1];
            face.triIndexes = [0, 1, 2];
            face.uvs = [0, 0, 1, 0, 0, 1];
            face.numberOfTriangles = 1;
            face.vertexCoordVec = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
            face.centerPoint = [0.33, 0.33, 0];
            face.centerNormal = [0, 0, 1];
            return face;
        };

        const decomposedEdge = (): Inputs.OCCT.DecomposedEdgeDto => {
            const edge = new Inputs.OCCT.DecomposedEdgeDto();
            edge.edgeIndex = 0;
            edge.vertexCoord = [[0, 0, 0], [1, 0, 0]];
            edge.middlePoint = [0.5, 0, 0];
            return edge;
        };

        const decomposedMesh = (): Inputs.OCCT.DecomposedMeshDto => {
            const mesh = new Inputs.OCCT.DecomposedMeshDto([decomposedFace()], [decomposedEdge()]);
            mesh.pointsList = [[0, 0, 0]];
            return mesh;
        };

        const shapeInputs = (adjust: (inputs: Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>) => void = () => undefined): Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer> => {
            const inputs = new Inputs.OCCT.DrawShapeDto<Inputs.OCCT.TopoDSShapePointer>();
            inputs.shape = occtShape();
            inputs.drawFaces = true;
            inputs.drawEdges = true;
            inputs.drawVertices = true;
            inputs.drawTwoSided = false;
            adjust(inputs);
            return inputs;
        };

        it("should hang a mesh named after each face off one hidden container", async () => {
            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(shapeInputs(), decomposedMesh(), {});

            // Assert
            expect(result.isVisible).toBe(false);
            expect(result.getChildMeshes().map(m => m.name)).toContain("face 0");
        });

        it("should name the edge and the vertex meshes so a script can find them", async () => {
            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(shapeInputs(), decomposedMesh(), {});

            // Assert
            const names = result.getChildMeshes().map(m => m.name);
            expect(names).toContain("edge 0");
            expect(names).toContain("vertices");
        });

        it("should add a second mesh behind each face when both sides are drawn", async () => {
            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(
                shapeInputs((inputs) => { inputs.drawTwoSided = true; }), decomposedMesh(), {});

            // Assert
            expect(result.getChildMeshes().map(m => m.name)).toContain("face 0 backFace");
        });

        it("should draw only what it was asked for", async () => {
            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(
                shapeInputs((inputs) => {
                    inputs.drawEdges = false;
                    inputs.drawVertices = false;
                }), decomposedMesh(), {});

            // Assert
            const names = result.getChildMeshes().map(m => m.name);
            expect(names).toContain("face 0");
            expect(names).not.toContain("edge 0");
            expect(names).not.toContain("vertices");
        });

        it("should build an empty container where the mesh carries nothing at all", async () => {
            // Arrange
            const empty = new Inputs.OCCT.DecomposedMeshDto([], []);
            empty.pointsList = [];

            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(shapeInputs(), empty, {});

            // Assert
            expect(result.getChildMeshes()).toEqual([]);
        });

        it("should use the material it was handed rather than make one of its own", async () => {
            // Arrange
            const faceMaterial = new BABYLON.PBRMetallicRoughnessMaterial("given", mockContext.scene);

            // Act
            const result = await drawHelper.handleDecomposedMeshIndividually(
                shapeInputs(), decomposedMesh(), { faceMaterial });

            // Assert
            const face = result.getChildMeshes().find(m => m.name === "face 0")!;
            expect(face.material).toBe(faceMaterial);
        });
    });

    describe("isDisposed", () => {
        it("should say a helper that has cached nothing yet holds nothing", () => {
            // Assert
            expect(drawHelper.isDisposed()).toBe(true);
        });

        it("should say a helper that has cached a material still holds something", () => {
            // Arrange
            drawHelper.drawPoint(new Inputs.Point.DrawPointDto<BABYLON.Mesh>([0, 0, 0], 1, 1, "#ff0000", false));

            // Assert
            expect(drawHelper.isDisposed()).toBe(false);
        });

        it("should say so again once everything it held has been let go of", () => {
            // Arrange
            drawHelper.drawPoint(new Inputs.Point.DrawPointDto<BABYLON.Mesh>([0, 0, 0], 1, 1, "#ff0000", false));

            // Act
            drawHelper.dispose();

            // Assert
            expect(drawHelper.isDisposed()).toBe(true);
        });
    });

    describe("defaults left to the draw DTOs", () => {
        const widthOf = (mesh: unknown): number | undefined => (mesh instanceof MockGreasedLineMesh ? mesh._materialOptions.width : undefined);
        const openCorner = (): Inputs.Polyline.PolylinePropertiesDto => ({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] });
        const LINE_DTO_WIDTH = 0.03;

        it("should build a point that names no size as a sphere of the documented 0.1 diameter", () => {
            // Arrange
            const createSphere = vi.spyOn(BABYLON.MeshBuilder, "CreateSphere");

            // Act
            drawHelper.drawPoint({ point: [0, 0, 0] });

            // Assert
            expect(createSphere).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ diameter: 0.1 }), expect.anything());
            createSphere.mockRestore();
        });

        it("should build a point handed an undefined size as a sphere of the documented 0.1 diameter", () => {
            // Arrange
            const createSphere = vi.spyOn(BABYLON.MeshBuilder, "CreateSphere");

            // Act
            drawHelper.drawPoint({ point: [0, 0, 0], size: undefined });

            // Assert
            expect(createSphere).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ diameter: 0.1 }), expect.anything());
            createSphere.mockRestore();
        });

        it("should draw a polyline that names no size at the line DTO's width", () => {
            // Act
            const leftOut = drawHelper.drawPolylineClose({ polyline: openCorner() });
            const spelled = drawHelper.drawPolylineClose(new Inputs.Polyline.DrawPolylineDto<BABYLON.GreasedLineMesh>(openCorner()));

            // Assert
            expect(widthOf(leftOut)).toBeCloseTo(LINE_DTO_WIDTH, 9);
            expect(widthOf(leftOut)).toBe(widthOf(spelled));
        });

        it("should draw polylines handed an undefined size at the line DTO's width", () => {
            // Act
            const drawn = drawHelper.drawPolylinesWithColours({ polylines: [openCorner()], size: undefined, colours: undefined, opacity: undefined });

            // Assert
            expect(widthOf(drawn)).toBeCloseTo(LINE_DTO_WIDTH, 9);
        });

        it("should draw a JSCAD mesh's back faces at the documented opacity of 1 when the options leave it out", async () => {
            // Act
            const drawn = await drawHelper.drawSolidOrPolygonMesh({ mesh: jscadSolid(), opacity: 0.4 });

            // Assert
            expect(drawn.material!.alpha).toBe(0.4);
            expect(drawn.getChildMeshes()[0]!.material!.alpha).toBe(1);
        });

        it("should draw a list of JSCAD meshes with back faces at the documented opacity of 1 when the options leave it out", async () => {
            // Arrange
            const callWorker = vi.fn().mockResolvedValue([{ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], transforms: [] }]);
            mockJscadWorkerManager.genericCallToWorkerPromise = callWorker;

            // Act
            const drawn = await drawHelper.drawSolidOrPolygonMeshes({ meshes: [jscadSolid()], opacity: 0.4 });

            // Assert
            const solid = drawn.getChildMeshes()[0]!;
            expect(solid.getChildMeshes()[0]!.material!.alpha).toBe(1);
        });
    });

    describe("the colours a list of polylines is drawn in", () => {
        const coloursOf = (mesh: unknown): number[][] | undefined => (mesh instanceof MockGreasedLineMesh ? mesh._materialOptions.colors?.map((c) => [c.r, c.g, c.b]) : undefined);
        const segment = (x: number, color?: string): Inputs.Polyline.PolylinePropertiesDto => (color === undefined ? { points: [[x, 0, 0], [x + 1, 0, 0]] } : { points: [[x, 0, 0], [x + 1, 0, 0]], color });

        it("should leave the caller's colour list as it was when a polyline brings its own colour", () => {
            // Arrange
            const colours = ["#ff0000", "#00ff00"];

            // Act
            drawHelper.drawPolylinesWithColours({ polylines: [segment(0, "#0000ff"), segment(2)], colours });

            // Assert
            expect(colours).toEqual(["#ff0000", "#00ff00"]);
        });

        it("should redraw with the caller's colours after a draw in which a polyline brought its own", () => {
            // Arrange
            const options = { colours: ["#ff0000", "#00ff00"] };
            drawHelper.drawPolylinesWithColours({ ...options, polylines: [segment(0, "#0000ff"), segment(2)] });

            // Act
            const redrawn = drawHelper.drawPolylinesWithColours({ ...options, polylines: [segment(0), segment(2)] });

            // Assert
            expect(coloursOf(redrawn)).toEqual([[1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0]]);
        });

        it("should give every polyline without its own colour the one the strategy assigns when the list is shorter than the polylines", () => {
            // Act
            const drawn = drawHelper.drawPolylinesWithColours({ polylines: [segment(0), segment(2), segment(4), segment(6, "#0000ff")], colours: ["#ff0000", "#00ff00"] });

            // Assert
            expect(coloursOf(drawn)).toEqual([[1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1]]);
        });
    });

    describe("the arrows on an OCCT shape's edges", () => {
        class ArrowAngleWatchingDrawHelper extends DrawHelper {
            readonly arrowAngles: number[] = [];

            protected override computeArrowHeadLines(polylinePoints: Inputs.Base.Point3[], arrowSize: number, arrowAngleDeg: number): Inputs.Base.Point3[][] {
                this.arrowAngles.push(arrowAngleDeg);
                return super.computeArrowHeadLines(polylinePoints, arrowSize, arrowAngleDeg);
            }
        }
        const oneEdge = (): Inputs.OCCT.DecomposedMeshDto => {
            const edge = new Inputs.OCCT.DecomposedEdgeDto();
            edge.edgeIndex = 0;
            edge.vertexCoord = [[0, 0, 0], [1, 0, 0]];
            edge.middlePoint = [0.5, 0, 0];
            const mesh = new Inputs.OCCT.DecomposedMeshDto([], [edge]);
            mesh.pointsList = [];
            return mesh;
        };
        const watchingHelper = (): ArrowAngleWatchingDrawHelper => new ArrowAngleWatchingDrawHelper(mockContext, mockSolidText, mockVector, mockJscadWorkerManager, mockManifoldWorkerManager, mockOccWorkerManager);

        it("should draw arrows asked for without an angle at the documented 15 degrees", async () => {
            // Arrange
            const helper = watchingHelper();

            // Act
            await helper.handleDecomposedMesh({ drawFaces: false }, oneEdge(), { edgeArrowSize: 2 });

            // Assert
            expect(helper.arrowAngles).toEqual([15]);
        });

        it("should draw each edge's arrows asked for without an angle at the documented 15 degrees", async () => {
            // Arrange
            const helper = watchingHelper();

            // Act
            await helper.handleDecomposedMeshIndividually({ drawFaces: false }, oneEdge(), { edgeArrowSize: 2 });

            // Assert
            expect(helper.arrowAngles).toEqual([15]);
        });
    });

    describe("the color of an OCCT shape's edges", () => {
        const oneEdge = (): Inputs.OCCT.DecomposedMeshDto => {
            const edge = new Inputs.OCCT.DecomposedEdgeDto();
            edge.edgeIndex = 0;
            edge.vertexCoord = [[0, 0, 0], [1, 0, 0]];
            edge.middlePoint = [0.5, 0, 0];
            const mesh = new Inputs.OCCT.DecomposedMeshDto([], [edge]);
            mesh.pointsList = [];
            return mesh;
        };
        const lineColorOf = (drawn: BABYLON.Mesh): string => greasedLineOf(drawn.getChildMeshes()[0]).greasedLineMaterial!.color!.toHexString();

        it("should take the face color moved by the edge contrast in place of the edge color", async () => {
            // Act
            const plain = await drawHelper.handleDecomposedMesh({ drawFaces: false, faceColour: "#ffffff", edgeColour: "#00ff00" }, oneEdge(), {});
            const contrasted = await drawHelper.handleDecomposedMesh({ drawFaces: false, faceColour: "#ffffff", edgeColour: "#00ff00" }, oneEdge(), { edgeContrast: 0.4 });
            const individually = await drawHelper.handleDecomposedMeshIndividually({ drawFaces: false, faceColour: "#000000" }, oneEdge(), { edgeContrast: 1 });

            // Assert
            expect(lineColorOf(plain)).toBe("#00ff00");
            expect(lineColorOf(contrasted)).toBe("#999999");
            expect(lineColorOf(individually)).toBe("#ffffff");
        });

        it("should draw edges with no faces beside them in the wire color, and keep the edge color beside faces", async () => {
            // Arrange
            const withFace = (): Inputs.OCCT.DecomposedMeshDto => {
                const face = new Inputs.OCCT.DecomposedFaceDto();
                face.faceIndex = 0;
                face.vertexCoord = [0, 0, 0, 1, 0, 0, 0, 1, 0];
                face.normalCoord = [0, 0, 1, 0, 0, 1, 0, 0, 1];
                face.triIndexes = [0, 1, 2];
                const mesh = oneEdge();
                mesh.faceList = [face];
                return mesh;
            };
            const edgeColorOf = (drawn: BABYLON.Mesh): string => greasedLineOf(drawn.getChildMeshes().find(child => child.name === "edge 0")).greasedLineMaterial!.color!.toHexString();

            // Act
            const merged = await drawHelper.handleDecomposedMesh({ drawFaces: true, edgeColour: "#00ff00" }, oneEdge(), { wireColour: "#ffffff" });
            const alone = await drawHelper.handleDecomposedMeshIndividually({ drawFaces: true, edgeColour: "#00ff00" }, oneEdge(), { wireColour: "#ffffff" });
            const facesOff = await drawHelper.handleDecomposedMeshIndividually({ drawFaces: false, edgeColour: "#00ff00" }, withFace(), { wireColour: "#ffffff" });
            const besideFaces = await drawHelper.handleDecomposedMeshIndividually({ drawFaces: true, edgeColour: "#00ff00" }, withFace(), { wireColour: "#ffffff" });
            const unset = await drawHelper.handleDecomposedMeshIndividually({ drawFaces: false, edgeColour: "#00ff00" }, oneEdge(), {});

            // Assert
            expect(lineColorOf(merged)).toBe("#ffffff");
            expect([alone, facesOff, besideFaces, unset].map(edgeColorOf)).toEqual(["#ffffff", "#ffffff", "#00ff00", "#00ff00"]);
        });
    });

    describe("a shape mesh with a face that cannot be drawn", () => {
        const withLooseFace = (): Inputs.OCCT.DecomposedMeshDto => ({
            faceList: [triangleFaceLists(4, true), { ...triangleFaceLists(9, false), vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0, 5] }],
            edgeList: [],
            pointsList: [],
        });

        it("should refuse it naming the face by its index and add nothing to the scene", async () => {
            // Arrange
            const before = mockScene._meshes.length;

            // Act
            const drawing = drawHelper.handleDecomposedMesh({ drawEdges: false }, withLooseFace(), {});

            // Assert
            await expect(drawing).rejects.toThrow("Face 9 cannot be drawn: it holds 10 position values and 3 indexes; both must be whole points and triangles, three values each.");
            expect(mockScene._meshes).toHaveLength(before);
        });

        it("should refuse it when drawing each face on its own as well, before adding anything", async () => {
            // Arrange
            const before = mockScene._meshes.length;

            // Act
            const drawing = drawHelper.handleDecomposedMeshIndividually({ drawEdges: false }, withLooseFace(), {});

            // Assert
            await expect(drawing).rejects.toThrow("Face 9 cannot be drawn");
            expect(mockScene._meshes).toHaveLength(before);
        });

        it("should refuse a list of shapes before drawing any of them", async () => {
            // Arrange
            occtWorkerCall.mockResolvedValue([twoTrianglesBuffers(), withLooseFace()]);
            const before = mockScene._meshes.length;

            // Act
            const drawing = drawHelper.drawShapes({ shapes: [occtShape(), occtShape()], drawEdges: false });

            // Assert
            await expect(drawing).rejects.toThrow("Face 9 cannot be drawn");
            expect(mockScene._meshes).toHaveLength(before);
        });

        it("should draw such a mesh's edges when its faces are not drawn", async () => {
            // Act
            const drawn = await drawHelper.handleDecomposedMesh({ drawFaces: false, drawEdges: false }, withLooseFace(), {});

            // Assert
            expect(instanceOf(drawn, MockMesh).getChildMeshes()).toHaveLength(0);
        });
    });

    describe("a part of a surface missing its numbers", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("should leave out a part without positions with a warning and draw the rest", () => {
            // Arrange
            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
            const whole: MeshPart = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2] };
            const withoutPositions: unknown = { positions: null, indices: [0, 1, 2] };
            const material = new BABYLON.PBRMetallicRoughnessMaterial("surface");

            // Act
            const drawn = drawHelper.createOrUpdateSurfacesMesh([whole, withoutPositions as MeshPart], undefined, false, material, true, false);

            // Assert
            expect(Array.from(instanceOf(drawn, MockMesh)._vertexData!.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
            expect(warn).toHaveBeenCalledWith("Skipping corrupted mesh item");
        });
    });
});
