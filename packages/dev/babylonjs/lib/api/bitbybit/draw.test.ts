import { describe, it, expect, beforeEach, afterEach, vi, type Mock, type MockInstance } from "vitest";
/* eslint-disable @typescript-eslint/no-explicit-any */
vi.mock("@babylonjs/core", async () => {
    const { createBabylonJSMock } = await vi.importActual<typeof import("../__mocks__/babylonjs.mock")>("../__mocks__/babylonjs.mock");
    return createBabylonJSMock();
});

vi.mock("@babylonjs/materials");

import * as BABYLON from "@babylonjs/core";
import { GridMaterial } from "@babylonjs/materials";
import { Draw } from "./draw";
import { DrawHelper } from "../draw-helper";
import type { BabylonNode } from "./babylon/node";
import type { Tag } from "@bitbybit-dev/core";
import type { Context } from "../context";
import * as Inputs from "../inputs";
import { MockScene, MockMesh, MockGreasedLineMesh, instanceOf } from "../__mocks__/babylonjs.mock";
import { createDrawHelperMocks, partialMock, testLook } from "../__mocks__/test-helpers";

const IDENTITY_TRANSFORM: Inputs.JSCAD.JSCADMat4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
];
const jscadSolid = (): Inputs.JSCAD.JSCADGeom3 => ({ polygons: [], transforms: IDENTITY_TRANSFORM });
const verbCurve = (points: Inputs.Base.Point3[]) => ({ _data: { controlPoints: [], knots: [], degree: 1 }, tessellate: () => points });
const verbSurface = () => ({ _data: { controlPoints: [], knotsU: [], knotsV: [], degreeU: 1, degreeV: 1 }, tessellate: () => ({ points: [], normals: [], uvs: [], faces: [] }) });


type DrawPrivateMethods = {
    drawResolved: (inputs: unknown) => unknown;
    drawResolvedAsync: (inputs: unknown) => Promise<unknown>;
    detectLine: (entity: unknown) => boolean;
    detectPoint: (entity: unknown) => boolean;
    detectPolyline: (entity: unknown) => boolean;
    detectNode: (entity: unknown) => boolean;
    detectVerbCurve: (entity: unknown) => boolean;
    detectVerbSurface: (entity: unknown) => boolean;
    detectPolylines: (entity: unknown) => boolean;
    detectLines: (entity: unknown) => boolean;
    detectPoints: (entity: unknown) => boolean;
    detectNodes: (entity: unknown) => boolean;
    detectVerbCurves: (entity: unknown) => boolean;
    detectVerbSurfaces: (entity: unknown) => boolean;
    detectTag: (entity: unknown) => boolean;
    detectTags: (entity: unknown) => boolean;
    detectJscadMesh: (entity: unknown) => boolean;
    detectOcctShape: (entity: unknown) => boolean;
    detectOcctShapes: (entity: unknown) => boolean;
    detectJscadMeshes: (entity: unknown) => boolean;
    detectManifoldShape: (entity: unknown) => boolean;
    detectManifoldShapes: (entity: unknown) => boolean;
    
    handleLine: (inputs: any) => BABYLON.Mesh | undefined;
    
    handlePoint: (inputs: any) => BABYLON.Mesh | undefined;
    
    handlePolyline: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleNode: (inputs: any) => any;
    
    handleVerbCurve: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleVerbSurface: (inputs: any) => BABYLON.Mesh | undefined;
    
    handlePolylines: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleLines: (inputs: any) => BABYLON.Mesh | undefined;
    
    handlePoints: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleNodes: (inputs: any) => any;
    
    handleVerbCurves: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleVerbSurfaces: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleTag: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleTags: (inputs: any) => BABYLON.Mesh | undefined;
    
    handleJscadMesh: (inputs: any, mesh: Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3) => Promise<BABYLON.Mesh | undefined>;
    
    handleJscadMeshes: (inputs: any, meshes: (Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3)[]) => Promise<BABYLON.Mesh | undefined>;
    
    handleOcctShape: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleOcctShapes: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleDecomposedMeshShape: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleDecomposedMeshes: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleManifoldShape: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleManifoldShapes: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleManifoldMesh: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    handleManifoldMeshes: (inputs: any) => Promise<BABYLON.Mesh | undefined>;
    
    updateAny: (inputs: any) => BABYLON.Mesh | undefined;
    
    applyGlobalSettingsAndMetadataAndShadowCasting: (type: any, options: any, mesh?: BABYLON.Mesh) => void;
    applyNodeSettingsAndMetadata: (type: any, options: any, node: BABYLON.TransformNode, meshes: BABYLON.AbstractMesh[]) => void;
};

const drawPrivateMethodNames: Record<keyof DrawPrivateMethods, true> = {
    drawResolved: true,
    drawResolvedAsync: true,
    detectLine: true,
    detectPoint: true,
    detectPolyline: true,
    detectNode: true,
    detectVerbCurve: true,
    detectVerbSurface: true,
    detectPolylines: true,
    detectLines: true,
    detectPoints: true,
    detectNodes: true,
    detectVerbCurves: true,
    detectVerbSurfaces: true,
    detectTag: true,
    detectTags: true,
    detectJscadMesh: true,
    detectOcctShape: true,
    detectOcctShapes: true,
    detectJscadMeshes: true,
    detectManifoldShape: true,
    detectManifoldShapes: true,
    handleLine: true,
    handlePoint: true,
    handlePolyline: true,
    handleNode: true,
    handleVerbCurve: true,
    handleVerbSurface: true,
    handlePolylines: true,
    handleLines: true,
    handlePoints: true,
    handleNodes: true,
    handleVerbCurves: true,
    handleVerbSurfaces: true,
    handleTag: true,
    handleTags: true,
    handleJscadMesh: true,
    handleJscadMeshes: true,
    handleOcctShape: true,
    handleOcctShapes: true,
    handleDecomposedMeshShape: true,
    handleDecomposedMeshes: true,
    handleManifoldShape: true,
    handleManifoldShapes: true,
    handleManifoldMesh: true,
    handleManifoldMeshes: true,
    updateAny: true,
    applyGlobalSettingsAndMetadataAndShadowCasting: true,
    applyNodeSettingsAndMetadata: true,
};

const exposesDrawPrivateMethods = (value: unknown): value is DrawPrivateMethods =>
    typeof value === "object" && value !== null
    && Object.keys(drawPrivateMethodNames).every((name) => typeof Reflect.get(value, name) === "function");

const privateMethodsOf = (value: unknown): DrawPrivateMethods => {
    if (exposesDrawPrivateMethods(value)) {
        return value;
    }
    throw new TypeError("Draw no longer has every method this suite calls");
};

const passThroughRange: DrawHelper["withSurfaceAnalysisRange"] = options => options;
const passThroughWidth: DrawHelper["withEdgeWidthSized"] = options => options;
const passThroughKept: DrawHelper["keepSurfaceAnalysisRange"] = drawn => drawn;

const createDrawHelperDouble = () => ({
    drawPoints: vi.fn(),
    drawPoint: vi.fn(),
    drawLines: vi.fn(),
    drawPolylines: vi.fn(),
    drawPolylineClose: vi.fn(),
    drawPolylinesWithColours: vi.fn(),
    drawCurves: vi.fn(),
    drawCurve: vi.fn(),
    drawSurfacesMultiColour: vi.fn(),
    drawSurface: vi.fn(),
    drawVerbSurface: vi.fn(),
    drawVerbCurve: vi.fn(),
    drawJSCADMesh: vi.fn(),
    drawJSCADMeshes: vi.fn(),
    drawSolidOrPolygonMesh: vi.fn(),
    drawSolidOrPolygonMeshes: vi.fn(),
    drawManifoldMesh: vi.fn(),
    drawManifoldMeshes: vi.fn(),
    drawIndexedMesh: vi.fn(),
    drawIndexedMeshes: vi.fn(),
    drawManifoldOrCrossSection: vi.fn(),
    drawManifoldsOrCrossSections: vi.fn(),
    drawOcctShapesAsync: vi.fn(),
    drawOcctShapeAsync: vi.fn(),
    drawShape: vi.fn(),
    drawShapes: vi.fn(),
    handleDecomposedMesh: vi.fn(),
    mechanismShapesArrived: vi.fn(),
    withSurfaceAnalysisRange: passThroughRange,
    withEdgeWidthSized: passThroughWidth,
    keepSurfaceAnalysisRange: passThroughKept,
    dispose: vi.fn(),
});

const createNodeDouble = () => ({
    drawNodesWithLabels: vi.fn(),
    drawNodes: vi.fn(),
    drawNode: vi.fn(),
});

const createTagDouble = () => ({
    drawTag: vi.fn(),
    drawTags: vi.fn(),
});

type DetectorName = "Line" | "Point" | "Polyline" | "Node" | "VerbCurve" 
    | "VerbSurface" | "Polylines" | "Lines" | "Points" | "Nodes" 
    | "VerbCurves" | "VerbSurfaces" | "Tag" | "Tags" | "JscadMesh" 
    | "OcctShape" | "OcctShapes" | "JscadMeshes" | "ManifoldShape" 
    | "ManifoldShapes";

type SpyManager = {
    spies: Map<string, MockInstance>;
    setupDetectors: (activeDetectors?: DetectorName | DetectorName[]) => void;
    setupHandler: (handler: keyof DrawPrivateMethods, returnValue: unknown) => MockInstance;
    getDetectorSpy: (detector: DetectorName) => MockInstance | undefined;
    getHandlerSpy: (handler: string) => MockInstance | undefined;
    reset: () => void;
};

describe("Draw unit tests", () => {
    let draw: Draw;
    let drawPrivate: DrawPrivateMethods;
    let mockDrawHelper: ReturnType<typeof createDrawHelperDouble>;
    let handleDecomposedMeshMock: Mock;
    let mockNode: ReturnType<typeof createNodeDouble>;
    let mockTag: ReturnType<typeof createTagDouble>;
    let mockContext: Context;
    let sceneDouble: MockScene;
    let mockScene: BABYLON.Scene;
    let spyManager: SpyManager;

    function createMockMesh(name: string, withChildren = false): BABYLON.Mesh {
        
        const mesh = instanceOf(new MockMesh(name, sceneDouble), BABYLON.Mesh);
        mesh.getChildMeshes = vi.fn().mockReturnValue(withChildren ? [mesh] : []);
        return mesh;
    }

    function createMockMeshWithMetadata(
        name: string,
        type: string,
        
        options: Record<string, any> = {}
    ): BABYLON.Mesh {
        const mesh = createMockMesh(name);
        mesh.metadata = { type, options };
        return mesh;
    }

    beforeEach(() => {
        sceneDouble = new MockScene();
        mockScene = instanceOf(sceneDouble, BABYLON.Scene);
        mockScene.metadata = { shadowGenerators: [] };
        
        mockDrawHelper = createDrawHelperDouble();
        handleDecomposedMeshMock = mockDrawHelper.handleDecomposedMesh;

        mockNode = createNodeDouble();

        mockTag = createTagDouble();

        mockContext = {
            scene: mockScene,
            engine: {} as BABYLON.Engine,
            
        } as any;

        draw = new Draw(partialMock<DrawHelper>(mockDrawHelper), partialMock<BabylonNode>(mockNode), partialMock<Tag>(mockTag), mockContext, testLook());
        drawPrivate = privateMethodsOf(draw);

        spyManager = {
            spies: new Map(),

            setupDetectors(activeDetectors?: DetectorName | DetectorName[]) {
                const detectors: DetectorName[] = [
                    "Line", "Point", "Polyline", "Node", "VerbCurve", "VerbSurface",
                    "Polylines", "Lines", "Points", "Nodes", "VerbCurves",
                    "VerbSurfaces", "Tag", "Tags", "JscadMesh", "OcctShape",
                    "OcctShapes", "JscadMeshes", "ManifoldShape", "ManifoldShapes"
                ];

                const activeSet = new Set(
                    Array.isArray(activeDetectors) ? activeDetectors : 
                    activeDetectors ? [activeDetectors] : []
                );

                detectors.forEach(detector => {
                    const spy = vi.spyOn(drawPrivate, `detect${detector}` as const);
                    spy.mockReturnValue(activeSet.has(detector));
                    this.spies.set(`detect${detector}`, spy);
                });
            },

            setupHandler(handler: keyof DrawPrivateMethods, returnValue: unknown): MockInstance {
                const spy: MockInstance = vi.spyOn(drawPrivate, handler);
                spy.mockReturnValue(returnValue);
                this.spies.set(handler, spy);
                return spy;
            },

            getDetectorSpy(detector: DetectorName) {
                return this.spies.get(`detect${detector}`);
            },

            getHandlerSpy(handler: string) {
                return this.spies.get(handler);
            },

            reset() {
                this.spies.forEach(spy => spy.mockRestore());
                this.spies.clear();
            }
        };
    });

    afterEach(() => {
        spyManager.reset();
    });

    describe("Constructor initialization", () => {
        it("should create a Draw instance", () => {
            expect(draw).toBeDefined();
            expect(draw).toBeInstanceOf(Draw);
        });

        it("should initialize with drawHelper", () => {
            expect(draw.drawHelper).toBe(mockDrawHelper);
        });

        it("should initialize with node service", () => {
            expect(draw.node).toBe(mockNode);
        });

        it("should initialize with tag service", () => {
            expect(draw.tag).toBe(mockTag);
        });

        it("should initialize with context", () => {
            expect(draw.context).toBe(mockContext);
        });
    });

    describe("drawAnyAsync", () => {
        it("should resolve undefined for undefined entity", async () => {
            const inputs: unknown = { entity: undefined };
            const result = await draw.drawAnyAsync(inputs as Inputs.Draw.DrawAny);
            expect(result).toBeUndefined();
        });

        it("should resolve undefined for empty array", async () => {
            const result = await draw.drawAnyAsync({ entity: [] });
            expect(result).toBeUndefined();
        });

        it("should handle sync entities by calling drawAny", async () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("test");
            
            spyManager.setupDetectors();
            const spy = vi.spyOn(drawPrivate, "drawResolved").mockReturnValue(mockMesh);
            
            const result = await draw.drawAnyAsync({ entity: mockPoint });
            
            expect(spy).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
            expect(mockDrawHelper.mechanismShapesArrived).toHaveBeenCalledWith(mockMesh);
        });

        it("should handle JSCAD mesh", async () => {
            const mockJscadMesh = jscadSolid();
            const mockMesh = createMockMesh("jscad");
            
            spyManager.setupDetectors("JscadMesh");
            spyManager.setupHandler("handleJscadMesh", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockJscadMesh });
            
            expect(spyManager.getHandlerSpy("handleJscadMesh")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should handle OCCT shape", async () => {
            const mockOcctShape: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const mockMesh = createMockMesh("occt");
            
            spyManager.setupDetectors("OcctShape");
            spyManager.setupHandler("handleOcctShape", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockOcctShape });
            
            expect(spyManager.getHandlerSpy("handleOcctShape")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should handle OCCT shapes array", async () => {
            const mockOcctShapes: Inputs.OCCT.TopoDSShapePointer[] = [{ type: "occ-shape", hash: 1 }, { type: "occ-shape", hash: 2 }];
            const mockMesh = createMockMesh("occt-shapes");
            
            spyManager.setupDetectors("OcctShapes");
            spyManager.setupHandler("handleOcctShapes", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockOcctShapes });
            
            expect(spyManager.getHandlerSpy("handleOcctShapes")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should handle JSCAD meshes array", async () => {
            const mockJscadMeshes = [jscadSolid(), jscadSolid()];
            const mockMesh = createMockMesh("jscad-meshes");
            
            spyManager.setupDetectors("JscadMeshes");
            spyManager.setupHandler("handleJscadMeshes", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockJscadMeshes });
            
            expect(spyManager.getHandlerSpy("handleJscadMeshes")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should handle Manifold shape", async () => {
            const mockManifoldShape: Inputs.Manifold.ManifoldPointer = { type: "manifold-shape", hash: 1 };
            const mockMesh = createMockMesh("manifold");
            
            spyManager.setupDetectors("ManifoldShape");
            spyManager.setupHandler("handleManifoldShape", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockManifoldShape });
            
            expect(spyManager.getHandlerSpy("handleManifoldShape")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should handle Manifold shapes array", async () => {
            const mockManifoldShapes: Inputs.Manifold.ManifoldPointer[] = [{ type: "manifold-shape", hash: 1 }, { type: "manifold-shape", hash: 2 }];
            const mockMesh = createMockMesh("manifold-shapes");
            
            spyManager.setupDetectors("ManifoldShapes");
            spyManager.setupHandler("handleManifoldShapes", Promise.resolve(mockMesh));

            
            const result = await draw.drawAnyAsync({ entity: mockManifoldShapes });
            
            expect(spyManager.getHandlerSpy("handleManifoldShapes")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });
    });

    describe("drawing a mesh that has already been decomposed", () => {
        const decomposedMesh = (): Inputs.OCCT.DecomposedMeshDto => ({
            faceList: [],
            edgeList: [],
            pointsList: [],
        });

        it("should hand a single decomposed mesh to the draw helper", async () => {
            // Arrange
            const mesh = createMockMesh("decomposed");
            handleDecomposedMeshMock.mockResolvedValue(mesh);

            // Act
            const result = await draw.drawAnyAsync({ entity: decomposedMesh() });

            // Assert
            expect(handleDecomposedMeshMock).toHaveBeenCalledTimes(1);
            expect(result).toBe(mesh);
        });

        it("should mark what it drew as having come from the kernel", async () => {
            // Arrange
            const mesh = createMockMesh("decomposed");
            handleDecomposedMeshMock.mockResolvedValue(mesh);

            // Act
            const result = await draw.drawAnyAsync({ entity: decomposedMesh() });

            // Assert
            expect(result.metadata.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw every mesh of a list and hang them off one container", async () => {
            // Arrange
            const first = createMockMesh("first");
            const second = createMockMesh("second");
            handleDecomposedMeshMock
                .mockResolvedValueOnce(first)
                .mockResolvedValueOnce(second);

            // Act
            const container = await draw.drawAnyAsync({ entity: [decomposedMesh(), decomposedMesh()] });

            // Assert
            expect(handleDecomposedMeshMock).toHaveBeenCalledTimes(2);
            expect(first.parent).toBe(container);
            expect(second.parent).toBe(container);
        });

        it("should color every mesh of a list over the surface analysis range of all of them", async () => {
            // Arrange
            handleDecomposedMeshMock.mockResolvedValue(createMockMesh("one"));
            const meshes = [decomposedMesh(), decomposedMesh()];
            const pooling = vi.spyOn(mockDrawHelper, "withSurfaceAnalysisRange").mockImplementation(options => ({ ...options, analysisMin: -1, analysisMax: 1 }));

            // Act
            await draw.drawAnyAsync({ entity: meshes, options: { faceColour: "#123456" } });

            // Assert
            expect(pooling).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#123456" }), meshes);
            expect(handleDecomposedMeshMock.mock.calls.map(([inputs, mesh, options]) => [inputs.analysisMin, inputs.analysisMax, mesh, options.analysisMax])).toEqual([
                [-1, 1, meshes[0], 1],
                [-1, 1, meshes[1], 1],
            ]);
        });

        it("should keep that container itself out of sight, since only its contents are drawn", async () => {
            // Arrange
            handleDecomposedMeshMock.mockResolvedValue(createMockMesh("one"));

            // Act
            const container = await draw.drawAnyAsync({ entity: [decomposedMesh()] });

            // Assert
            expect(container.isVisible).toBe(false);
            expect(container.name).toContain("decomposedMeshesContainer");
        });

        it("should give each container a name of its own", async () => {
            // Arrange
            handleDecomposedMeshMock.mockResolvedValue(createMockMesh("one"));

            // Act
            const first = await draw.drawAnyAsync({ entity: [decomposedMesh()] });
            const second = await draw.drawAnyAsync({ entity: [decomposedMesh()] });

            // Assert
            expect(first.name).not.toBe(second.name);
        });

        it("should take the drawing options off the mesh it is redrawing where it was given none", async () => {
            // Arrange
            const mesh = createMockMesh("decomposed");
            handleDecomposedMeshMock.mockResolvedValue(mesh);
            const previous = createMockMesh("previous");
            previous.metadata = { options: { faceColour: "#123456" } };

            // Act
            await draw.drawAnyAsync({ entity: decomposedMesh(), babylonMesh: previous });

            // Assert
            expect(handleDecomposedMeshMock).toHaveBeenCalledWith(
                expect.objectContaining({ faceColour: "#123456" }),
                expect.anything(),
                expect.objectContaining({ faceColour: "#123456" }));
        });
    });

    describe("drawing with the context's draw defaults", () => {
        const shape: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 7 };

        beforeEach(() => {
            spyManager.setupDetectors("OcctShape");
            mockDrawHelper.drawShape.mockResolvedValue(createMockMesh("occt"));
        });

        it("should draw a shape given no options in the look the defaults give", async () => {
            // Arrange
            mockContext.drawDefaults = { occt: { faceColour: "#ffffff", drawTwoSided: false } };

            // Act
            await draw.drawAnyAsync({ entity: shape });

            // Assert
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#ffffff", drawTwoSided: false, edgeColour: "#ffffff" }));
        });

        it("should draw with the script's own options as they are, even where they hold the built-in values", async () => {
            // Arrange
            mockContext.drawDefaults = { occt: { faceColour: "#ffffff", drawTwoSided: false, edgeWidthBySize: true } };
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.faceColour = "#ff6a00";

            // Act
            await draw.drawAnyAsync({ entity: shape, options });

            // Assert
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#ff6a00", drawTwoSided: true, edgeWidthBySize: false }));
        });

        it("should draw with the script's options as they are when no defaults are set", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.faceColour = "#ff6a00";

            // Act
            await draw.drawAnyAsync({ entity: shape, options });

            // Assert
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#ff6a00", drawTwoSided: true, edgeWidthBySize: false }));
        });
    });

    describe("drawAnyAsyncNoReturn", () => {
        it("should call drawAnyAsync without returning value", async () => {
            const spy = vi.spyOn(drawPrivate, "drawResolvedAsync").mockResolvedValue(undefined);
            
            const result = await draw.drawAnyAsyncNoReturn({ entity: [1, 2, 3] });
            
            expect(spy).toHaveBeenCalled();
            expect(result).toBeUndefined();
        });
    });

    describe("drawAny", () => {
        it("should handle point entity", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("point");
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupHandler("handlePoint", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockPoint });
            
            expect(result).toBe(mockMesh);
        });

        it("should handle line entity", () => {
            const mockLine = { start: [0, 0, 0], end: [1, 1, 1] };
            const mockMesh = createMockMesh("line");
            
            spyManager.setupHandler("handleLine", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockLine as any });
            
            expect(result).toBe(mockMesh);
        });

        it("should handle BabylonMesh entity", () => {
            const mockBabylonMesh = createMockMeshWithMetadata("existing", "point");
            
            spyManager.setupHandler("updateAny", mockBabylonMesh);
            
            
            const result = draw.drawAny({ entity: mockBabylonMesh as any, babylonMesh: mockBabylonMesh });
            
            expect(spyManager.getHandlerSpy("updateAny")).toHaveBeenCalled();
            expect(result).toBe(mockBabylonMesh);
        });

        it("should detect and handle line entity", () => {
            const mockLine = { start: [0, 0, 0], end: [1, 1, 1] };
            const mockMesh = createMockMesh("line");
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Line");
            spyManager.setupHandler("handleLine", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockLine as any });
            
            expect(spyManager.getDetectorSpy("Line")).toHaveBeenCalledWith(mockLine);
            expect(spyManager.getHandlerSpy("handleLine")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle point entity", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("point");
            mockDrawHelper.drawPoint = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Point");
            spyManager.setupHandler("handlePoint", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockPoint });
            
            expect(spyManager.getDetectorSpy("Point")).toHaveBeenCalledWith(mockPoint);
            expect(spyManager.getHandlerSpy("handlePoint")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle polyline entity", () => {
            const mockPolyline = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] };
            const mockMesh = createMockMesh("polyline");
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Polyline");
            spyManager.setupHandler("handlePolyline", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockPolyline as any });
            
            expect(spyManager.getDetectorSpy("Polyline")).toHaveBeenCalledWith(mockPolyline);
            expect(spyManager.getHandlerSpy("handlePolyline")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle node entity", () => {
            const mockNode = new BABYLON.TransformNode("node-1", mockScene);
            
            spyManager.setupDetectors("Node");
            spyManager.setupHandler("handleNode", mockNode);
            
            
            const result = draw.drawAny({ entity: mockNode });
            
            expect(spyManager.getDetectorSpy("Node")).toHaveBeenCalledWith(mockNode);
            expect(spyManager.getHandlerSpy("handleNode")).toHaveBeenCalled();
            expect(result).toBe(mockNode);
        });

        it("should detect and handle verbCurve entity", () => {
            const mockVerbCurve = { degree: 3, controlPoints: [] };
            const mockMesh = createMockMesh("verbCurve");
            mockDrawHelper.drawCurve = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("VerbCurve");
            spyManager.setupHandler("handleVerbCurve", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockVerbCurve as any });
            
            expect(spyManager.getDetectorSpy("VerbCurve")).toHaveBeenCalledWith(mockVerbCurve);
            expect(spyManager.getHandlerSpy("handleVerbCurve")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle verbSurface entity", () => {
            const mockVerbSurface = { degreeU: 3, degreeV: 3, controlPoints: [] };
            const mockMesh = createMockMesh("verbSurface");
            mockDrawHelper.drawSurface = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("VerbSurface");
            spyManager.setupHandler("handleVerbSurface", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockVerbSurface as any });
            
            expect(spyManager.getDetectorSpy("VerbSurface")).toHaveBeenCalledWith(mockVerbSurface);
            expect(spyManager.getHandlerSpy("handleVerbSurface")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle polylines array", () => {
            const mockPolylines = [
                { points: [[0, 0, 0], [1, 1, 1]] },
                { points: [[2, 2, 2], [3, 3, 3]] }
            ];
            const mockMesh = createMockMesh("polylines");
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Polylines");
            spyManager.setupHandler("handlePolylines", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockPolylines as any });
            
            expect(spyManager.getDetectorSpy("Polylines")).toHaveBeenCalledWith(mockPolylines);
            expect(spyManager.getHandlerSpy("handlePolylines")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle lines array", () => {
            const mockLines = [
                { start: [0, 0, 0], end: [1, 1, 1] },
                { start: [2, 2, 2], end: [3, 3, 3] }
            ];
            const mockMesh = createMockMesh("lines");
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Lines");
            spyManager.setupHandler("handleLines", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockLines as any });
            
            expect(spyManager.getDetectorSpy("Lines")).toHaveBeenCalledWith(mockLines);
            expect(spyManager.getHandlerSpy("handleLines")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle points array", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
            const mockMesh = createMockMesh("points");
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Points");
            spyManager.setupHandler("handlePoints", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockPoints });
            
            expect(spyManager.getDetectorSpy("Points")).toHaveBeenCalledWith(mockPoints);
            expect(spyManager.getHandlerSpy("handlePoints")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle nodes array", () => {
            const mockNodes = [new BABYLON.TransformNode("node-1", mockScene), new BABYLON.TransformNode("node-2", mockScene)];
            
            spyManager.setupDetectors("Nodes");
            spyManager.setupHandler("handleNodes", mockNodes);
            
            
            const result = draw.drawAny({ entity: mockNodes });
            
            expect(spyManager.getDetectorSpy("Nodes")).toHaveBeenCalledWith(mockNodes);
            expect(spyManager.getHandlerSpy("handleNodes")).toHaveBeenCalled();
            expect(result).toBe(mockNodes);
        });

        it("should detect and handle verbCurves array", () => {
            const mockVerbCurves = [
                { degree: 3, controlPoints: [] },
                { degree: 2, controlPoints: [] }
            ];
            const mockMesh = createMockMesh("verbCurves");
            mockDrawHelper.drawCurves = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("VerbCurves");
            spyManager.setupHandler("handleVerbCurves", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockVerbCurves as any });
            
            expect(spyManager.getDetectorSpy("VerbCurves")).toHaveBeenCalledWith(mockVerbCurves);
            expect(spyManager.getHandlerSpy("handleVerbCurves")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle verbSurfaces array", () => {
            const mockVerbSurfaces = [
                { degreeU: 3, degreeV: 3, controlPoints: [] },
                { degreeU: 2, degreeV: 2, controlPoints: [] }
            ];
            const mockMesh = createMockMesh("verbSurfaces");
            mockDrawHelper.drawSurfacesMultiColour = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("VerbSurfaces");
            spyManager.setupHandler("handleVerbSurfaces", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockVerbSurfaces as any });
            
            expect(spyManager.getDetectorSpy("VerbSurfaces")).toHaveBeenCalledWith(mockVerbSurfaces);
            expect(spyManager.getHandlerSpy("handleVerbSurfaces")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle tag entity", () => {
            const mockTag = { tag: "single" };
            const mockMesh = createMockMeshWithMetadata("tag", "tag");
            draw.tag.drawTag = vi.fn().mockReturnValue(mockMesh);
            
            spyManager.setupDetectors("Tag");
            spyManager.setupHandler("handleTag", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockTag as any });
            
            expect(spyManager.getDetectorSpy("Tag")).toHaveBeenCalledWith(mockTag);
            expect(spyManager.getHandlerSpy("handleTag")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should detect and handle tags array", () => {
            const mockTags = [{ tag: "test1" }, { tag: "test2" }];
            const mockMesh = createMockMesh("tags");
            mockTag.drawTags = vi.fn((inputs) => inputs.tags);
            
            spyManager.setupDetectors("Tags");
            spyManager.setupHandler("handleTags", mockMesh);
            
            
            const result = draw.drawAny({ entity: mockTags as any });
            
            expect(spyManager.getDetectorSpy("Tags")).toHaveBeenCalledWith(mockTags);
            expect(spyManager.getHandlerSpy("handleTags")).toHaveBeenCalled();
            expect(result).toBe(mockMesh);
        });

        it("should call updateAny when babylonMesh is provided", () => {
            
            const mockMesh = createMockMeshWithMetadata("existing", Inputs.Draw.drawingTypes.point);
            
            spyManager.setupHandler("updateAny", mockMesh);
            
            
            const result = draw.drawAny({ entity: [1, 2, 3], babylonMesh: mockMesh });
            
            expect(spyManager.getHandlerSpy("updateAny")).toHaveBeenCalledWith({ entity: [1, 2, 3], babylonMesh: mockMesh });
            expect(result).toBe(mockMesh);
        });

        it("should call updateAny when entity is BabylonMesh instance", () => {
            const mockBabylonMesh = new BABYLON.Mesh("babylon", mockScene);
            mockBabylonMesh.metadata = { type: Inputs.Draw.drawingTypes.point, options: {} };
            
            spyManager.setupHandler("updateAny", mockBabylonMesh);
            
            
            const result = draw.drawAny({ entity: mockBabylonMesh as any });
            
            expect(spyManager.getHandlerSpy("updateAny")).toHaveBeenCalled();
            expect(result).toBe(mockBabylonMesh);
        });

        it("should return undefined when no entity type is detected", () => {
            const unknownEntity = { unknown: "type" };
            
            spyManager.setupDetectors();
            
            
            const result = draw.drawAny({ entity: unknownEntity as any });
            
            expect(result).toBeUndefined();
        });
    });

    describe("drawAnyNoReturn", () => {
        it("should call drawAny without returning value", () => {
            const spy = vi.spyOn(drawPrivate, "drawResolved").mockReturnValue(undefined);
            
            const result = draw.drawAnyNoReturn({ entity: [1, 2, 3] });
            
            expect(spy).toHaveBeenCalled();
            expect(result).toBeUndefined();
        });
    });

    describe("drawGridMesh", () => {
        it("should create grid mesh with default parameters", () => {
            const mockGridMaterial = {
                majorUnitFrequency: 0,
                minorUnitVisibility: 0,
                gridRatio: 0,
                backFaceCulling: false,
                mainColor: new BABYLON.Color3(1, 1, 1),
                lineColor: new BABYLON.Color3(0, 0, 0),
                opacity: 1,
            };
            vi.mocked(GridMaterial).mockImplementation(function () { return mockGridMaterial; });

            const mockGroundMesh = createMockMesh("ground");
            BABYLON.MeshBuilder.CreateGround = vi.fn().mockReturnValue(mockGroundMesh);

            const inputs: Inputs.Draw.SceneDrawGridMeshDto = {
                width: 100,
                height: 100,
                majorUnitFrequency: 10,
                minorUnitVisibility: 0.5,
                gridRatio: 1,
                backFaceCulling: false,
                mainColor: "#FFFFFF",
                secondaryColor: "#000000",
                opacity: 1,
                subdivisions: 10,
            };

            const result = draw.drawGridMesh(inputs);
            
            expect(result).toBeDefined();
            expect(BABYLON.MeshBuilder.CreateGround).toHaveBeenCalled();
        });

        it("should handle errors gracefully", () => {
            vi.mocked(GridMaterial).mockImplementation(() => {
                throw new Error("Grid material error");
            });

            const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
            
            const errorMesh = createMockMesh("error-ground");
            BABYLON.MeshBuilder.CreateGround = vi.fn().mockReturnValue(errorMesh);
            
            const inputs: Inputs.Draw.SceneDrawGridMeshDto = {
                width: 100,
                height: 100,
                majorUnitFrequency: 10,
                minorUnitVisibility: 0.5,
                gridRatio: 1,
                backFaceCulling: false,
                mainColor: "#FFFFFF",
                secondaryColor: "#000000",
                opacity: 1,
                subdivisions: 10,
            };

            const result = draw.drawGridMesh(inputs);
            
            expect(result).toBeDefined();
            expect(consoleSpy).toHaveBeenCalled();
            
            consoleSpy.mockRestore();
        });

        it("should set grid material properties correctly", () => {
            const mockGridMaterial = {
                majorUnitFrequency: 0,
                minorUnitVisibility: 0,
                gridRatio: 0,
                backFaceCulling: false,
                mainColor: new BABYLON.Color3(1, 1, 1),
                lineColor: new BABYLON.Color3(0, 0, 0),
                opacity: 1,
            };
            vi.mocked(GridMaterial).mockImplementation(function () { return mockGridMaterial; });

            const mockGroundMesh = createMockMesh("ground");
            BABYLON.MeshBuilder.CreateGround = vi.fn().mockReturnValue(mockGroundMesh);

            const inputs: Inputs.Draw.SceneDrawGridMeshDto = {
                width: 50,
                height: 75,
                majorUnitFrequency: 5,
                minorUnitVisibility: 0.8,
                gridRatio: 2,
                backFaceCulling: true,
                mainColor: "#FF0000",
                secondaryColor: "#00FF00",
                opacity: 0.7,
                subdivisions: 20,
            };

            draw.drawGridMesh(inputs);
            
            expect(mockGridMaterial.majorUnitFrequency).toBe(5);
            expect(mockGridMaterial.minorUnitVisibility).toBe(0.8);
            expect(mockGridMaterial.gridRatio).toBe(2);
            expect(mockGridMaterial.backFaceCulling).toBe(true);
            expect(mockGridMaterial.opacity).toBe(0.7);
        });
    });

    describe("drawGridMeshNoReturn", () => {
        it("should call drawGridMesh without returning value", () => {
            const mockMesh = createMockMesh("grid");
            const drawGridMesh = vi.spyOn(draw, "drawGridMesh").mockReturnValue(mockMesh);
            
            const inputs: Inputs.Draw.SceneDrawGridMeshDto = {
                width: 100,
                height: 100,
                majorUnitFrequency: 10,
                minorUnitVisibility: 0.5,
                gridRatio: 1,
                backFaceCulling: false,
                mainColor: "#FFFFFF",
                secondaryColor: "#000000",
                opacity: 1,
                subdivisions: 10,
            };
            
            const result = draw.drawGridMeshNoReturn(inputs);
            
            expect(drawGridMesh).toHaveBeenCalled();
            expect(result).toBeUndefined();
        });
    });

    describe("Options methods", () => {
        it("optionsSimple should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsSimple({ size: 5, colours: "#FF0000" });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawBasicGeometryOptions(), size: 5, colours: "#FF0000" });
        });

        it("optionsSimple should give the default for an option handed as undefined", () => {
            // Act
            const result = draw.optionsSimple({ size: undefined });

            // Assert
            expect(result.size).toBe(0.1);
        });

        it("optionsOcctShape should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsOcctShape({ precision: 0.05 });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawOcctShapeOptions(), precision: 0.05 });
        });

        it("optionsOcctShapeSimple should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsOcctShapeSimple({ faceColour: "#00ff00" });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawOcctShapeSimpleOptions(), faceColour: "#00ff00" });
        });

        it("optionsOcctShapeMaterial should keep the material it is given and fill the rest from the defaults", () => {
            // Arrange
            const faceMaterial = { name: "steel" };

            // Act
            const result = draw.optionsOcctShapeMaterial({ faceMaterial });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawOcctShapeMaterialOptions(), faceMaterial });
            expect(result.faceMaterial).toBe(faceMaterial);
        });

        it("optionsManifoldShapeMaterial should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsManifoldShapeMaterial({ crossSectionWidth: 4 });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), crossSectionWidth: 4 });
        });

        it("optionsBabylonNode should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsBabylonNode({ colorX: "#FF0000", size: 3 });

            // Assert
            expect(result).toEqual({ colorX: "#FF0000", colorY: "#00ff00", colorZ: "#0000ff", size: 3 });
        });
    });

    describe("Private handle methods", () => {
        it("handleTags should call tag.drawTags", () => {
            const mockTags = [{ tag: "test1" }, { tag: "test2" }];
            mockTag.drawTags = vi.fn((inputs) => inputs.tags);
            
            const result = drawPrivate.handleTags({ entity: mockTags });
            
            expect(mockTag.drawTags).toHaveBeenCalled();
            expect(result).toBeDefined();
            expect(result!.metadata.type).toBe(Inputs.Draw.drawingTypes.tags);
        });

        it("handleTags should use provided options when options are passed", () => {
            const mockTags = [{ tag: "test1" }, { tag: "test2" }];
            const customOptions = { updatable: true, size: 22 };
            mockTag.drawTags = vi.fn((inputs) => inputs.tags);
            
            const result = drawPrivate.handleTags({ entity: mockTags, options: customOptions });
            
            expect(mockTag.drawTags).toHaveBeenCalledWith(expect.objectContaining({
                updatable: true,
                size: 22
            }));
            expect(result).toBeDefined();
            expect(result!.metadata.type).toBe(Inputs.Draw.drawingTypes.tags);
        });

        it("handleTags should use provided options when options are passed", () => {
            const mockTags = [{ tag: "test1" }, { tag: "test2" }];
            const customOptions = { updatable: true, size: 22 };
            mockTag.drawTags = vi.fn((inputs) => inputs.tags);
            
            const result = drawPrivate.handleTags({ entity: mockTags, options: customOptions });
            
            expect(mockTag.drawTags).toHaveBeenCalledWith(expect.objectContaining({
                updatable: true,
                size: 22
            }));
            expect(result).toBeDefined();
            expect(result!.metadata.type).toBe(Inputs.Draw.drawingTypes.tags);
        });

        it("handleTag should call tag.drawTag", () => {
            const mockTag = { tag: "single" };
            const mockMesh = createMockMesh("tag");
            mockMesh.metadata = { options: {} };
            const drawTag = vi.fn().mockReturnValue(mockMesh);
            draw.tag.drawTag = drawTag;
            
            const result = drawPrivate.handleTag({ entity: mockTag });
            
            expect(drawTag).toHaveBeenCalled();
            expect(result).toBeDefined();
            expect(result!.metadata.type).toBe(Inputs.Draw.drawingTypes.tag);
        });

        it("handleVerbSurfaces should call drawHelper.drawSurfacesMultiColour", () => {
            const mockSurfaces = [{ surface: "test" }];
            const mockMesh = createMockMesh("surfaces");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurfacesMultiColour = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleVerbSurfaces({ entity: mockSurfaces });
            
            expect(mockDrawHelper.drawSurfacesMultiColour).toHaveBeenCalled();
            expect(result).toBeDefined();
        });

        it("handleVerbCurves should call drawHelper.drawCurves", () => {
            const mockCurves = [{ curve: "test" }];
            const mockMesh = createMockMesh("curves");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurves = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleVerbCurves({ entity: mockCurves });
            
            expect(mockDrawHelper.drawCurves).toHaveBeenCalled();
            expect(result).toBeDefined();
        });

        it("handleNodes should call node.drawNodes", () => {
            const mockNodes = [new BABYLON.TransformNode("node-1", mockScene), new BABYLON.TransformNode("node-2", mockScene)];
            mockNode.drawNodes = vi.fn();
            
            vi.spyOn(draw as any, "applyNodeSettingsAndMetadata").mockImplementation(() => undefined);
            
            const result = drawPrivate.handleNodes({ entity: mockNodes });
            
            expect(mockNode.drawNodes).toHaveBeenCalled();
            expect(result).toBe(mockNodes);
        });

        it("handlePoints should call drawHelper.drawPoints", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6]];
            const mockMesh = createMockMesh("points");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handlePoints({ entity: mockPoints });
            
            expect(mockDrawHelper.drawPoints).toHaveBeenCalled();
            expect(result).toBeDefined();
        });

        it("handleLines should call drawHelper.drawPolylinesWithColours", () => {
            const mockLines = [
                { start: [0, 0, 0], end: [1, 1, 1] },
                { start: [1, 1, 1], end: [2, 2, 2] }
            ];
            const mockMesh = createMockMesh("lines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleLines({ entity: mockLines });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalled();
            expect(result).toBeDefined();
        });

        it("handleLines should handle Segment3 format (arrays of points)", () => {
            const mockLinesAsSegments = [
                [[0, 0, 0], [1, 1, 1]],
                [[2, 2, 2], [3, 3, 3]]
            ] as Inputs.Base.Segment3[];
            const mockMesh = createMockMesh("lines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleLines({ entity: mockLinesAsSegments });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                polylines: expect.arrayContaining([
                    expect.objectContaining({ points: [[0, 0, 0], [1, 1, 1]] }),
                    expect.objectContaining({ points: [[2, 2, 2], [3, 3, 3]] })
                ])
            }));
            expect(result).toBeDefined();
        });

        it("handlePolylines should call drawHelper.drawPolylinesWithColours", () => {
            const mockPolylines = [
                { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] }
            ];
            const mockMesh = createMockMesh("polylines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handlePolylines({ entity: mockPolylines });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalled();
            expect(result).toBeDefined();
        });
    });

    describe("Entity type detection and handling", () => {
        it("should handle multiple points", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
            const mockMesh = createMockMesh("points");
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            
            vi.spyOn(draw as any, "handlePoints").mockReturnValue(mockMesh);
            
            
            draw.drawAny({ entity: mockPoints });
            
            expect(drawPrivate.handlePoints).toHaveBeenCalledWith({ entity: mockPoints });
        });

        it("should handle multiple lines", () => {
            const mockLines = [
                { start: [0, 0, 0], end: [1, 1, 1] },
                { start: [2, 2, 2], end: [3, 3, 3] }
            ];
            const mockMesh = createMockMesh("lines");
            mockDrawHelper.drawLines = vi.fn().mockReturnValue(mockMesh);
            
            
            vi.spyOn(draw as any, "handleLines").mockReturnValue(mockMesh);
            
            
            draw.drawAny({ entity: mockLines as any });
            
            expect(drawPrivate.handleLines).toHaveBeenCalledWith({ entity: mockLines });
        });

        it("should handle single point with options", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.size = 10;
            options.colours = "#00FF00";
            
            const mockMesh = createMockMesh("point");
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            
            vi.spyOn(draw as any, "handlePoint").mockReturnValue(mockMesh);
            
            
            draw.drawAny({ entity: mockPoint, options });
            
            expect(drawPrivate.handlePoint).toHaveBeenCalled();
        });

        it("should handle polyline with options", () => {
            const mockPolyline = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] };
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.size = 3;
            
            const mockMesh = createMockMesh("polyline");
            mockDrawHelper.drawPolylines = vi.fn().mockReturnValue(mockMesh);
            
            
            vi.spyOn(draw as any, "handlePolyline").mockReturnValue(mockMesh);
            
            
            draw.drawAny({ entity: mockPolyline as any, options });
            
            expect(drawPrivate.handlePolyline).toHaveBeenCalled();
        });
    });

    describe("Update scenarios", () => {
        it("should update existing mesh with new point data", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.point, options: {} };
            
            const newPoint = [5, 6, 7];
            const updatedMesh = createMockMesh("updated");
            
            
            vi.spyOn(draw as any, "handlePoint").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: newPoint, babylonMesh: mockMesh });
            
            expect(result).toBeDefined();
        });

        it("should update existing mesh with new line data", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.line, options: {} };
            
            const newLine = { start: [0, 0, 0], end: [10, 10, 10] };
            const updatedMesh = createMockMesh("updated");
            
            
            vi.spyOn(draw as any, "handleLine").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: newLine, babylonMesh: mockMesh });
            
            expect(result).toBeDefined();
        });

        it("should preserve options when updating mesh", () => {
            const mockMesh = createMockMesh("existing");
            const existingOptions = { size: 5, colours: "#FF0000" };
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.points, options: existingOptions };
            
            const newPoints = [[1, 2, 3], [4, 5, 6]];
            const updatedMesh = createMockMesh("updated");
            
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(updatedMesh);
            
            vi.spyOn(draw as any, "handlePoints").mockReturnValue(updatedMesh);
            
            drawPrivate.updateAny({ entity: newPoints, babylonMesh: mockMesh });
            
            expect(drawPrivate.handlePoints).toHaveBeenCalled();
        });
    });

    describe("Multiple instances", () => {
        it("should create independent Draw instances", () => {
            const draw2 = new Draw(partialMock<DrawHelper>(mockDrawHelper), partialMock<BabylonNode>(mockNode), partialMock<Tag>(mockTag), mockContext, testLook());
            
            expect(draw).not.toBe(draw2);
            expect(draw.context).toBe(draw2.context);
        });

        it("should handle different entities independently", () => {
            const draw2 = new Draw(partialMock<DrawHelper>(mockDrawHelper), partialMock<BabylonNode>(mockNode), partialMock<Tag>(mockTag), mockContext, testLook());
            
            const mockMesh1 = createMockMesh("mesh1");
            const mockMesh2 = createMockMesh("mesh2");
            
            vi.spyOn(draw, "drawAny").mockReturnValue(mockMesh1);
            vi.spyOn(draw2, "drawAny").mockReturnValue(mockMesh2);
            
            const result1 = draw.drawAny({ entity: [1, 2, 3] });
            const result2 = draw2.drawAny({ entity: [4, 5, 6] });
            
            expect(result1).not.toBe(result2);
        });
    });

    describe("Integration with services", () => {
        it("should integrate with DrawHelper service", () => {
            expect(draw.drawHelper).toBeDefined();
            expect(typeof draw.drawHelper).toBe("object");
        });

        it("should integrate with Node service", () => {
            expect(draw.node).toBeDefined();
            expect(typeof draw.node).toBe("object");
        });

        it("should integrate with Tag service", () => {
            expect(draw.tag).toBeDefined();
            expect(typeof draw.tag).toBe("object");
        });

        it("should integrate with Context", () => {
            expect(draw.context).toBeDefined();
            expect(draw.context.scene).toBe(mockScene);
        });
    });

    describe("updateAny method", () => {
        it("should update point type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.point, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handlePoint").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [1, 2, 3], babylonMesh: mockMesh });
            
            expect(drawPrivate.handlePoint).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update points type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.points, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handlePoints").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [[1, 2, 3]], babylonMesh: mockMesh });
            
            expect(drawPrivate.handlePoints).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update line type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.line, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleLine").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: { start: [0, 0, 0], end: [1, 1, 1] }, babylonMesh: mockMesh });
            
            expect(drawPrivate.handleLine).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update lines type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.lines, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleLines").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleLines).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update polyline type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.polyline, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handlePolyline").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: { points: [] }, babylonMesh: mockMesh });
            
            expect(drawPrivate.handlePolyline).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update polylines type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.polylines, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handlePolylines").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [], babylonMesh: mockMesh });
            
            expect(drawPrivate.handlePolylines).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update verbCurve type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.verbCurve, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleVerbCurve").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: {}, babylonMesh: mockMesh });
            
            expect(drawPrivate.handleVerbCurve).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update verbCurves type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.verbCurves, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleVerbCurves").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleVerbCurves).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update verbSurface type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.verbSurface, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleVerbSurface").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: {}, babylonMesh: mockMesh });
            
            expect(drawPrivate.handleVerbSurface).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update verbSurfaces type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.verbSurfaces, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleVerbSurfaces").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleVerbSurfaces).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update tag type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.tag, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleTag").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: {}, babylonMesh: mockMesh });
            
            expect(drawPrivate.handleTag).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update tags type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.tags, options: {} };
            
            const updatedMesh = createMockMesh("updated");
            
            vi.spyOn(draw as any, "handleTags").mockReturnValue(updatedMesh);
            
            const result = drawPrivate.updateAny({ entity: [], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleTags).toHaveBeenCalled();
            expect(result).toBe(updatedMesh);
        });

        it("should update node type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.node, options: {} };
            
            
            vi.spyOn(draw as any, "handleNode").mockReturnValue([1, 2, 3]);
            
            const result = drawPrivate.updateAny({ entity: [1, 2, 3], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleNode).toHaveBeenCalled();
            expect(result).toEqual([1, 2, 3]);
        });

        it("should update nodes type mesh", () => {
            const mockMesh = createMockMesh("existing");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.nodes, options: {} };
            
            
            vi.spyOn(draw as any, "handleNodes").mockReturnValue([[1, 2, 3]]);
            
            const result = drawPrivate.updateAny({ entity: [[1, 2, 3]], babylonMesh: mockMesh });
            
            expect(drawPrivate.handleNodes).toHaveBeenCalled();
            expect(result).toEqual([[1, 2, 3]]);
        });

        it("should return undefined for unknown type", () => {
            const mockMesh = createMockMesh("existing");
            
            mockMesh.metadata = { type: "unknown" as any, options: {} };
            
            const result = drawPrivate.updateAny({ entity: {}, babylonMesh: mockMesh });
            
            expect(result).toBeUndefined();
        });

        it("should return undefined if mesh has no metadata", () => {
            const mockMesh = createMockMesh("existing");
            
            const result = drawPrivate.updateAny({ entity: {}, babylonMesh: mockMesh });
            
            expect(result).toBeUndefined();
        });
    });

    describe("Single entity handle methods", () => {
        it("handlePoint should call drawHelper.drawPoint", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("point");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoint = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handlePoint({ entity: mockPoint });
            
            expect(mockDrawHelper.drawPoint).toHaveBeenCalledWith(expect.objectContaining({
                point: mockPoint
            }));
            expect(result).toBeDefined();
        });

        it("handlePoint should use existing options from babylonMesh metadata", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("point");
            mockMesh.metadata = { options: { size: 10, colours: "#FF0000" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            mockDrawHelper.drawPoint = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoint({ entity: mockPoint, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPoint).toHaveBeenCalledWith(expect.objectContaining({
                size: 10,
                colours: "#FF0000"
            }));
        });

        it("handleLine should call drawHelper.drawPolylinesWithColours with line object", () => {
            const mockLine = { start: [0, 0, 0], end: [1, 1, 1] };
            const mockMesh = createMockMesh("line");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleLine({ entity: mockLine });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                polylines: [{ points: [[0, 0, 0], [1, 1, 1]] }]
            }));
            expect(result).toBeDefined();
        });

        it("handleLine should handle segment array format", () => {
            const mockLine = [[0, 0, 0], [1, 1, 1]];
            const mockMesh = createMockMesh("line");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleLine({ entity: mockLine });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                polylines: [{ points: [[0, 0, 0], [1, 1, 1]] }]
            }));
            expect(result).toBeDefined();
        });

        it("handlePolyline should call drawHelper.drawPolylineClose", () => {
            const mockPolyline = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] };
            const mockMesh = createMockMesh("polyline");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handlePolyline({ entity: mockPolyline });
            
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({
                polyline: mockPolyline
            }));
            expect(result).toBeDefined();
        });

        it("should draw a polyline given no options in the look the line defaults give, and one with options as they are", () => {
            // Arrange
            const polyline = { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] };
            const mockMesh = createMockMesh("polyline");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            mockContext.drawDefaults = { lines: { colours: "#ffffff" } };
            const own = new Inputs.Draw.DrawBasicGeometryOptions();
            own.colours = "#00ff00";

            // Act
            drawPrivate.handlePolyline({ entity: polyline });
            drawPrivate.handlePolyline({ entity: polyline, options: own });

            // Assert
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenNthCalledWith(1, expect.objectContaining({ colours: "#ffffff", size: 2 }));
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenNthCalledWith(2, expect.objectContaining({ colours: "#00ff00" }));
        });

        it("should draw every kind of line given no options in the line defaults", () => {
            // Arrange
            const drawnLike = (name: string): BABYLON.Mesh => {
                const mesh = createMockMesh(name);
                mesh.getChildMeshes = vi.fn().mockReturnValue([]);
                return mesh;
            };
            mockContext.drawDefaults = { lines: { colours: "#ffffff" } };
            mockDrawHelper.drawPolylinesWithColours = vi.fn(() => drawnLike("lines"));
            mockDrawHelper.drawCurve = vi.fn(() => drawnLike("curve"));
            mockDrawHelper.drawCurves = vi.fn(() => drawnLike("curves"));
            const curve = { tessellate: () => [[0, 0, 0], [1, 0, 0]] };

            // Act
            const drawn = [
                drawPrivate.handleLines({ entity: [{ start: [0, 0, 0], end: [1, 0, 0] }] }),
                drawPrivate.handleLine({ entity: { start: [0, 0, 0], end: [1, 0, 0] } }),
                drawPrivate.handlePolylines({ entity: [{ points: [[0, 0, 0], [1, 0, 0]] }] }),
                drawPrivate.handleVerbCurve({ entity: curve }),
                drawPrivate.handleVerbCurves({ entity: [curve] }),
            ];

            // Assert
            expect(drawn.map(mesh => (mesh?.metadata as { options: { colours: string } }).options.colours)).toEqual(["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff"]);
        });

        it("should draw Manifold and JSCAD solids given no options in their own defaults", async () => {
            // Arrange
            mockContext.drawDefaults = { manifold: { faceColour: "#00ff00" }, jscad: { colours: "#0000ff" } };
            mockDrawHelper.drawManifoldOrCrossSection = vi.fn().mockResolvedValue(createMockMesh("manifold"));
            mockDrawHelper.drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(createMockMesh("jscad"));
            const solid: Inputs.JSCAD.JSCADGeom3 = { polygons: [], transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };

            // Act
            await drawPrivate.handleManifoldShape({ entity: { hash: 1, type: "manifold-shape" } });
            await drawPrivate.handleJscadMesh({ entity: {} }, solid);

            // Assert
            expect(mockDrawHelper.drawManifoldOrCrossSection).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#00ff00" }));
            expect(mockDrawHelper.drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({ colours: "#0000ff" }));
        });

        it("should draw lists of shapes and solids given no options in their defaults, and meshes from the kernel in the shape defaults", async () => {
            // Arrange
            mockContext.drawDefaults = { occt: { faceColour: "#ffffff" }, manifold: { faceColour: "#00ff00" } };
            mockDrawHelper.drawShapes = vi.fn().mockResolvedValue(createMockMesh("shapes"));
            mockDrawHelper.drawManifoldsOrCrossSections = vi.fn().mockResolvedValue(createMockMesh("manifolds"));
            mockDrawHelper.handleDecomposedMesh = vi.fn().mockResolvedValue(createMockMesh("decomposed"));

            // Act
            await drawPrivate.handleOcctShapes({ entity: [{ type: "occ-shape", hash: 1 }, { type: "occ-shape", hash: 2 }] });
            await drawPrivate.handleManifoldShapes({ entity: [{ hash: 1, type: "manifold-shape" }] });
            await drawPrivate.handleDecomposedMeshShape({ entity: new Inputs.OCCT.DecomposedMeshDto([], []) });

            // Assert
            expect(mockDrawHelper.drawShapes).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#ffffff" }));
            expect(mockDrawHelper.drawManifoldsOrCrossSections).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#00ff00" }));
            expect(mockDrawHelper.handleDecomposedMesh).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#ffffff" }), expect.anything(), expect.objectContaining({ faceColour: "#ffffff" }));
        });

        it("should keep, on what it drew from the kernel's meshes, the options before sizing, so a redraw sizes them again", async () => {
            // Arrange
            mockContext.drawDefaults = { occt: { edgeWidthBySize: true } };
            const drawn = createMockMesh("decomposed");
            mockDrawHelper.handleDecomposedMesh = vi.fn().mockResolvedValue(drawn);
            vi.spyOn(mockDrawHelper, "withEdgeWidthSized").mockImplementation(options => ({ ...options, edgeWidth: 9, edgeWidthBySize: false }));

            // Act
            await drawPrivate.handleDecomposedMeshShape({ entity: new Inputs.OCCT.DecomposedMeshDto([], []) });

            // Assert
            expect((drawn.metadata as { options: Inputs.Draw.DrawOcctShapeOptions }).options).toEqual(expect.objectContaining({ edgeWidth: 2, edgeWidthBySize: true }));
        });

        it("should redraw a mesh in the options it was drawn in, not in the defaults", async () => {
            // Arrange
            mockContext.drawDefaults = { occt: { faceColour: "#ffffff" } };
            const earlier = createMockMeshWithMetadata("occt", Inputs.Draw.drawingTypes.occt, { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#123456" });
            mockDrawHelper.drawShape = vi.fn().mockResolvedValue(createMockMesh("occt"));

            // Act
            await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 7 }, babylonMesh: earlier });

            // Assert
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({ faceColour: "#123456" }));
        });

        it("should take options given as null for no options, drawing in the defaults", () => {
            // Arrange
            const polyline = { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] };
            const mockMesh = createMockMesh("polyline");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            mockContext.drawDefaults = { lines: { colours: "#ffffff" } };

            // Act
            drawPrivate.handlePolyline({ entity: polyline, options: null });

            // Assert
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({ colours: "#ffffff", size: 2 }));
        });

        it("should size the edges of meshes drawn from the kernel's buffers, a list by all of them together", async () => {
            // Arrange
            const sizing = vi.spyOn(mockDrawHelper, "withEdgeWidthSized");
            mockDrawHelper.handleDecomposedMesh = vi.fn().mockResolvedValue(createMockMesh("decomposed"));
            const one = new Inputs.OCCT.DecomposedMeshDto([], []);
            const another = new Inputs.OCCT.DecomposedMeshDto([], []);

            // Act
            await drawPrivate.handleDecomposedMeshShape({ entity: one });
            await drawPrivate.handleDecomposedMeshes({ entity: [one, another] });

            // Assert
            expect(sizing.mock.calls.map(call => call[1])).toEqual([[one], [one, another]]);
        });

        it("should draw a JSCAD path as a closed three-dimensional polyline, not as its raw 2D points", () => {
            // Arrange
            const path: Inputs.JSCAD.JSCADPath2 = {
                points: [[0, 0], [1, 0], [1, 1]],
                isClosed: true,
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            };
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylineClose");

            // Act
            draw.drawAny({ entity: path });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({
                polyline: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0]] }
            }));
        });

        it("should leave an open JSCAD path open", () => {
            // Arrange
            const path: Inputs.JSCAD.JSCADPath2 = {
                points: [[0, 0], [1, 0]],
                isClosed: false,
                transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            };
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylineClose");

            // Act
            draw.drawAny({ entity: path });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({
                polyline: { points: [[0, 0, 0], [1, 0, 0]] }
            }));
        });

        it("handleVerbSurface should call drawHelper.drawSurface", () => {
            const mockSurface = { surface: "test" };
            const mockMesh = createMockMesh("surface");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurface = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleVerbSurface({ entity: mockSurface });
            
            expect(mockDrawHelper.drawSurface).toHaveBeenCalledWith(expect.objectContaining({
                surface: mockSurface
            }));
            expect(result).toBeDefined();
        });

        it("handleVerbCurve should call drawHelper.drawCurve", () => {
            const mockCurve = { curve: "test" };
            const mockMesh = createMockMesh("curve");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurve = vi.fn().mockReturnValue(mockMesh);
            
            const result = drawPrivate.handleVerbCurve({ entity: mockCurve });
            
            expect(mockDrawHelper.drawCurve).toHaveBeenCalledWith(expect.objectContaining({
                curve: mockCurve
            }));
            expect(result).toBeDefined();
        });

        it("handleNode should call node.drawNode", () => {
            const mockNode = new BABYLON.TransformNode("node-1", mockScene);
            const drawNode = vi.fn();
            draw.node.drawNode = drawNode;
            
            
            vi.spyOn(draw as any, "applyNodeSettingsAndMetadata").mockImplementation(() => undefined);
            
            const result = drawPrivate.handleNode({ entity: mockNode });
            
            expect(drawNode).toHaveBeenCalledWith(expect.objectContaining({
                node: mockNode
            }));
            expect(result).toBe(mockNode);
        });
    });

    describe("Async handle methods", () => {
        it("handleJscadMesh should call drawHelper.drawSolidOrPolygonMesh", async () => {
            const mockJscadMesh = jscadSolid();
            const mockMesh = createMockMesh("jscad");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleJscadMesh({ entity: mockJscadMesh }, mockJscadMesh);
            
            expect(mockDrawHelper.drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({
                mesh: mockJscadMesh
            }));
            expect(result).toBeDefined();
        });

        it("handleJscadMeshes should call drawHelper.drawSolidOrPolygonMeshes", async () => {
            const mockJscadMeshes = [jscadSolid(), jscadSolid()];
            const mockMesh = createMockMesh("jscad-meshes");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMeshes = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleJscadMeshes({ entity: mockJscadMeshes }, mockJscadMeshes);
            
            expect(mockDrawHelper.drawSolidOrPolygonMeshes).toHaveBeenCalledWith(expect.objectContaining({
                meshes: mockJscadMeshes
            }));
            expect(result).toBeDefined();
        });

        it("handleOcctShape should call drawHelper.drawShape", async () => {
            const mockOcctShape: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const mockMesh = createMockMesh("occt");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShape = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleOcctShape({ entity: mockOcctShape });
            
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({
                shape: mockOcctShape
            }));
            expect(result).toBeDefined();
        });

        it("handleOcctShapes should call drawHelper.drawShapes", async () => {
            const mockOcctShapes: Inputs.OCCT.TopoDSShapePointer[] = [{ type: "occ-shape", hash: 1 }, { type: "occ-shape", hash: 2 }];
            const mockMesh = createMockMesh("occt-shapes");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShapes = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleOcctShapes({ entity: mockOcctShapes });
            
            expect(mockDrawHelper.drawShapes).toHaveBeenCalledWith(expect.objectContaining({
                shapes: mockOcctShapes
            }));
            expect(result).toBeDefined();
        });

        it("handleManifoldShape should call drawHelper.drawManifoldOrCrossSection", async () => {
            const mockManifoldShape: Inputs.Manifold.ManifoldPointer = { type: "manifold-shape", hash: 1 };
            const mockMesh = createMockMesh("manifold");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldOrCrossSection = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleManifoldShape({ entity: mockManifoldShape });
            
            expect(mockDrawHelper.drawManifoldOrCrossSection).toHaveBeenCalledWith(expect.objectContaining({
                manifoldOrCrossSection: mockManifoldShape
            }));
            expect(result).toBeDefined();
        });

        it("handleManifoldShapes should call drawHelper.drawManifoldsOrCrossSections", async () => {
            const mockManifoldShapes: Inputs.Manifold.ManifoldPointer[] = [{ type: "manifold-shape", hash: 1 }, { type: "manifold-shape", hash: 2 }];
            const mockMesh = createMockMesh("manifold-shapes");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldsOrCrossSections = vi.fn().mockResolvedValue(mockMesh);
            
            const result = await drawPrivate.handleManifoldShapes({ entity: mockManifoldShapes });
            
            expect(mockDrawHelper.drawManifoldsOrCrossSections).toHaveBeenCalledWith(expect.objectContaining({
                manifoldsOrCrossSections: mockManifoldShapes
            }));
            expect(result).toBeDefined();
        });

        it("handleManifoldMesh should draw the mesh it is given with the Manifold options, tagged as Manifold", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const drawn = createMockMesh("manifold-mesh");
            drawn.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldMesh = vi.fn().mockReturnValue(drawn);

            // Act
            const result = await drawPrivate.handleManifoldMesh({ entity: mesh, options: { faceColour: "#00ff00" } });

            // Assert
            expect(mockDrawHelper.drawManifoldMesh).toHaveBeenCalledWith(mesh, expect.objectContaining({ faceColour: "#00ff00", minSharpAngle: 40 }));
            expect(result).toBe(drawn);
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.manifold);
        });

        it("handleManifoldMeshes should draw the list with the options the redrawn mesh kept", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const drawn = createMockMesh("manifold-meshes");
            drawn.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldMeshes = vi.fn().mockReturnValue(drawn);
            const previous = createMockMesh("previous");
            previous.metadata = { options: { faceColour: "#123456" } };

            // Act
            const result = await drawPrivate.handleManifoldMeshes({ entity: [mesh, mesh], babylonMesh: previous });

            // Assert
            expect(mockDrawHelper.drawManifoldMeshes).toHaveBeenCalledWith([mesh, mesh], expect.objectContaining({ faceColour: "#123456" }));
            expect(result).toBe(drawn);
        });

        it("handleManifoldMesh should keep the options the redrawn mesh kept, and handleManifoldMeshes the ones it is given", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const drawn = createMockMesh("manifold-mesh");
            mockDrawHelper.drawManifoldMesh = vi.fn().mockReturnValue(drawn);
            mockDrawHelper.drawManifoldMeshes = vi.fn().mockReturnValue(drawn);
            const previous = createMockMesh("previous");
            previous.metadata = { options: { faceColour: "#654321" } };

            // Act
            await drawPrivate.handleManifoldMesh({ entity: mesh, babylonMesh: previous });
            await drawPrivate.handleManifoldMeshes({ entity: [mesh], options: { faceOpacity: 0.5 } });

            // Assert
            expect(mockDrawHelper.drawManifoldMesh).toHaveBeenCalledWith(mesh, expect.objectContaining({ faceColour: "#654321" }));
            expect(mockDrawHelper.drawManifoldMeshes).toHaveBeenCalledWith([mesh], expect.objectContaining({ faceOpacity: 0.5 }));
        });

        it("should reach the Manifold mesh handlers from drawAnyAsync, for one mesh and for a list", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const one = createMockMesh("manifold-mesh");
            const many = createMockMesh("manifold-meshes");
            mockDrawHelper.drawManifoldMesh = vi.fn().mockReturnValue(one);
            mockDrawHelper.drawManifoldMeshes = vi.fn().mockReturnValue(many);

            // Act
            const single = await draw.drawAnyAsync({ entity: mesh });
            const list = await draw.drawAnyAsync({ entity: [mesh, mesh] });

            // Assert
            expect(single).toBe(one);
            expect(list).toBe(many);
        });

        it("should draw an indexed mesh and a list of them from drawAnyAsync with the Manifold options, tagged as indexed meshes", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
            const withNormals: Inputs.Base.IndexedMesh = { ...mesh, normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] };
            const one = createMockMesh("indexed-mesh");
            const many = createMockMesh("indexed-meshes");
            mockDrawHelper.drawIndexedMesh = vi.fn().mockReturnValue(one);
            mockDrawHelper.drawIndexedMeshes = vi.fn().mockReturnValue(many);
            mockDrawHelper.drawManifoldMesh = vi.fn();

            // Act
            const single = await draw.drawAnyAsync({ entity: mesh, options: { faceColour: "#00ff00" } });
            const list = await draw.drawAnyAsync({ entity: [mesh, withNormals] });

            // Assert
            expect(single).toBe(one);
            expect(list).toBe(many);
            expect(mockDrawHelper.drawIndexedMesh).toHaveBeenCalledWith(mesh, expect.objectContaining({ faceColour: "#00ff00", minSharpAngle: 40, computeNormals: true }));
            expect(mockDrawHelper.drawIndexedMeshes).toHaveBeenCalledWith([mesh, withNormals], expect.objectContaining({ minSharpAngle: 40 }));
            expect(mockDrawHelper.drawManifoldMesh).not.toHaveBeenCalled();
            expect([one.metadata.type, many.metadata.type]).toEqual([Inputs.Draw.drawingTypes.indexedMesh, Inputs.Draw.drawingTypes.indexedMesh]);
        });

        it("should redraw an indexed mesh and a list of them with the options the earlier mesh kept", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
            const drawn = createMockMesh("indexed-mesh");
            mockDrawHelper.drawIndexedMesh = vi.fn().mockReturnValue(drawn);
            mockDrawHelper.drawIndexedMeshes = vi.fn().mockReturnValue(drawn);
            const previous = createMockMesh("previous");
            previous.metadata = { options: { faceColour: "#654321" } };

            // Act
            await draw.drawAnyAsync({ entity: mesh, babylonMesh: previous });
            await draw.drawAnyAsync({ entity: [mesh], babylonMesh: previous });

            // Assert
            expect(mockDrawHelper.drawIndexedMesh).toHaveBeenCalledWith(mesh, expect.objectContaining({ faceColour: "#654321" }));
            expect(mockDrawHelper.drawIndexedMeshes).toHaveBeenCalledWith([mesh], expect.objectContaining({ faceColour: "#654321" }));
        });

        it("handleJscadMesh should use options from babylonMesh metadata", async () => {
            const mockJscadMesh = jscadSolid();
            const mockMesh = createMockMesh("jscad");
            mockMesh.metadata = { options: { size: 5 } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(mockMesh);
            
            await drawPrivate.handleJscadMesh({ entity: mockJscadMesh, babylonMesh: mockMesh }, mockJscadMesh);
            
            expect(mockDrawHelper.drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({
                size: 5
            }));
        });

        it("handleOcctShape should use options from babylonMesh metadata", async () => {
            const mockOcctShape: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const mockMesh = createMockMesh("occt");
            mockMesh.metadata = { options: { drawEdges: true } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShape = vi.fn().mockResolvedValue(mockMesh);
            
            await drawPrivate.handleOcctShape({ entity: mockOcctShape, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({
                drawEdges: true
            }));
        });
        it("handleOcctShape should give the default for an option handed as undefined and keep the rest", async () => {
            // Arrange
            const mockOcctShape: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const drawShape = vi.fn().mockResolvedValue(createMockMesh("occt"));
            mockDrawHelper.drawShape = drawShape;

            // Act
            await drawPrivate.handleOcctShape({ entity: mockOcctShape, options: { precision: undefined, faceColour: "#00ff00" } });

            // Assert
            expect(drawShape).toHaveBeenCalledWith(expect.objectContaining({ shape: mockOcctShape, precision: 0.01, faceColour: "#00ff00", edgeWidth: 2 }));
        });

        it("handleManifoldShape should draw the entity it is given when the options it redraws with name another", async () => {
            // Arrange
            const previous: Inputs.Manifold.ManifoldPointer = { type: "manifold-shape", hash: 1 };
            const current: Inputs.Manifold.ManifoldPointer = { type: "manifold-shape", hash: 2 };
            const mockMesh = createMockMesh("manifold");
            mockMesh.metadata = { options: { manifoldOrCrossSection: previous, faceColour: "#00ff00" } };
            const drawManifold = vi.fn().mockResolvedValue(mockMesh);
            mockDrawHelper.drawManifoldOrCrossSection = drawManifold;

            // Act
            await drawPrivate.handleManifoldShape({ entity: current, babylonMesh: mockMesh });

            // Assert
            expect(drawManifold).toHaveBeenCalledWith(expect.objectContaining({ manifoldOrCrossSection: current, faceColour: "#00ff00" }));
        });

        it("handleManifoldShapes should draw the entities it is given when the options it redraws with name others", async () => {
            // Arrange
            const previous: Inputs.Manifold.ManifoldPointer[] = [{ type: "manifold-shape", hash: 1 }];
            const current: Inputs.Manifold.ManifoldPointer[] = [{ type: "manifold-shape", hash: 2 }];
            const mockMesh = createMockMesh("manifold-shapes");
            mockMesh.metadata = { options: { manifoldsOrCrossSections: previous } };
            const drawManifolds = vi.fn().mockResolvedValue(mockMesh);
            mockDrawHelper.drawManifoldsOrCrossSections = drawManifolds;

            // Act
            await drawPrivate.handleManifoldShapes({ entity: current, babylonMesh: mockMesh });

            // Assert
            expect(drawManifolds).toHaveBeenCalledWith(expect.objectContaining({ manifoldsOrCrossSections: current, crossSectionWidth: 2 }));
        });
    });

    describe("applyNodeSettingsAndMetadata", () => {
        it("should make the triad meshes unpickable, because a drawn node is a helper not geometry", () => {
            // Arrange
            const node = new BABYLON.TransformNode("node-1", mockScene);
            const axis = createMockMesh("axis");

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, {}, node, [axis]);

            // Assert
            expect(axis.isPickable).toBe(false);
        });

        it("should stamp the drawing type so handing the node back finds its way to the update path", () => {
            // Arrange
            const node = new BABYLON.TransformNode("node-1", mockScene);
            const options = { size: 3 };

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, options, node, []);

            // Assert
            expect(node.metadata).toEqual({ type: Inputs.Draw.drawingTypes.node, options });
        });

        it("should merge into existing metadata rather than replacing it", () => {
            // Arrange
            const node = new BABYLON.TransformNode("node-1", mockScene);
            node.metadata = { keptByTheHost: true };

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, {}, node, []);

            // Assert
            expect(node.metadata.keptByTheHost).toBe(true);
        });

        it("should register the triad meshes as shadow casters, which the node itself cannot be", () => {
            // Arrange
            const node = new BABYLON.TransformNode("node-1", mockScene);
            const axis = createMockMesh("axis");
            const addShadowCaster = vi.fn();
            mockScene.metadata.shadowGenerators = [{ addShadowCaster }];

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, {}, node, [axis]);

            // Assert
            expect(addShadowCaster).toHaveBeenCalledWith(axis);
        });

        it("should leave meshes the node already had alone, because any node can be drawn", () => {
            // Arrange
            const node = new BABYLON.TransformNode("loaded-model-root", mockScene);
            const modelMesh = createMockMesh("a-mesh-of-the-loaded-model");
            modelMesh.isPickable = true;
            vi.spyOn(node, "getChildMeshes").mockReturnValue([modelMesh]);
            const triad = createMockMesh("axis");
            const addShadowCaster = vi.fn();
            mockScene.metadata.shadowGenerators = [{ addShadowCaster }];

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, {}, node, [triad]);

            // Assert
            expect(modelMesh.isPickable).toBe(true);
            expect(addShadowCaster).toHaveBeenCalledWith(triad);
            expect(addShadowCaster).not.toHaveBeenCalledWith(modelMesh);
        });

        it("should honour a shadows-off opt-out already on the node", () => {
            // Arrange
            const node = new BABYLON.TransformNode("node-1", mockScene);
            const axis = createMockMesh("axis");
            const addShadowCaster = vi.fn();
            mockScene.metadata.shadowGenerators = [{ addShadowCaster }];
            node.metadata = { shadows: false };

            // Act
            drawPrivate.applyNodeSettingsAndMetadata(Inputs.Draw.drawingTypes.node, {}, node, [axis]);

            // Assert
            expect(addShadowCaster).not.toHaveBeenCalled();
        });
    });

    describe("applyGlobalSettingsAndMetadataAndShadowCasting", () => {
        it("should set mesh as not pickable", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockMesh.isPickable).toBe(false);
        });

        it("should set child meshes as not pickable", () => {
            const mockMesh = createMockMesh("test");
            const childMesh1 = createMockMesh("child1");
            const childMesh2 = createMockMesh("child2");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([childMesh1, childMesh2]);
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(childMesh1.isPickable).toBe(false);
            expect(childMesh2.isPickable).toBe(false);
        });

        it("should set metadata on mesh", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            const options = { size: 5 };
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                options,
                mockMesh
            );
            
            expect(mockMesh.metadata).toBeDefined();
            expect(mockMesh.metadata.type).toBe(Inputs.Draw.drawingTypes.point);
            expect(mockMesh.metadata.options).toBe(options);
        });

        it("should preserve existing metadata", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.metadata = { existingProp: "value" };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockMesh.metadata.existingProp).toBe("value");
            expect(mockMesh.metadata.type).toBe(Inputs.Draw.drawingTypes.point);
        });

        it("should enable shadows by default", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            const mockShadowGenerator = {
                addShadowCaster: vi.fn()
            };
            mockScene.metadata.shadowGenerators = [mockShadowGenerator];
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockMesh.receiveShadows).toBe(true);
            expect(mockShadowGenerator.addShadowCaster).toHaveBeenCalledWith(mockMesh);
        });

        it("should disable shadows when metadata.shadows is false", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.metadata = { shadows: false };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            const mockShadowGenerator = {
                addShadowCaster: vi.fn()
            };
            mockScene.metadata.shadowGenerators = [mockShadowGenerator];
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockMesh.receiveShadows).toBeUndefined();
            expect(mockShadowGenerator.addShadowCaster).not.toHaveBeenCalled();
        });

        it("should handle child meshes with shadows", () => {
            const mockMesh = createMockMesh("test");
            const childMesh = createMockMesh("child");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([childMesh]);
            
            const mockShadowGenerator = {
                addShadowCaster: vi.fn()
            };
            mockScene.metadata.shadowGenerators = [mockShadowGenerator];
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(childMesh.receiveShadows).toBe(true);
            expect(mockShadowGenerator.addShadowCaster).toHaveBeenCalledWith(childMesh);
        });

        it("should handle multiple shadow generators", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            
            const mockShadowGenerator1 = { addShadowCaster: vi.fn() };
            const mockShadowGenerator2 = { addShadowCaster: vi.fn() };
            mockScene.metadata.shadowGenerators = [mockShadowGenerator1, mockShadowGenerator2];
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockShadowGenerator1.addShadowCaster).toHaveBeenCalledWith(mockMesh);
            expect(mockShadowGenerator2.addShadowCaster).toHaveBeenCalledWith(mockMesh);
        });

        it("should not crash when result is undefined", () => {
            expect(() => {
                drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                    Inputs.Draw.drawingTypes.point,
                    {},
                    undefined
                );
            }).not.toThrow();
        });

        it("should handle empty shadow generators array", () => {
            const mockMesh = createMockMesh("test");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockScene.metadata.shadowGenerators = [];
            
            drawPrivate.applyGlobalSettingsAndMetadataAndShadowCasting(
                Inputs.Draw.drawingTypes.point,
                {},
                mockMesh
            );
            
            expect(mockMesh.receiveShadows).toBeUndefined();
        });
    });

    describe("Options preservation in handle methods", () => {
        it("handlePoints should use custom options when provided", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6]];
            const customOptions = { size: 15, colours: "#00FF00" };
            const mockMesh = createMockMesh("points");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoints({ entity: mockPoints, options: customOptions });
            
            expect(mockDrawHelper.drawPoints).toHaveBeenCalledWith(expect.objectContaining({
                size: 15,
                colours: "#00FF00"
            }));
        });

        it("handlePoints should use metadata options when babylonMesh provided and no options", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6]];
            const mockMesh = createMockMesh("points");
            mockMesh.metadata = { options: { size: 20, colours: "#FF00FF" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoints({ entity: mockPoints, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPoints).toHaveBeenCalledWith(expect.objectContaining({
                size: 20,
                colours: "#FF00FF"
            }));
        });

        it("handleLines should use default polyline options when no options provided", () => {
            const mockLines = [{ start: [0, 0, 0], end: [1, 1, 1] }];
            const mockMesh = createMockMesh("lines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleLines({ entity: mockLines });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 2,
                colours: "#ff00ff"
            }));
        });

        it("handleLines should use metadata options when babylonMesh provided and no options", () => {
            const mockLines = [{ start: [0, 0, 0], end: [1, 1, 1] }];
            const mockMesh = createMockMesh("lines");
            mockMesh.metadata = { options: { size: 7, colours: "#00FFFF" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleLines({ entity: mockLines, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 7,
                colours: "#00FFFF"
            }));
        });

        it("handleVerbCurves should use metadata options when babylonMesh provided", () => {
            const mockCurves = [{ curve: "test" }];
            const mockMesh = createMockMesh("curves");
            mockMesh.metadata = { options: { size: 8 } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurves = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbCurves({ entity: mockCurves, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawCurves).toHaveBeenCalledWith(expect.objectContaining({
                size: 8
            }));
        });

        it("handleNode should use default node options", () => {
            const mockNodeData = new BABYLON.TransformNode("node-1", mockScene);
            const drawNode = vi.fn();
            draw.node.drawNode = drawNode;
            
            vi.spyOn(draw as any, "applyNodeSettingsAndMetadata").mockImplementation(() => undefined);
            
            drawPrivate.handleNode({ entity: mockNodeData });
            
            expect(drawNode).toHaveBeenCalledWith(expect.objectContaining({
                colorX: "#ff0000",
                colorY: "#00ff00",
                colorZ: "#0000ff",
                size: 2
            }));
        });

        it("handleNode should use metadata options when babylonMesh provided and no options", () => {
            const mockNodeData = new BABYLON.TransformNode("node-1", mockScene);
            const mockMesh = createMockMesh("node");
            mockMesh.metadata = { options: { size: 25, colorX: "#AABBCC", colorY: "#DDEEFF" } };
            const drawNode = vi.fn();
            draw.node.drawNode = drawNode;
            
            vi.spyOn(draw as any, "applyNodeSettingsAndMetadata").mockImplementation(() => undefined);
            
            drawPrivate.handleNode({ entity: mockNodeData, babylonMesh: mockMesh });
            
            expect(drawNode).toHaveBeenCalledWith(expect.objectContaining({
                size: 25,
                colorX: "#AABBCC",
                colorY: "#DDEEFF"
            }));
        });

        it("handlePolyline should use metadata options when babylonMesh provided", () => {
            const mockPolyline = { points: [[0, 0, 0], [1, 1, 1]] };
            const mockMesh = createMockMesh("polyline");
            mockMesh.metadata = { options: { size: 10, colours: "#123456" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePolyline({ entity: mockPolyline, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({
                size: 10,
                colours: "#123456"
            }));
        });

        it("handleLine should use metadata options when babylonMesh provided", () => {
            const mockLine = { start: [0, 0, 0], end: [1, 1, 1] };
            const mockMesh = createMockMesh("line");
            mockMesh.metadata = { options: { size: 5, colours: "#abcdef" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleLine({ entity: mockLine, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 5,
                colours: "#abcdef"
            }));
        });

        it("handlePoint should use metadata options when babylonMesh provided", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const mockMesh = createMockMesh("point");
            mockMesh.metadata = { options: { size: 12, colours: "#ffffff" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoint = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoint({ entity: mockPoint, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPoint).toHaveBeenCalledWith(expect.objectContaining({
                size: 12,
                colours: "#ffffff"
            }));
        });

        it("handlePolylines should use metadata options when babylonMesh provided", () => {
            const mockPolylines = [{ points: [[0, 0, 0], [1, 1, 1]] }, { points: [[2, 2, 2], [3, 3, 3]] }];
            const mockMesh = createMockMesh("polylines");
            mockMesh.metadata = { options: { size: 3, colours: "#aabbcc" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePolylines({ entity: mockPolylines, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 3,
                colours: "#aabbcc"
            }));
        });

        it("handleVerbCurve should use metadata options when babylonMesh provided", () => {
            const mockCurve = { degree: 3, controlPoints: [] };
            const mockMesh = createMockMesh("curve");
            mockMesh.metadata = { options: { size: 6, colours: "#112233" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurve = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbCurve({ entity: mockCurve, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawCurve).toHaveBeenCalledWith(expect.objectContaining({
                size: 6,
                colours: "#112233"
            }));
        });

        it("handleVerbSurface should use metadata options when babylonMesh provided", () => {
            const mockSurface = { degreeU: 3, degreeV: 3, controlPoints: [] };
            const mockMesh = createMockMesh("surface");
            mockMesh.metadata = { options: { size: 7, colours: "#445566" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurface = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbSurface({ entity: mockSurface, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawSurface).toHaveBeenCalledWith(expect.objectContaining({
                size: 7,
                colours: "#445566"
            }));
        });

        it("handleVerbSurfaces should use metadata options when babylonMesh provided", () => {
            const mockSurfaces = [
                { degreeU: 3, degreeV: 3, controlPoints: [] },
                { degreeU: 2, degreeV: 2, controlPoints: [] }
            ];
            const mockMesh = createMockMesh("surfaces");
            mockMesh.metadata = { options: { size: 9, colours: "#778899" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurfacesMultiColour = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbSurfaces({ entity: mockSurfaces, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawSurfacesMultiColour).toHaveBeenCalledWith(expect.objectContaining({
                size: 9,
                colours: "#778899"
            }));
        });

        it("handleNodes should use metadata options when babylonMesh provided", () => {
            const mockNodes = [new BABYLON.TransformNode("node-1", mockScene), new BABYLON.TransformNode("node-2", mockScene)];
            const mockMesh = createMockMesh("nodes");
            mockMesh.metadata = { options: { size: 11, colorX: "#111111" } };
            const drawNodes = vi.fn();
            draw.node.drawNodes = drawNodes;
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            drawPrivate.handleNodes({ entity: mockNodes, babylonMesh: mockMesh });
            
            expect(drawNodes).toHaveBeenCalledWith(expect.objectContaining({
                size: 11,
                colorX: "#111111"
            }));
        });

        it("handleTag should use metadata options when babylonMesh provided", () => {
            const mockTagEntity = { tag: "test" };
            const mockMesh = createMockMesh("tag");
            mockMesh.metadata = { options: { size: 14, colours: "#fedcba" } };
            const drawTag = vi.fn().mockReturnValue(mockMesh);
            draw.tag.drawTag = drawTag;
            
            drawPrivate.handleTag({ entity: mockTagEntity, babylonMesh: mockMesh });
            
            expect(drawTag).toHaveBeenCalledWith(expect.objectContaining({
                size: 14,
                colours: "#fedcba"
            }));
        });

        it("handleJscadMesh should use metadata options when babylonMesh provided", async () => {
            const mockJscadMesh = jscadSolid();
            const mockMesh = createMockMesh("jscad");
            mockMesh.metadata = { options: { size: 4, colours: "#abc123" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleJscadMesh({ entity: mockJscadMesh, babylonMesh: mockMesh }, mockJscadMesh);
            
            expect(mockDrawHelper.drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({
                size: 4,
                colours: "#abc123"
            }));
        });

        it("handleJscadMeshes should use metadata options when babylonMesh provided", async () => {
            const mockJscadMeshes = [jscadSolid(), jscadSolid()];
            const mockMesh = createMockMesh("jscads");
            mockMesh.metadata = { options: { size: 13, colours: "#def456" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMeshes = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleJscadMeshes({ entity: mockJscadMeshes, babylonMesh: mockMesh }, mockJscadMeshes);
            
            expect(mockDrawHelper.drawSolidOrPolygonMeshes).toHaveBeenCalledWith(expect.objectContaining({
                size: 13,
                colours: "#def456"
            }));
        });

        it("handleOcctShape should use metadata options when babylonMesh provided", async () => {
            const mockOcctShape = { hash: "shape123" };
            const mockMesh = createMockMesh("occt");
            mockMesh.metadata = { options: { faceMaterial: "#123abc", edgeMaterial: "#456def" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShape = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleOcctShape({ entity: mockOcctShape, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#123abc",
                edgeMaterial: "#456def"
            }));
        });

        it("handleOcctShapes should use metadata options when babylonMesh provided", async () => {
            const mockOcctShapes = [{ hash: "shape1" }, { hash: "shape2" }];
            const mockMesh = createMockMesh("occts");
            mockMesh.metadata = { options: { faceMaterial: "#789ghi", edgeMaterial: "#012jkl" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShapes = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleOcctShapes({ entity: mockOcctShapes, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawShapes).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#789ghi",
                edgeMaterial: "#012jkl"
            }));
        });

        it("handleManifoldShape should use metadata options when babylonMesh provided", async () => {
            const mockManifoldShape = { hash: "manifold123" };
            const mockMesh = createMockMesh("manifold");
            mockMesh.metadata = { options: { faceMaterial: "#aaa111", edgeMaterial: "#bbb222" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldOrCrossSection = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleManifoldShape({ entity: mockManifoldShape, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawManifoldOrCrossSection).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#aaa111",
                edgeMaterial: "#bbb222"
            }));
        });

        it("handleManifoldShapes should use metadata options when babylonMesh provided", async () => {
            const mockManifoldShapes = [{ hash: "manifold1" }, { hash: "manifold2" }];
            const mockMesh = createMockMesh("manifolds");
            mockMesh.metadata = { options: { faceMaterial: "#ccc333", edgeMaterial: "#ddd444" } };
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldsOrCrossSections = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleManifoldShapes({ entity: mockManifoldShapes, babylonMesh: mockMesh });
            
            expect(mockDrawHelper.drawManifoldsOrCrossSections).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#ccc333",
                edgeMaterial: "#ddd444"
            }));
        });
    });

    describe("Options passed directly to handle methods", () => {
        it("handleTag should use provided options when options are passed", () => {
            const mockTagEntity = { tag: "test" };
            const customOptions = { size: 99, colours: "#990099" };
            const mockMesh = createMockMesh("tag");
            mockMesh.metadata = { options: {} };
            const drawTag = vi.fn().mockReturnValue(mockMesh);
            draw.tag.drawTag = drawTag;
            
            drawPrivate.handleTag({ entity: mockTagEntity, options: customOptions });
            
            expect(drawTag).toHaveBeenCalledWith(expect.objectContaining({
                size: 99,
                colours: "#990099"
            }));
        });

        it("handleVerbSurfaces should use provided options when options are passed", () => {
            const mockSurfaces = [{ degreeU: 3, degreeV: 3, controlPoints: [] }];
            const customOptions = { size: 50, colours: "#505050" };
            const mockMesh = createMockMesh("surfaces");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurfacesMultiColour = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbSurfaces({ entity: mockSurfaces, options: customOptions });
            
            expect(mockDrawHelper.drawSurfacesMultiColour).toHaveBeenCalledWith(expect.objectContaining({
                size: 50,
                colours: "#505050"
            }));
        });

        it("handleVerbCurves should use provided options when options are passed", () => {
            const mockCurves = [{ degree: 3, controlPoints: [] }];
            const customOptions = { size: 45, colours: "#454545" };
            const mockMesh = createMockMesh("curves");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurves = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbCurves({ entity: mockCurves, options: customOptions });
            
            expect(mockDrawHelper.drawCurves).toHaveBeenCalledWith(expect.objectContaining({
                size: 45,
                colours: "#454545"
            }));
        });

        it("handleNodes should use provided options when options are passed", () => {
            const mockNodes = [new BABYLON.TransformNode("node-1", mockScene), new BABYLON.TransformNode("node-2", mockScene)];
            const customOptions = { size: 30, colorX: "#303030", colorY: "#404040" };
            const drawNodes = vi.fn();
            draw.node.drawNodes = drawNodes;
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            drawPrivate.handleNodes({ entity: mockNodes, options: customOptions });
            
            expect(drawNodes).toHaveBeenCalledWith(expect.objectContaining({
                size: 30,
                colorX: "#303030",
                colorY: "#404040"
            }));
        });

        it("handlePoints should use provided options when options are passed", () => {
            const mockPoints: Inputs.Base.Point3[] = [[1, 2, 3], [4, 5, 6]];
            const customOptions = { size: 25, colours: "#252525" };
            const mockMesh = createMockMesh("points");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoints = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoints({ entity: mockPoints, options: customOptions });
            
            expect(mockDrawHelper.drawPoints).toHaveBeenCalledWith(expect.objectContaining({
                size: 25,
                colours: "#252525"
            }));
        });

        it("handleLines should use provided options when options are passed", () => {
            const mockLines = [{ start: [0, 0, 0], end: [1, 1, 1] }];
            const customOptions = { size: 35, colours: "#353535" };
            const mockMesh = createMockMesh("lines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleLines({ entity: mockLines, options: customOptions });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 35,
                colours: "#353535"
            }));
        });

        it("handlePolylines should use provided options when options are passed", () => {
            const mockPolylines = [{ points: [[0, 0, 0], [1, 1, 1]] }];
            const customOptions = { size: 40, colours: "#404040" };
            const mockMesh = createMockMesh("polylines");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePolylines({ entity: mockPolylines, options: customOptions });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 40,
                colours: "#404040"
            }));
        });

        it("handleVerbSurface should use provided options when options are passed", () => {
            const mockSurface = { degreeU: 3, degreeV: 3, controlPoints: [] };
            const customOptions = { size: 55, colours: "#555555" };
            const mockMesh = createMockMesh("surface");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSurface = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbSurface({ entity: mockSurface, options: customOptions });
            
            expect(mockDrawHelper.drawSurface).toHaveBeenCalledWith(expect.objectContaining({
                size: 55,
                colours: "#555555"
            }));
        });

        it("handleVerbCurve should use provided options when options are passed", () => {
            const mockCurve = { degree: 3, controlPoints: [] };
            const customOptions = { size: 60, colours: "#606060" };
            const mockMesh = createMockMesh("curve");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawCurve = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleVerbCurve({ entity: mockCurve, options: customOptions });
            
            expect(mockDrawHelper.drawCurve).toHaveBeenCalledWith(expect.objectContaining({
                size: 60,
                colours: "#606060"
            }));
        });

        it("handleNode should use provided options when options are passed", () => {
            const mockNodeData = new BABYLON.TransformNode("node-1", mockScene);
            const customOptions = { size: 65, colorX: "#656565", colorY: "#757575" };
            const drawNode = vi.fn();
            draw.node.drawNode = drawNode;
            
            vi.spyOn(draw as any, "applyNodeSettingsAndMetadata").mockImplementation(() => undefined);
            
            drawPrivate.handleNode({ entity: mockNodeData, options: customOptions });
            
            expect(drawNode).toHaveBeenCalledWith(expect.objectContaining({
                size: 65,
                colorX: "#656565",
                colorY: "#757575"
            }));
        });

        it("handlePolyline should use provided options when options are passed", () => {
            const mockPolyline = { points: [[0, 0, 0], [1, 1, 1]] };
            const customOptions = { size: 70, colours: "#707070" };
            const mockMesh = createMockMesh("polyline");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePolyline({ entity: mockPolyline, options: customOptions });
            
            expect(mockDrawHelper.drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({
                size: 70,
                colours: "#707070"
            }));
        });

        it("handlePoint should use provided options when options are passed", () => {
            const mockPoint: Inputs.Base.Point3 = [1, 2, 3];
            const customOptions = { size: 75, colours: "#757575" };
            const mockMesh = createMockMesh("point");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPoint = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handlePoint({ entity: mockPoint, options: customOptions });
            
            expect(mockDrawHelper.drawPoint).toHaveBeenCalledWith(expect.objectContaining({
                size: 75,
                colours: "#757575"
            }));
        });

        it("handleLine should use provided options when options are passed", () => {
            const mockLine = { start: [0, 0, 0], end: [1, 1, 1] };
            const customOptions = { size: 80, colours: "#808080" };
            const mockMesh = createMockMesh("line");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            
            drawPrivate.handleLine({ entity: mockLine, options: customOptions });
            
            expect(mockDrawHelper.drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({
                size: 80,
                colours: "#808080"
            }));
        });

        it("handleJscadMesh should use provided options when options are passed", async () => {
            const mockJscadMesh = jscadSolid();
            const customOptions = { size: 85, colours: "#858585" };
            const mockMesh = createMockMesh("jscad");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(mockMesh);
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleJscadMesh({ entity: mockJscadMesh, options: customOptions }, mockJscadMesh);
            
            expect(mockDrawHelper.drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({
                size: 85,
                colours: "#858585"
            }));
        });

        it("handleJscadMeshes should use provided options when options are passed", async () => {
            const mockJscadMeshes = [jscadSolid(), jscadSolid()];
            const customOptions = { size: 90, colours: "#909090" };
            const mockMesh = createMockMesh("jscads");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawSolidOrPolygonMeshes = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleJscadMeshes({ entity: mockJscadMeshes, options: customOptions }, mockJscadMeshes);
            
            expect(mockDrawHelper.drawSolidOrPolygonMeshes).toHaveBeenCalledWith(expect.objectContaining({
                size: 90,
                colours: "#909090"
            }));
        });

        it("handleOcctShape should use provided options when options are passed", async () => {
            const mockOcctShape = { hash: "shape123" };
            const customOptions = { faceMaterial: "#aaa111", edgeMaterial: "#bbb222" };
            const mockMesh = createMockMesh("occt");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShape = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleOcctShape({ entity: mockOcctShape, options: customOptions });
            
            expect(mockDrawHelper.drawShape).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#aaa111",
                edgeMaterial: "#bbb222"
            }));
        });

        it("handleOcctShapes should use provided options when options are passed", async () => {
            const mockOcctShapes = [{ hash: "shape1" }, { hash: "shape2" }];
            const customOptions = { faceMaterial: "#ccc111", edgeMaterial: "#ddd222" };
            const mockMesh = createMockMesh("occts");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawShapes = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleOcctShapes({ entity: mockOcctShapes, options: customOptions });
            
            expect(mockDrawHelper.drawShapes).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#ccc111",
                edgeMaterial: "#ddd222"
            }));
        });

        it("handleManifoldShape should use provided options when options are passed", async () => {
            const mockManifoldShape = { hash: "manifold123" };
            const customOptions = { faceMaterial: "#eee111", edgeMaterial: "#fff222" };
            const mockMesh = createMockMesh("manifold");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldOrCrossSection = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleManifoldShape({ entity: mockManifoldShape, options: customOptions });
            
            expect(mockDrawHelper.drawManifoldOrCrossSection).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#eee111",
                edgeMaterial: "#fff222"
            }));
        });

        it("handleManifoldShapes should use provided options when options are passed", async () => {
            const mockManifoldShapes = [{ hash: "manifold1" }, { hash: "manifold2" }];
            const customOptions = { faceMaterial: "#111eee", edgeMaterial: "#222fff" };
            const mockMesh = createMockMesh("manifolds");
            mockMesh.getChildMeshes = vi.fn().mockReturnValue([]);
            mockDrawHelper.drawManifoldsOrCrossSections = vi.fn().mockResolvedValue(mockMesh);
            
            vi.spyOn(draw as any, "applyGlobalSettingsAndMetadataAndShadowCasting").mockImplementation(() => undefined);
            
            await drawPrivate.handleManifoldShapes({ entity: mockManifoldShapes, options: customOptions });
            
            expect(mockDrawHelper.drawManifoldsOrCrossSections).toHaveBeenCalledWith(expect.objectContaining({
                faceMaterial: "#111eee",
                edgeMaterial: "#222fff"
            }));
        });
    });

    describe("createTexture", () => {
        it("should create texture with default properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "test.png";

            // Act
            const result = draw.createTexture(inputs);

            // Assert
            expect(result).toBeInstanceOf(BABYLON.Texture);
            expect(result.name).toBe(inputs.name);
            expect(result.uOffset).toBe(0);
            expect(result.vOffset).toBe(0);
            expect(result.uScale).toBe(1);
            expect(result.vScale).toBe(1);
            expect(result.uAng).toBe(0);
            expect(result.vAng).toBe(0);
            expect(result.wAng).toBe(0);
            expect(result.level).toBe(1);
        });

        it("should fall back to a scale of one when it is handed a zero it cannot draw with", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "test.png";
            inputs.uScale = 0;
            inputs.vScale = 0;

            // Act
            const result = draw.createTexture(inputs);

            // Assert
            expect(result.uScale).toBe(1);
            expect(result.vScale).toBe(1);
        });

        it("should create texture with custom properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "custom.jpg";
            inputs.name = "CustomTexture";
            inputs.uOffset = 0.5;
            inputs.vOffset = 0.25;
            inputs.uScale = 2;
            inputs.vScale = 3;
            inputs.wAng = 180;

            // Act
            const result = draw.createTexture(inputs);

            // Assert
            expect(result).toBeInstanceOf(BABYLON.Texture);
            expect(result.name).toBe("CustomTexture");
            expect(result.uOffset).toBe(0.5);
            expect(result.vOffset).toBe(0.25);
            expect(result.uScale).toBe(2);
            expect(result.vScale).toBe(3);
            expect(result.wAng).toBe(180);
        });
    });

    describe("createPBRMaterial", () => {
        it("should keep a metallic and a roughness of zero", () => {
            // Act
            const result = draw.createPBRMaterial({ metallic: 0, roughness: 0 });

            // Assert
            expect(result.metallic).toBe(0);
            expect(result.roughness).toBe(0);
        });

        it("should create PBR material with default properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result).toBeInstanceOf(BABYLON.PBRMetallicRoughnessMaterial);
            expect(result.name).toBe(inputs.name);
            expect(result.metallic).toBe(0.5);
            expect(result.roughness).toBe(0.5);
        });

        it("should create PBR material with custom properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.name = "CustomMaterial";
            inputs.baseColor = "#ff0000";
            inputs.metallic = 0.5;
            inputs.roughness = 0.3;
            inputs.alpha = 0.8;
            inputs.emissiveColor = "#00ff00";
            inputs.emissiveIntensity = 2;
            inputs.alphaCutoff = 0.5;
            inputs.doubleSided = true;
            inputs.unlit = true;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result).toBeInstanceOf(BABYLON.PBRMetallicRoughnessMaterial);
            expect(result.name).toBe("CustomMaterial");
            expect(result.metallic).toBe(0.5);
            expect(result.roughness).toBe(0.3);
            expect(result.alpha).toBe(0.8);
            expect(result.alphaCutOff).toBe(0.5);
            expect(result.doubleSided).toBe(true);
            expect(result.disableLighting).toBe(true);
        });

        it("should apply alpha modes correctly", () => {
            const opaqueInputs = new Inputs.Draw.GenericPBRMaterialDto();
            opaqueInputs.alphaMode = Inputs.Draw.alphaModeEnum.opaque;
            const opaqueMat = draw.createPBRMaterial(opaqueInputs);
            expect(opaqueMat.transparencyMode).toBe(BABYLON.PBRMaterial.PBRMATERIAL_OPAQUE);

            const maskInputs = new Inputs.Draw.GenericPBRMaterialDto();
            maskInputs.alphaMode = Inputs.Draw.alphaModeEnum.mask;
            const maskMat = draw.createPBRMaterial(maskInputs);
            expect(maskMat.transparencyMode).toBe(BABYLON.PBRMaterial.PBRMATERIAL_ALPHATEST);

            const blendInputs = new Inputs.Draw.GenericPBRMaterialDto();
            blendInputs.alphaMode = Inputs.Draw.alphaModeEnum.blend;
            const blendMat = draw.createPBRMaterial(blendInputs);
            expect(blendMat.transparencyMode).toBe(BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND);
        });

        it("should apply textures when provided", () => {
            // Arrange
            const mockTexture = {} as BABYLON.BaseTexture;
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.baseColorTexture = mockTexture;
            inputs.metallicRoughnessTexture = mockTexture;
            inputs.normalTexture = mockTexture;
            inputs.emissiveTexture = mockTexture;
            inputs.occlusionTexture = mockTexture;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result.baseTexture).toBe(mockTexture);
            expect(result.metallicRoughnessTexture).toBe(mockTexture);
            expect(result.normalTexture).toBe(mockTexture);
            expect(result.emissiveTexture).toBe(mockTexture);
            expect(result.occlusionTexture).toBe(mockTexture);
        });
    });

    describe("getSamplingMode", () => {
        it("should return NEAREST_SAMPLINGMODE for nearestSamplingMode", () => {
            // Arrange
            const mode = Inputs.Draw.samplingModeEnum.nearest;

            // Act
            const result = (draw as any).getSamplingMode(mode);

            // Assert
            expect(result).toBe(BABYLON.Texture.NEAREST_SAMPLINGMODE);
        });

        it("should return BILINEAR_SAMPLINGMODE for bilinearSamplingMode", () => {
            // Arrange
            const mode = Inputs.Draw.samplingModeEnum.bilinear;

            // Act
            const result = (draw as any).getSamplingMode(mode);

            // Assert
            expect(result).toBe(BABYLON.Texture.BILINEAR_SAMPLINGMODE);
        });

        it("should return TRILINEAR_SAMPLINGMODE for trilinearSamplingMode", () => {
            // Arrange
            const mode = Inputs.Draw.samplingModeEnum.trilinear;

            // Act
            const result = (draw as any).getSamplingMode(mode);

            // Assert
            expect(result).toBe(BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
        });

    
    });


    describe("a JSCAD path survives being drawn again through its own handle", () => {

        const movedSquare: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1], [0, 1]],
            isClosed: true,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 0, 1],
        };

        const drawnAt = [[2, 3, 0], [3, 3, 0], [3, 4, 0], [2, 4, 0], [2, 3, 0]];

        it("should stamp the path kind rather than the polyline kind it is drawn through", () => {
            // Arrange
            const mockMesh = createMockMesh("jscad-path");
            mockDrawHelper.drawPolylineClose = vi.fn().mockReturnValue(mockMesh);

            // Act
            const res = draw.drawAny({ entity: movedSquare });

            // Assert
            expect(res.metadata.type).toBe(Inputs.Draw.drawingTypes.jscadPath);
        });

        it("should draw the path where its transforms put it", () => {
            // Arrange
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylineClose");

            // Act
            draw.drawAny({ entity: movedSquare });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({ polyline: { points: drawnAt } }));
        });

        it("should draw the same points again when handed back its own handle", () => {
            // Arrange
            const mockMesh = createMockMesh("jscad-path");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.jscadPath, options: {} };
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylineClose");

            // Act
            draw.drawAny({ entity: movedSquare, babylonMesh: mockMesh });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({ polyline: { points: drawnAt } }));
        });
    });

    describe("the async table asks its own check again, instead of asserting the entity it was handed", () => {

        const wouldOtherwiseDrawAPoint: Inputs.Base.Point3 = [0, 0, 0];
        const wouldOtherwiseDrawPoints: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 1]];

        it("should consult the check twice and draw nothing at all when the second answer disagrees", async () => {
            // Arrange
            const detect = vi.spyOn(draw, "detectJscadMesh");
            detect.mockReturnValueOnce(true).mockReturnValue(false);

            // Act
            const res = await draw.drawAnyAsync({ entity: wouldOtherwiseDrawAPoint });

            // Assert
            expect(detect.mock.calls.length).toBeGreaterThan(1);
            expect(res).toBeUndefined();
            detect.mockRestore();
        });

        it("should do the same for the list entry, which carries the same guard", async () => {
            // Arrange
            const detect = vi.spyOn(draw, "detectJscadMeshes");
            detect.mockReturnValueOnce(true).mockReturnValue(false);

            // Act
            const res = await draw.drawAnyAsync({ entity: wouldOtherwiseDrawPoints });

            // Assert
            expect(detect.mock.calls.length).toBeGreaterThan(1);
            expect(res).toBeUndefined();
            detect.mockRestore();
        });
    });

    describe("a list of JSCAD paths draws as a list of polylines", () => {

        const movedSquare: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1], [0, 1]],
            isClosed: true,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 0, 1],
        };

        const openCorner: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1]],
            isClosed: false,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -4, 0, 0, 1],
        };

        const drawnAt = [[[2, 3, 0], [3, 3, 0], [3, 4, 0], [2, 4, 0], [2, 3, 0]], [[-4, 0, 0], [-3, 0, 0], [-3, 1, 0]]];

        it("should stamp the plural kind, not the one a single path gets", () => {
            // Arrange
            const mockMesh = createMockMesh("jscad-paths");
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);

            // Act
            const res = draw.drawAny({ entity: [movedSquare, openCorner] });

            // Assert
            expect(res.metadata.type).toBe(Inputs.Draw.drawingTypes.jscadPaths);
        });

        it("should draw each path where its own transforms put it, closing only the closed one", () => {
            // Arrange
            const mockMesh = createMockMesh("jscad-paths");
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylinesWithColours");

            // Act
            draw.drawAny({ entity: [movedSquare, openCorner] });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({
                polylines: [{ points: drawnAt[0] }, { points: drawnAt[1] }],
            }));
            drawn.mockRestore();
        });

        it("should draw the same points again when handed back its own handle", () => {
            // Arrange
            const mockMesh = createMockMesh("jscad-paths");
            mockMesh.metadata = { type: Inputs.Draw.drawingTypes.jscadPaths, options: {} };
            mockDrawHelper.drawPolylinesWithColours = vi.fn().mockReturnValue(mockMesh);
            const drawn = vi.spyOn(mockDrawHelper, "drawPolylinesWithColours");

            // Act
            draw.drawAny({ entity: [movedSquare, openCorner], babylonMesh: mockMesh });

            // Assert
            expect(drawn).toHaveBeenCalledWith(expect.objectContaining({
                polylines: [{ points: drawnAt[0] }, { points: drawnAt[1] }],
            }));
            drawn.mockRestore();
        });
    });

    describe("what a drawn node hands to the metadata step", () => {

        const nodeWhoseTriadAppearsOnDraw = (already: BABYLON.AbstractMesh, added: BABYLON.AbstractMesh): BABYLON.TransformNode => {
            const node = new BABYLON.TransformNode("node-1", mockScene);
            node.getChildMeshes = vi.fn().mockReturnValueOnce([already]).mockReturnValue([already, added]);
            return node;
        };

        it("should hand it only the meshes the draw put there, not ones the caller had already parented", () => {
            // Arrange
            const alreadyParented = createMockMesh("already-parented");
            const axis = createMockMesh("axis");
            const node = nodeWhoseTriadAppearsOnDraw(alreadyParented, axis);
            const metadataStep = vi.spyOn(draw as any, "applyNodeSettingsAndMetadata");

            // Act
            draw.drawAny({ entity: node });

            // Assert
            expect(metadataStep).toHaveBeenCalledWith(Inputs.Draw.drawingTypes.node, expect.anything(), node, [axis]);
            metadataStep.mockRestore();
        });

        it("should do the same for every node of a list, each measured against its own children", () => {
            // Arrange
            const alreadyParented = createMockMesh("already-parented");
            const axis = createMockMesh("axis");
            const node = nodeWhoseTriadAppearsOnDraw(alreadyParented, axis);
            const metadataStep = vi.spyOn(draw as any, "applyNodeSettingsAndMetadata");

            // Act
            draw.drawAny({ entity: [node] });

            // Assert
            expect(metadataStep).toHaveBeenCalledWith(Inputs.Draw.drawingTypes.nodes, expect.anything(), node, [axis]);
            metadataStep.mockRestore();
        });
    });

    describe("a list of scene nodes is told apart by what the engine says they are", () => {

        it("should detect a list of transform nodes", () => {
            // Arrange
            const nodes = [new BABYLON.TransformNode("node-1", mockScene), new BABYLON.TransformNode("node-2", mockScene)];

            // Assert
            expect(draw.detectNodes(nodes)).toBe(true);
        });

        it("should not detect a list only some of which are nodes", () => {
            // Arrange
            const mixed = [new BABYLON.TransformNode("node-1", mockScene), { id: "looks-like-a-node" }];

            // Assert
            expect(draw.detectNodes(mixed)).toBe(false);
        });

        it("should not detect an empty list, because every element of one vacuously matches", () => {
            // Assert
            expect(draw.detectNodes([])).toBe(false);
        });
    });

    describe("what the draw layer leaves to the helpers' own defaults", () => {
        const LINE_DTO_WIDTH = 0.03;
        const widthOf = (mesh: unknown): number | undefined => (mesh instanceof MockGreasedLineMesh ? mesh._materialOptions.width : undefined);
        const drawWithRealHelper = (): Draw => {
            const mocks = createDrawHelperMocks();
            const helper = new DrawHelper(mocks.mockContext, mocks.mockSolidText, mocks.mockVector, mocks.mockJscadWorkerManager, mocks.mockManifoldWorkerManager, mocks.mockOccWorkerManager);
            return new Draw(helper, partialMock<BabylonNode>(mockNode), partialMock<Tag>(mockTag), mockContext, testLook());
        };

        it("handleOcctShape should draw the entity it is given when the options it redraws with name another", async () => {
            // Arrange
            const previous: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const current: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 2 };
            const mockMesh = createMockMesh("occt");
            mockMesh.metadata = { options: { shape: previous, faceColour: "#00ff00" } };
            const drawShape = vi.fn().mockResolvedValue(mockMesh);
            mockDrawHelper.drawShape = drawShape;

            // Act
            await drawPrivate.handleOcctShape({ entity: current, babylonMesh: mockMesh });

            // Assert
            expect(drawShape).toHaveBeenCalledWith(expect.objectContaining({ shape: current, faceColour: "#00ff00" }));
        });

        it("should draw a line whose options leave out the size at the line DTO's width, not the point diameter", async () => {
            // Act
            const drawn = await drawWithRealHelper().drawAnyAsync({ entity: { start: [0, 0, 0], end: [1, 0, 0] }, options: { colours: "#ff0000" } });

            // Assert
            expect(widthOf(drawn)).toBeCloseTo(LINE_DTO_WIDTH, 9);
        });

        it("should draw a polyline whose options leave out the size at the line DTO's width, not the point diameter", async () => {
            // Act
            const drawn = await drawWithRealHelper().drawAnyAsync({ entity: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] }, options: { colours: "#ff0000" } });

            // Assert
            expect(widthOf(drawn)).toBeCloseTo(LINE_DTO_WIDTH, 9);
        });

        it("should draw a point whose options leave out the size as a sphere of the point default 0.1", async () => {
            // Arrange
            const createSphere = vi.spyOn(BABYLON.MeshBuilder, "CreateSphere");

            // Act
            await drawWithRealHelper().drawAnyAsync({ entity: [1, 2, 3], options: { colours: "#ff0000" } });

            // Assert
            expect(createSphere).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ diameter: 0.1 }), expect.anything());
            createSphere.mockRestore();
        });

        it("should draw a verb curve whose options leave out the size at the curve DTO's width, not the point diameter", async () => {
            // Act
            const drawn = await drawWithRealHelper().drawAnyAsync({ entity: verbCurve([[0, 0, 0], [1, 0, 0], [1, 1, 0]]), options: { colours: "#ff0000" } });

            // Assert
            expect(widthOf(drawn)).toBeCloseTo(LINE_DTO_WIDTH, 9);
        });

        it("should draw verb curves whose options leave out the size at the curves DTO's width, not the point diameter", async () => {
            // Act
            const drawn = await drawWithRealHelper().drawAnyAsync({ entity: [verbCurve([[0, 0, 0], [1, 0, 0]]), verbCurve([[0, 1, 0], [1, 1, 0]])], options: { colours: "#ff0000" } });

            // Assert
            expect(widthOf(drawn)).toBeCloseTo(LINE_DTO_WIDTH, 9);
        });

        it("should draw verb curves given no options at the polyline width a single curve gets, not the point diameter", async () => {
            // Arrange
            const helperDraw = drawWithRealHelper();

            // Act
            const single = await helperDraw.drawAnyAsync({ entity: verbCurve([[0, 0, 0], [1, 0, 0]]) });
            const several = await helperDraw.drawAnyAsync({ entity: [verbCurve([[0, 0, 0], [1, 0, 0]]), verbCurve([[0, 1, 0], [1, 1, 0]])] });

            // Assert
            expect(widthOf(single)).toBeCloseTo(0.02, 9);
            expect(widthOf(several)).toBeCloseTo(0.02, 9);
        });
    });

    describe("the entity a draw call is handed wins over what its options carry", () => {
        it("should draw a point at the entity, not at a point its options carry", () => {
            // Arrange
            const drawPoint = vi.fn();
            mockDrawHelper.drawPoint = drawPoint;
            const options = { colours: "#ff0000", point: [9, 9, 9] };

            // Act
            draw.drawAny({ entity: [1, 2, 3], options });

            // Assert
            expect(drawPoint).toHaveBeenCalledWith(expect.objectContaining({ point: [1, 2, 3], colours: "#ff0000" }));
        });

        it("should redraw a point into the mesh it is handed, not the one its stored options name", () => {
            // Arrange
            const drawPoint = vi.fn();
            mockDrawHelper.drawPoint = drawPoint;
            const current = createMockMesh("current");
            const stale = createMockMesh("stale");
            current.metadata = { type: Inputs.Draw.drawingTypes.point, options: { colours: "#00ff00", point: [9, 9, 9], pointMesh: stale } };

            // Act
            draw.drawAny({ entity: [1, 2, 3], babylonMesh: current });

            // Assert
            expect(drawPoint).toHaveBeenCalledWith(expect.objectContaining({ point: [1, 2, 3], pointMesh: current, colours: "#00ff00" }));
        });

        it("should draw points at the entity, not at points their options carry", () => {
            // Arrange
            const drawPoints = vi.fn();
            mockDrawHelper.drawPoints = drawPoints;
            const options = { colours: "#ff0000", points: [[9, 9, 9]] };

            // Act
            draw.drawAny({ entity: [[1, 2, 3], [4, 5, 6], [7, 8, 9]], options });

            // Assert
            expect(drawPoints).toHaveBeenCalledWith(expect.objectContaining({ points: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }));
        });

        it("should draw a line through the entity, not through polylines its options carry", () => {
            // Arrange
            const drawPolylinesWithColours = vi.fn();
            mockDrawHelper.drawPolylinesWithColours = drawPolylinesWithColours;
            const options = { colours: "#ff0000", polylines: [{ points: [[9, 9, 9], [8, 8, 8]] }] };

            // Act
            draw.drawAny({ entity: { start: [0, 0, 0], end: [1, 0, 0] }, options });

            // Assert
            expect(drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({ polylines: [{ points: [[0, 0, 0], [1, 0, 0]] }] }));
        });

        it("should draw a polyline through the entity, not through a polyline its options carry", () => {
            // Arrange
            const drawPolylineClose = vi.fn();
            mockDrawHelper.drawPolylineClose = drawPolylineClose;
            const entity: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] };
            const options = { colours: "#ff0000", polyline: { points: [[9, 9, 9], [8, 8, 8]] } };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({ polyline: entity }));
        });

        it("should draw the JSCAD mesh it is handed, not a mesh its options carry", async () => {
            // Arrange
            const drawSolidOrPolygonMesh = vi.fn().mockResolvedValue(createMockMesh("jscad"));
            mockDrawHelper.drawSolidOrPolygonMesh = drawSolidOrPolygonMesh;
            const entity = jscadSolid();
            const options = { colours: "#ff0000", mesh: { polygons: [], transforms: IDENTITY_TRANSFORM, color: [1, 0, 0] } };

            // Act
            await draw.drawAnyAsync({ entity, options });

            // Assert
            expect(drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({ mesh: entity }));
        });

        it("should draw the verb curve it is handed, not a curve its options carry", () => {
            // Arrange
            const drawCurve = vi.fn();
            mockDrawHelper.drawCurve = drawCurve;
            const entity = verbCurve([[0, 0, 0], [1, 0, 0]]);
            const options = { colours: "#ff0000", curve: verbCurve([[9, 9, 9], [8, 8, 8]]) };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawCurve).toHaveBeenCalledWith(expect.objectContaining({ curve: entity }));
        });

        it("should draw the verb surface it is handed, not a surface its options carry", () => {
            // Arrange
            const drawSurface = vi.fn();
            mockDrawHelper.drawSurface = drawSurface;
            const entity = verbSurface();
            const options = { colours: "#ff0000", surface: verbSurface() };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawSurface).toHaveBeenCalledWith(expect.objectContaining({ surface: entity }));
        });

        it("should draw the axes of the node it is handed, not of a node its options carry", () => {
            // Arrange
            const drawNode = vi.fn();
            draw.node.drawNode = drawNode;
            const entity = new BABYLON.TransformNode("current", mockScene);
            const options = { colorX: "#ff0000", node: new BABYLON.TransformNode("stale", mockScene) };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawNode).toHaveBeenCalledWith(expect.objectContaining({ node: entity }));
        });

        it("should draw the tag it is handed, not a tag its options carry", () => {
            // Arrange
            const entity: Inputs.Tag.TagDto = { text: "current", position: [0, 0, 0], colour: "#ffffff", size: 1, adaptDepth: false };
            const drawTag = vi.fn().mockReturnValue(entity);
            draw.tag.drawTag = drawTag;
            const options = { colours: "#ff0000", tag: { text: "stale", position: [9, 9, 9] } };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawTag).toHaveBeenCalledWith(expect.objectContaining({ tag: entity }));
        });
    });

    describe("drawing frames", () => {
        const world: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
        const raised: Inputs.Base.Frame = { origin: [0, 0, 5], normal: [0, 0, 1], direction: [1, 0, 0] };
        let drawPolylines: Mock<DrawHelper["drawPolylinesWithColours"]>;
        const answerWith = (mesh: BABYLON.Mesh): void => {
            drawPolylines = vi.fn<DrawHelper["drawPolylinesWithColours"]>().mockReturnValue(mesh as BABYLON.GreasedLineMesh);
            mockDrawHelper.drawPolylinesWithColours = drawPolylines;
        };
        const polylineCall = (): Parameters<DrawHelper["drawPolylinesWithColours"]>[0] => drawPolylines.mock.calls[0]![0];

        it("should draw a frame as its axes and plane grid in one call, with the frame defaults", () => {
            // Arrange
            const mesh = createMockMesh("frame");
            answerWith(mesh);

            // Act
            const drawn = draw.drawAny({ entity: world });

            // Assert
            expect(drawn).toBe(mesh);
            expect(drawPolylines).toHaveBeenCalledTimes(1);
            expect(polylineCall().polylines).toHaveLength(10);
            expect(polylineCall().colours).toEqual(["#ff0000", "#00ff00", "#0000ff", ...Array<string>(7).fill("#808080")]);
            expect(polylineCall().polylines[0]!.points).toEqual([[0, 0, 0], [1, 0, 0]]);
            expect(polylineCall().size).toBe(2);
            expect(polylineCall().updatable).toBe(false);
            expect(mesh.metadata.type).toBe(Inputs.Draw.drawingTypes.frame);
        });

        it("should draw a whole list of frames in one call", () => {
            // Arrange
            const mesh = createMockMesh("frames");
            answerWith(mesh);

            // Act
            draw.drawAny({ entity: [world, raised, world] });

            // Assert
            expect(drawPolylines).toHaveBeenCalledTimes(1);
            expect(polylineCall().polylines).toHaveLength(30);
            expect(polylineCall().polylines[10]!.points).toEqual([[0, 0, 5], [1, 0, 5]]);
            expect(mesh.metadata.type).toBe(Inputs.Draw.drawingTypes.frames);
        });

        it("should follow the frame options it is given", () => {
            // Arrange
            answerWith(createMockMesh("frame"));
            const options = draw.optionsFrame({ size: 3, drawPlane: false, lineWidth: 5, updatable: true, colorX: "#123456" });

            // Act
            draw.drawAny({ entity: world, options });

            // Assert
            expect(polylineCall().polylines).toHaveLength(3);
            expect(polylineCall().colours).toEqual(["#123456", "#00ff00", "#0000ff"]);
            expect(polylineCall().polylines[0]!.points).toEqual([[0, 0, 0], [3, 0, 0]]);
            expect(polylineCall().size).toBe(5);
            expect(polylineCall().updatable).toBe(true);
        });

        it.each([
            { type: Inputs.Draw.drawingTypes.frame, entity: raised },
            { type: Inputs.Draw.drawingTypes.frames, entity: [raised] },
        ])("should redraw a $type in place with the options it was drawn with", ({ type, entity }) => {
            // Arrange
            const existing = createMockMeshWithMetadata("existing", type, { ...new Inputs.Draw.DrawFrameOptions(), size: 4, updatable: true });
            answerWith(existing);

            // Act
            const drawn = draw.drawAny({ entity, babylonMesh: existing });

            // Assert
            expect(drawn).toBe(existing);
            expect(polylineCall().polylinesMesh).toBe(existing);
            expect(polylineCall().polylines[0]!.points).toEqual([[0, 0, 5], [4, 0, 5]]);
            expect(polylineCall().updatable).toBe(true);
        });

        it.each([
            { drawnAs: Inputs.Draw.drawingTypes.frame, entity: [world, raised], lines: 20, redrawnAs: Inputs.Draw.drawingTypes.frames },
            { drawnAs: Inputs.Draw.drawingTypes.frames, entity: raised, lines: 10, redrawnAs: Inputs.Draw.drawingTypes.frame },
        ])("should redraw a $drawnAs drawing with a $redrawnAs, reading which it is from the entity", ({ drawnAs, entity, lines, redrawnAs }) => {
            // Arrange
            const existing = createMockMeshWithMetadata("existing", drawnAs, { ...new Inputs.Draw.DrawFrameOptions(), updatable: true });
            answerWith(existing);

            // Act
            const drawn = draw.drawAny({ entity, babylonMesh: existing });

            // Assert
            expect(drawn).toBe(existing);
            expect(polylineCall().polylines).toHaveLength(lines);
            expect(existing.metadata.type).toBe(redrawnAs);
        });

        it("should draw nothing for frames that cannot be squared", () => {
            // Arrange
            answerWith(createMockMesh("unused"));
            const flat: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] };

            // Act
            const drawn = draw.drawAny({ entity: [flat, flat] });

            // Assert
            expect(drawn).toBeUndefined();
            expect(drawPolylines).not.toHaveBeenCalled();
        });

        it("should remove an updatable drawing redrawn with frames that cannot be squared, and leave one that is not updatable", () => {
            // Arrange
            answerWith(createMockMesh("unused"));
            const flat: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] };
            const updatable = createMockMeshWithMetadata("updatable", Inputs.Draw.drawingTypes.frame, { ...new Inputs.Draw.DrawFrameOptions(), updatable: true });
            const fixed = createMockMeshWithMetadata("fixed", Inputs.Draw.drawingTypes.frame, { ...new Inputs.Draw.DrawFrameOptions(), updatable: false });
            const disposeUpdatable = vi.spyOn(updatable, "dispose");
            const disposeFixed = vi.spyOn(fixed, "dispose");

            // Act
            const redrawnUpdatable = draw.drawAny({ entity: flat, babylonMesh: updatable });
            const redrawnFixed = draw.drawAny({ entity: flat, babylonMesh: fixed });

            // Assert
            expect(redrawnUpdatable).toBeUndefined();
            expect(redrawnFixed).toBeUndefined();
            expect(disposeUpdatable).toHaveBeenCalledTimes(1);
            expect(disposeFixed).not.toHaveBeenCalled();
        });

        it("should remove an updatable frame drawing redrawn with something that is not a frame", () => {
            // Arrange
            answerWith(createMockMesh("unused"));
            const existing = createMockMeshWithMetadata("existing", Inputs.Draw.drawingTypes.frames, { ...new Inputs.Draw.DrawFrameOptions(), updatable: true });
            const dispose = vi.spyOn(existing, "dispose");

            // Act
            const drawn = draw.drawAny({ entity: [[0, 0, 0], [1, 1, 1]], babylonMesh: existing });

            // Assert
            expect(drawn).toBeUndefined();
            expect(drawPolylines).not.toHaveBeenCalled();
            expect(dispose).toHaveBeenCalledTimes(1);
        });

        it("should draw a frame through drawAnyAsync as drawAny does", async () => {
            // Arrange
            const mesh = createMockMesh("frame");
            answerWith(mesh);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: world });

            // Assert
            expect(drawn).toBe(mesh);
            expect(polylineCall().polylines).toHaveLength(10);
            expect(mesh.metadata.type).toBe(Inputs.Draw.drawingTypes.frame);
        });

        it("optionsFrame should keep what it is given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsFrame({ size: 2 });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawFrameOptions(), size: 2 });
        });
    });
});
