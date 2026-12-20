import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { Tag, type KeptDesignMesh } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { GeometryHelper, MathBitByBit, Vector, resolveDto } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { DEFAULT_COLORS } from "../constants";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { BabylonMesh } from "./babylon/mesh";
import { BabylonNode } from "./babylon/node";
import { Draw } from "./draw";
import { testLook } from "../__mocks__/test-helpers";

type Build = Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer>;

const CORNERS: Inputs.Base.Point3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const QUADS = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
const NORMALS = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

const boxMesh = (): Inputs.OCCT.DecomposedMeshDto => {
    const faces = QUADS.map((quad, faceIndex) => {
        const face = new Inputs.OCCT.DecomposedFaceDto();
        face.faceIndex = faceIndex;
        face.vertexCoord = quad.flatMap(corner => CORNERS[corner]!);
        face.normalCoord = quad.flatMap(() => NORMALS[faceIndex]!);
        face.triIndexes = [0, 1, 2, 0, 2, 3];
        face.numberOfTriangles = 2;
        return face;
    });
    const edges = EDGES.map(([from, to], edgeIndex) => {
        const edge = new Inputs.OCCT.DecomposedEdgeDto();
        edge.edgeIndex = edgeIndex;
        edge.vertexCoord = [CORNERS[from!]!, CORNERS[to!]!];
        edge.middlePoint = [0, 0, 0];
        return edge;
    });
    const mesh = new Inputs.OCCT.DecomposedMeshDto(faces, edges);
    mesh.pointsList = [];
    return mesh;
};

const boxBuffers = (): Inputs.OCCT.DecomposedMeshBuffersDto => meshBuffersOf(boxMesh());

const ISO_CURVES: Inputs.Base.Point3[][] = [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]]];

const boxBuffersAsAsked = (analysisOffset: number | undefined, isoCurves: boolean): Inputs.OCCT.DecomposedMeshBuffersDto => {
    const mesh = boxMesh();
    return meshBuffersOf({
        ...mesh,
        faceList: mesh.faceList.map(face => analysisOffset === undefined ? face : { ...face, analysisValues: [0, 1, 2, 3].map(() => face.faceIndex + analysisOffset) }),
        ...(isoCurves ? { isoCurveList: ISO_CURVES } : {}),
    });
};

const meshedAsAsked = (_method: string, inputs: { shapes: Inputs.OCCT.TopoDSShapePointer[]; surfaceAnalysis: string; isoCurvesU: number }): Promise<Inputs.OCCT.DecomposedMeshBuffersDto[]> =>
    Promise.resolve(inputs.shapes.map(shape => boxBuffersAsAsked(inputs.surfaceAnalysis === "none" ? undefined : (shape.hash - 101) * 10, inputs.isoCurvesU > 0)));

const buffersOfMesh = (mesh: Inputs.OCCT.DecomposedMeshBuffersDto): ArrayBuffer[] => [...new Set(mesh.faceList.flatMap(face => [face.vertexCoord.buffer, face.normalCoord.buffer, face.triIndexes.buffer, face.uvs.buffer]))] as ArrayBuffer[];

const shapeA: Inputs.OCCT.TopoDSShapePointer = { hash: 101, type: "occ-shape" };
const shapeB: Inputs.OCCT.TopoDSShapePointer = { hash: 102, type: "occ-shape" };
const shapeC: Inputs.OCCT.TopoDSShapePointer = { hash: 103, type: "occ-shape" };

const at = (x: number): Inputs.Base.TransformMatrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

const boxAppearance: Models.OCCT.DesignBuiltAppearance = { color: "#ffffff", metallic: 0, roughness: 0.4, faces: [{ indexes: [0, 1], color: "#000000", metallic: 1 }] };

const partOf = (id: string, shape: Inputs.OCCT.TopoDSShapePointer, appearance?: Models.OCCT.DesignBuiltAppearance, shapeHash = `${id}-shape`): Models.OCCT.DesignBuiltPart<Inputs.OCCT.TopoDSShapePointer> => ({
    id,
    itemKey: `${id}-item`,
    buildKey: `${id}-build`,
    name: id,
    body: id,
    shape,
    shapeHash,
    faceNames: [],
    properties: {},
    connectors: [],
    parameters: {},
    ...(appearance ? { appearance } : {}),
});

const componentOf = (path: string, part: string, x: number): Models.OCCT.DesignBuiltComponent => ({ path, name: path, part, matrix: at(x), world: at(x), properties: {} });

const buildOf = (boxes: number[], pins: number[], extra?: { id: string; shape: Inputs.OCCT.TopoDSShapePointer }): Build => ({
    parts: [
        partOf("box-1", shapeA, boxAppearance),
        partOf("pin-2", shapeB),
        ...(extra ? [partOf(extra.id, extra.shape)] : []),
    ],
    report: [],
    issues: [],
    parameters: {},
    units: { length: "mm", angle: "deg" },
    up: "y",
    components: [
        ...boxes.map((x, index) => componentOf(`box${index}`, "box-1", x)),
        ...pins.map((x, index) => componentOf(`pin${index}`, "pin-2", x)),
        ...(extra ? [componentOf("extra", extra.id, 50)] : []),
    ],
});

const surfacesOf = (drawn: BABYLON.Mesh): BABYLON.Mesh[] => drawn.getChildMeshes(true).filter((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && !(child instanceof BABYLON.GreasedLineBaseMesh));
const linesOf = (drawn: BABYLON.Mesh): BABYLON.GreasedLineMesh[] => drawn.getChildMeshes(true).filter((child): child is BABYLON.GreasedLineMesh => child instanceof BABYLON.GreasedLineMesh);
const lookColours = (mesh: BABYLON.Mesh): string[] => {
    const material = mesh.material;
    const materials = material instanceof BABYLON.MultiMaterial ? material.subMaterials : [material];
    return materials.map(each => each instanceof BABYLON.PBRMetallicRoughnessMaterial ? each.baseColor.toHexString().toLowerCase() : "none");
};
const lineColours = (line: BABYLON.GreasedLineMesh, points: readonly number[]): string[] => points.map(point => line.greasedLineMaterial!.colors![point]!.toHexString().toLowerCase());
const instanceMatrices = (mesh: BABYLON.Mesh): number[][] => mesh.thinInstanceGetWorldMatrices().map(matrix => Array.from(matrix.asArray()));
const vertexColours = (mesh: BABYLON.Mesh, vertices: readonly number[]): number[][] => vertices.map(vertex => Array.from(mesh.getVerticesData(BABYLON.VertexBuffer.ColorKind)!.slice(vertex * 4, vertex * 4 + 3)));
const BOX_FACE_RANGES = [0, 1, 2, 3, 4, 5].map(face => ({ face, start: face * 6, count: 6 }));
const BLUE = [0, 0, 1];
const RED = [1, 0, 0];

describe("drawing shapes with their appearance and design builds in BabylonJS", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let draw: Draw;
    let drawHelper: DrawHelper;
    let meshService: BabylonMesh;
    let workerCall: Mock;
    let context: Context;

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        context = new Context();
        context.scene = scene;
        const jscadWorkerManager = new JSCADWorkerManager();
        const occtWorkerManager = new OCCTWorkerManager();
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, new BabylonNode(context, drawHelper), new Tag(context), context, testLook());
        meshService = new BabylonMesh(context);
        workerCall = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => boxBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
    });

    const sceneCounts = (): number[] => [scene.meshes.length, scene.materials.length, scene.multiMaterials.length, scene.textures.length, scene.geometries.length];

    describe("a shape with roles", () => {
        const sheetPartOf = (shape: Inputs.OCCT.TopoDSShapePointer): Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer> => ({ shape, roles: { end: [3] }, frames: { base: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }, record: "{}" });

        it("should draw a sheet metal part as its shape in the colors of the options, the worker meshing nothing but the shape", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#00ff00", drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPartOf(shapeA), options });

            // Assert
            expect(lookColours(surfacesOf(drawn)[0]!)).toEqual(["#00ff00"]);
            expect(workerCall.mock.calls.map(call => call[1].shapes)).toEqual([[shapeA]]);
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw one given no options in the defaults a bare shape takes", async () => {
            // Arrange
            context.drawDefaults = { occt: { faceColour: "#123456", drawTwoSided: false, drawEdges: false } };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPartOf(shapeA) });

            // Assert
            expect(lookColours(surfacesOf(drawn)[0]!)).toEqual(["#123456"]);
        });

        it("should draw a list of them as a mesh each, meshed in one call to the worker", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPartOf(shapeA), sheetPartOf(shapeB)], options });

            // Assert
            expect(drawn.getChildMeshes(true)).toHaveLength(2);
            expect(workerCall.mock.calls.map(call => call[1].shapes)).toEqual([[shapeA, shapeB]]);
        });
    });

    describe("a sheet metal part drawn with sheet options", () => {
        const sheetPart: Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer> = { shape: shapeA, roles: { end: [3] }, frames: {}, record: "{\"regions\":[]}" };
        const lookedOf = (shape: Inputs.OCCT.TopoDSShapePointer): Inputs.OCCT.TopoDSShapePointer => ({ hash: shape.hash + 1000, type: "occ-shape" });
        const linesOfPart = (shape: Inputs.OCCT.TopoDSShapePointer): Inputs.OCCT.TopoDSShapePointer[] => [{ hash: shape.hash + 2000, type: "occ-shape" }, { hash: shape.hash + 3000, type: "occ-shape" }];
        const [lineA, lineB] = linesOfPart(shapeA);
        const answerAsTheWorker = (method: string, inputs: Record<string, unknown>): Promise<unknown> => {
            if (method === "fabrication.sheetMetal.colorByKind") {
                const walls = typeof inputs["wallColor"] === "string" ? [{ indexes: [5], color: inputs["wallColor"] }] : [];
                const faces = [{ indexes: [0, 1], color: inputs["regionColor"] }, { indexes: [2, 3], color: inputs["bendColor"] }, { indexes: [4], color: inputs["formColor"] }, ...walls];
                const part = inputs["part"] as Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer>;
                return Promise.resolve({ ...part, shape: lookedOf(part.shape), appearance: { color: inputs["regionColor"], edgeColor: inputs["edgeColor"], faces, edges: [{ indexes: [0], color: inputs["tangentEdgeColor"] }] } });
            }
            if (method === "fabrication.sheetMetal.bendLines") {
                return Promise.resolve(linesOfPart((inputs["part"] as Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer>).shape));
            }
            const shapes = inputs["shapes"];
            return Promise.resolve(Array.isArray(shapes) ? shapes.map(() => boxBuffers()) : boxBuffers());
        };
        const methodsCalled = (): string[] => workerCall.mock.calls.map(call => call[0] as string);
        const lookInputs = (): { part: unknown; colours: Record<string, unknown> } => {
            const { part, ...colours } = workerCall.mock.calls.find(call => call[0] === "fabrication.sheetMetal.colorByKind")![1] as Record<string, unknown>;
            return { part, colours };
        };

        const faceColoursOf = (surface: BABYLON.Mesh): string[] => {
            const colours = lookColours(surface);
            const byFace: string[] = [];
            (surface.metadata.faceRanges as { face: number; start: number }[]).forEach(range => {
                const subMesh = surface.subMeshes.find(each => range.start >= each.indexStart && range.start < each.indexStart + each.indexCount)!;
                byFace[range.face] = colours[subMesh.materialIndex]!;
            });
            return byFace;
        };

        beforeEach(() => {
            workerCall.mockImplementation(answerAsTheWorker);
        });

        it("should ask the worker for the part's looks in the colors of the options and draw each face in its kind's color", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ wallColour: "#333333" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect(lookInputs()).toEqual({ part: sheetPart, colours: { regionColor: "#ffffff", bendColor: "#9fb8d6", formedColor: "#c6d2e0", formColor: "#ff4400", wallColor: "#333333", edgeColor: "#5f6773", tangentEdgeColor: "#5f6773" } });
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([lookedOf(shapeA)]);
            expect(faceColoursOf(surfacesOf(drawn)[0]!)).toEqual(["#ffffff", "#ffffff", "#9fb8d6", "#9fb8d6", "#ff4400", "#333333"]);
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should ask the worker to paint the sides of the material in the colors the options give, an empty one as none", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ insideColour: "#00aa00", outsideColour: "" }), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(lookInputs().colours).toMatchObject({ insideColor: "#00aa00", outsideColor: undefined });
            expect(Object.keys(lookInputs().colours)).toContain("outsideColor");
        });

        it("should draw the walls in the region color when the options give no wall color", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({}), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(lookInputs().colours).toMatchObject({ wallColor: undefined });
            expect(faceColoursOf(surfacesOf(drawn)[0]!)).toEqual(["#ffffff", "#ffffff", "#9fb8d6", "#9fb8d6", "#ff4400", "#ffffff"]);
        });

        it("should ask for the bend lines only when they are drawn, and draw them in their color as a child of the part", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true, bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, bendLineColour: "#00ff00" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.bendLines", "shapesToMeshBuffers", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[1]![1]).toEqual({ part: sheetPart, kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, lift: 0.02 });
            expect(workerCall.mock.calls[3]![1]).toMatchObject({ shapes: [lineA, lineB], drawFaces: false, drawEdges: true, edgeColour: "#00ff00", edgeWidth: 2 });
            const bendLines = drawn.getChildMeshes(false).filter((child): child is BABYLON.GreasedLineMesh => child instanceof BABYLON.GreasedLineMesh && child.parent !== drawn);
            expect(bendLines.length).toBeGreaterThan(0);
            expect([...new Set(bendLines.flatMap(line => line.greasedLineMaterial!.colors!.map(colour => colour.toHexString().toLowerCase())))]).toEqual(["#00ff00"]);
        });

        it("should make sheet options with the looks' defaults, edges half as wide as a shape's", () => {
            // Act
            const options = draw.optionsOcctSheet({});

            // Assert
            expect(options).toEqual({ regionColour: "#ffffff", bendColour: "#9fb8d6", formedColour: "#c6d2e0", formColour: "#ff4400", edgeColour: "#5f6773", edgeWidth: 1, tangentEdgeColour: "#5f6773", drawBendLines: false, bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum.insideTangents, bendLineColour: "#ff6a00", bendLineWidth: 2 });
            expect(options.edgeWidth).toBe(new Inputs.Draw.DrawOcctShapeOptions().edgeWidth! / 2);
        });

        it("should draw a bare shape or a shape with an appearance but no record given sheet options as OCCT shape options, asking for no looks", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ edgeColour: "#123456" }), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: shapeA, options });
            await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            expect(methodsCalled().filter(method => method.startsWith("fabrication.sheetMetal."))).toEqual([]);
            expect(workerCall.mock.calls[0]![1]).toMatchObject({ edgeColour: "#123456" });
        });

        const LOOKED = ["#ffffff", "#ffffff", "#9fb8d6", "#9fb8d6", "#ff4400", "#ffffff"];
        const partsDrawnIn = (drawn: BABYLON.Mesh, count: number): BABYLON.Mesh[] => drawn.getChildMeshes(true).slice(0, count) as BABYLON.Mesh[];
        const allColoursOf = (drawn: BABYLON.Mesh): string[] => drawn.getChildMeshes(false).filter((child): child is BABYLON.Mesh => child instanceof BABYLON.Mesh && !(child instanceof BABYLON.GreasedLineBaseMesh) && child.material !== null).flatMap(lookColours);

        it("should draw a list of sheet metal parts each in its looks, asking for every part's looks at once and meshing them in one call", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({}), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[2]![1].shapes).toEqual([lookedOf(shapeA), lookedOf(shapeC)]);
            expect(partsDrawnIn(drawn, 2).map(part => faceColoursOf(surfacesOf(part)[0]!))).toEqual([LOOKED, LOOKED]);
            expect(allColoursOf(drawn)).not.toContain("#ff0000");
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should draw the bend lines of every part of a list when asked, as one child of what draws them all", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true, bendLineColour: "#00ff00" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.bendLines", "fabrication.sheetMetal.bendLines", "shapesToMeshBuffers", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[5]![1].shapes).toEqual([...linesOfPart(shapeA), ...linesOfPart(shapeC)]);
            expect(drawn.getChildMeshes(true)).toHaveLength(3);
            const bendLines = drawn.getChildMeshes(true).at(-1)!.getChildMeshes(false).filter((child): child is BABYLON.GreasedLineMesh => child instanceof BABYLON.GreasedLineMesh);
            expect(bendLines.length).toBeGreaterThan(0);
            expect([...new Set(bendLines.flatMap(line => line.greasedLineMaterial!.colors!.map(colour => colour.toHexString().toLowerCase())))]).toEqual(["#00ff00"]);
        });

        it("should draw the plain shapes of a mixed list in the region color with the sheet's edges, and its sheet metal parts in their looks", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ regionColour: "#eeeeee" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, shapeB, { shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[1]![1]).toMatchObject({ shapes: [lookedOf(shapeA), shapeB, shapeC], edgeColour: "#5f6773", edgeWidth: 1 });
            expect(partsDrawnIn(drawn, 3).map(part => faceColoursOf(surfacesOf(part)[0]!))).toEqual([
                ["#eeeeee", "#eeeeee", "#9fb8d6", "#9fb8d6", "#ff4400", "#eeeeee"],
                Array<string>(6).fill("#eeeeee"),
                Array<string>(6).fill("#eeeeee"),
            ]);
            expect(allColoursOf(drawn)).not.toContain("#ff0000");
        });

        it("should draw a list of sheet metal parts with OCCT shape options as before, asking for no looks", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["shapesToMeshBuffers"]);
        });

        it("should draw the bend lines of a part and of a list in their color when the scene's drawing defaults carry a white wire color", async () => {
            // Arrange
            context.drawDefaults = { occt: { wireColour: "#ffffff", drawTwoSided: false } };
            const options = draw.optionsOcctSheet({ drawBendLines: true });
            const bendLineColours = (container: BABYLON.AbstractMesh): string[] => [...new Set(container.getChildMeshes(false)
                .filter((child): child is BABYLON.GreasedLineMesh => child instanceof BABYLON.GreasedLineMesh)
                .flatMap(line => line.greasedLineMaterial!.colors!.map(colour => colour.toHexString().toLowerCase())))];

            // Act
            const single = await draw.drawAnyAsync({ entity: sheetPart, options });
            const list = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            const singleLines = single.getChildMeshes(true).filter(child => child.getChildMeshes(false).some(each => each instanceof BABYLON.GreasedLineMesh) && !(child instanceof BABYLON.GreasedLineMesh) && child.name.includes("shapesMeshContainer"));
            expect(singleLines).toHaveLength(1);
            expect(bendLineColours(singleLines[0]!)).toEqual(["#ff6a00"]);
            expect(bendLineColours(list.getChildMeshes(true).at(-1)!)).toEqual(["#ff6a00"]);
        });

        it("should ask for no looks when a sheet metal part is drawn with OCCT shape options", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(methodsCalled()).toEqual(["shapesToMeshBuffers"]);
        });

        it("should lay the sheet options over the scene's drawing defaults for every other shape option", async () => {
            // Arrange
            context.drawDefaults = { occt: { precision: 0.002, edgeColour: "#999999", drawTwoSided: false } };

            // Act
            await draw.drawAnyAsync({ entity: sheetPart, options: draw.optionsOcctSheet({}) });

            // Assert
            expect(workerCall.mock.calls[1]![1]).toMatchObject({ precision: 0.002 });
            expect(lookInputs().colours).toMatchObject({ edgeColor: "#5f6773" });
        });
    });

    describe("a shape with its appearance", () => {
        it("should draw one mesh with a sub-mesh and a material per look", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const surfaces = surfacesOf(drawn);
            expect(surfaces).toHaveLength(1);
            const surface = surfaces[0]!;
            expect(lookColours(surface)).toEqual(["#ffffff", "#000000"]);
            expect(surface.subMeshes.map(subMesh => [subMesh.materialIndex, subMesh.indexStart, subMesh.indexCount, subMesh.verticesStart, subMesh.verticesCount])).toEqual([[0, 0, 24, 0, 16], [1, 24, 12, 16, 8]]);
            const multi = surface.material as BABYLON.MultiMaterial;
            expect(multi.subMaterials.map(material => (material as BABYLON.PBRMetallicRoughnessMaterial).metallic)).toEqual([0, 1]);
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should write each triangle reversed, as the kernel's other meshes are, and record where each face's triangles are", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const surface = surfacesOf(drawn)[0]!;
            expect(Array.from(surface.getIndices()!)).toEqual([
                0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 8, 11, 10, 12, 14, 13, 12, 15, 14,
                16, 18, 17, 16, 19, 18, 20, 22, 21, 20, 23, 22,
            ]);
            expect(Array.from(surface.getVerticesData(BABYLON.VertexBuffer.NormalKind)!.slice(0, 3))).toEqual(NORMALS[2]);
            expect(Array.from(surface.getVerticesData(BABYLON.VertexBuffer.NormalKind)!.slice(48, 51))).toEqual(NORMALS[0]);
            expect(Array.from(surface.getVerticesData(BABYLON.VertexBuffer.PositionKind)!.slice(48, 51))).toEqual(CORNERS[QUADS[0]![0]!]);
            expect(surface.metadata.faceRanges).toEqual([
                { face: 2, start: 0, count: 6 }, { face: 3, start: 6, count: 6 }, { face: 4, start: 12, count: 6 },
                { face: 5, start: 18, count: 6 }, { face: 0, start: 24, count: 6 }, { face: 1, start: 30, count: 6 },
            ]);
        });

        it("should draw a shape with its appearance in the colors of its surface analysis and with its iso curves when the options ask, its faces pushed behind the lines", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false, drawIsoCurves: true, isoCurvesColour: "#00ff00", surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "gaussian", isoCurvesU: 5, isoCurvesV: 5 }));
            const [surface] = surfacesOf(drawn);
            const material = surface!.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect(material.name).toContain("brepAnalysisMaterial");
            expect(material.zOffset).toBe(2);
            expect(surface!.subMeshes).toHaveLength(1);
            expect(vertexColours(surface!, [0, 20])).toEqual([BLUE, RED]);
            expect(surface!.metadata.faceRanges).toEqual(BOX_FACE_RANGES);
            const lines = linesOf(drawn);
            expect(lines.map(line => line.name.includes("isoCurves"))).toEqual([true]);
            expect(lineColours(lines[0]!, [0, 3])).toEqual(["#00ff00", "#00ff00"]);
        });

        it("should color a list of shapes with their appearance by one analysis range across them all", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.mean };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }, { shape: shapeB, appearance: boxAppearance }], options });

            // Assert
            const [first, second] = drawn.getChildMeshes(true).map(child => surfacesOf(child as BABYLON.Mesh)[0]!);
            expect(vertexColours(first!, [0])).toEqual([BLUE]);
            expect(vertexColours(second!, [20])).toEqual([RED]);
            expect(vertexColours(first!, [20])).not.toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 15 });
        });

        it("should take the cached material itself when every face wears one look", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#00ff00", drawTwoSided: false, drawEdges: false };

            // Act
            const first = await draw.drawAnyAsync({ entity: { shape: shapeA }, options });
            const second = await draw.drawAnyAsync({ entity: { shape: shapeB }, options });

            // Assert
            const material = surfacesOf(first)[0]!.material;
            expect(material).toBeInstanceOf(BABYLON.PBRMetallicRoughnessMaterial);
            expect(lookColours(surfacesOf(first)[0]!)).toEqual(["#00ff00"]);
            expect(surfacesOf(second)[0]!.material).toBe(material);
            expect(surfacesOf(first)[0]!.subMeshes).toHaveLength(1);
        });

        it("should make a look glow in its emissive color scaled by its strength", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", emissive: "#3cf2ff", emissiveStrength: 2, faces: [] } }, options });

            // Assert
            const emissive = (surfacesOf(drawn)[0]!.material as BABYLON.PBRMetallicRoughnessMaterial).emissiveColor;
            expect([emissive.r, emissive.g, emissive.b]).toEqual([0x3c / 255 * 2, 0xf2 / 255 * 2, 2]);
        });

        it("should multiply the opacity of each look by the face opacity and blend the look over what is behind it by that opacity", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceOpacity: 0.5, drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", opacity: 0.5, faces: [] } }, options });

            // Assert
            const material = surfacesOf(drawn)[0]!.material as BABYLON.PBRMetallicRoughnessMaterial;
            expect([material.alpha, material.alphaMode]).toStrictEqual([0.25, BABYLON.Constants.ALPHA_COMBINE]);
        });

        it("should draw the edges once, as one line, each in its color, and the back faces when asked", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: true };
            const appearance = { color: "#ffffff", edgeColor: "#333333", faces: [], edges: [{ indexes: [2, 5], color: "#ff0000" }] };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance }, options });

            // Assert
            const lines = linesOf(drawn);
            expect(lines).toHaveLength(1);
            expect(lineColours(lines[0]!, [0, 4, 10, 22])).toEqual(["#333333", "#ff0000", "#ff0000", "#333333"]);
            expect(surfacesOf(drawn)).toHaveLength(2);
        });

        it("should give edges no appearance colors the shape's color moved by the edge contrast", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawFaces: false, edgeColour: "#00ff00", edgeContrast: 0.4 };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", faces: [] } }, options });

            // Assert
            expect(lineColours(linesOf(drawn)[0]!, [0, 23])).toEqual(["#999999", "#999999"]);
        });

        it("should give the back faces the default color when the options leave theirs empty", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: true, drawEdges: false, backFaceColour: "" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA }, options });

            // Assert
            const back = surfacesOf(drawn)[1]!;
            expect((back.material as BABYLON.PBRMetallicRoughnessMaterial).baseColor.toHexString().toLowerCase()).toBe(DEFAULT_COLORS.BACK_FACE.toLowerCase());
        });

        it("should hold as many meshes, materials, multi-materials, textures and geometries after a shape with its appearance is drawn and disposed through the mesh service as before it was drawn", async () => {
            // Arrange
            const entity = { shape: shapeA, appearance: boxAppearance };
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(await draw.drawAnyAsync({ entity, options })));
            const before = sceneCounts();
            const drawn = await draw.drawAnyAsync({ entity, options });

            // Act
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(drawn));

            // Assert
            expect(sceneCounts()).toEqual(before);
        });

        it("should keep the multi-material a clone of a shape with its appearance still wears when the shape is disposed through the mesh service", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });
            const clone = meshService.clone(new Inputs.BabylonMesh.BabylonMeshDto(drawn));
            const looks = surfacesOf(drawn)[0]!.material!;

            // Act
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(drawn));

            // Assert
            expect(surfacesOf(clone)[0]!.material).toBe(looks);
            expect(scene.multiMaterials).toContain(looks);
        });

        it("should hold as many meshes, materials, multi-materials, textures and geometries once a shape with its appearance and its clone are both disposed as before it was drawn", async () => {
            // Arrange
            const entity = { shape: shapeA, appearance: boxAppearance };
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(await draw.drawAnyAsync({ entity, options })));
            const before = sceneCounts();
            const drawn = await draw.drawAnyAsync({ entity, options });
            const clone = meshService.clone(new Inputs.BabylonMesh.BabylonMeshDto(drawn));

            // Act
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(drawn));
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(clone));

            // Assert
            expect(sceneCounts()).toEqual(before);
        });

        it("should keep the cached look materials when a shape with its appearance is disposed through the mesh service", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });
            const looks = (surfacesOf(drawn)[0]!.material as BABYLON.MultiMaterial).subMaterials;

            // Act
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(drawn));

            // Assert
            expect(looks.every(material => material !== null && scene.materials.includes(material))).toBe(true);
        });

        it("should leave the multi-material of a shape with its appearance alive on the mesh a merge of the shape's surfaces builds", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const surface = surfacesOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options }))[0]!;
            const looks = surface.material!;

            // Act
            const merged = meshService.mergeMeshes(new Inputs.BabylonMesh.MergeMeshesDto([surface, surface.clone()], true, true));

            // Assert
            expect(merged.material).toBe(looks);
            expect(scene.multiMaterials).toContain(looks);
        });

        it("should free the multi-material a merge took over once the merged mesh is disposed", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const surface = surfacesOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options }))[0]!;
            const looks = surface.material!;
            const merged = meshService.mergeMeshes(new Inputs.BabylonMesh.MergeMeshesDto([surface, surface.clone()], true, true));

            // Act
            merged.dispose();

            // Assert
            expect(scene.multiMaterials).not.toContain(looks);
        });

        it("should free the multi-material of a shape with its appearance when a merge builds a multi-material of its own from the looks", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const surface = surfacesOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options }))[0]!;
            const looks = surface.material as BABYLON.MultiMaterial;
            const lookIds = looks.subMaterials.map(material => material!.uniqueId);

            // Act
            const merged = meshService.mergeMeshes(new Inputs.BabylonMesh.MergeMeshesDto([surface, surface.clone()], true, true, undefined, false, true));

            // Assert
            expect(merged.material).not.toBe(looks);
            expect(scene.multiMaterials).not.toContain(looks);
            expect((merged.material as BABYLON.MultiMaterial).subMaterials.map(material => material!.uniqueId)).toEqual(lookIds);
        });

        it("should leave the shapes it was asked to merge in the scene, and their multi-material with them, when the merge fails", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const surface = surfacesOf(await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options }))[0]!;
            const other = surface.clone();
            surface.sideOrientation = BABYLON.Material.CounterClockWiseSideOrientation;
            other.sideOrientation = BABYLON.Material.ClockWiseSideOrientation;
            vi.spyOn(BABYLON.Logger, "Warn").mockImplementation(() => undefined);

            // Act
            const merged = meshService.mergeMeshes(new Inputs.BabylonMesh.MergeMeshesDto([surface, other], true, true));

            // Assert
            expect(merged).toBeNull();
            expect([surface.isDisposed(), other.isDisposed()]).toEqual([false, false]);
            expect(scene.multiMaterials).toContain(surface.material);
        });

        it("should draw a mesh without a material for faces that have no triangles", async () => {
            // Arrange
            const empty = boxMesh();
            empty.faceList.forEach(face => { face.triIndexes = []; });
            workerCall.mockResolvedValueOnce([meshBuffersOf(empty)]);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const surface = surfacesOf(drawn)[0]!;
            expect(surface.material).toBeNull();
            expect(surface.getTotalIndices()).toBe(0);
        });

        it("should mesh a list of them in one call to the worker", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }, { shape: shapeB }], options });

            // Assert
            expect(drawn.getChildMeshes(true)).toHaveLength(2);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![0]).toBe("shapesToMeshBuffers");
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should refuse an answer from the worker that is not one mesh per shape", async () => {
            // Arrange
            workerCall.mockResolvedValueOnce([]);

            // Act
            const drawing = draw.drawAnyAsync({ entity: { shape: shapeA } });

            // Assert
            await expect(drawing).rejects.toThrow("did not return one mesh of faces and edges per shape");
        });
    });

    describe("a mesh with a face that cannot be drawn", () => {
        const tenCoordinates = (): Inputs.OCCT.DecomposedMeshDto => {
            const mesh = boxMesh();
            mesh.faceList = [...mesh.faceList].reverse();
            mesh.faceList[2]!.vertexCoord = [...mesh.faceList[2]!.vertexCoord.slice(0, 9), 5];
            return mesh;
        };

        it("should refuse it naming the face, and leave nothing in the scene however often it is tried", async () => {
            // Arrange
            const before = scene.meshes.length;

            // Act
            const first = draw.drawAnyAsync({ entity: tenCoordinates() });
            const second = draw.drawAnyAsync({ entity: tenCoordinates() });

            // Assert
            await expect(first).rejects.toThrow("Face 3 cannot be drawn: it holds 10 position values and 6 indexes; both must be whole points and triangles, three values each.");
            await expect(second).rejects.toThrow("Face 3 cannot be drawn");
            expect(scene.meshes).toHaveLength(before);
        });

        it("should refuse a list of meshes before drawing any of them", async () => {
            // Arrange
            const before = scene.meshes.length;

            // Act
            const drawing = draw.drawAnyAsync({ entity: [boxMesh(), tenCoordinates()] });

            // Assert
            await expect(drawing).rejects.toThrow("Face 3 cannot be drawn");
            expect(scene.meshes).toHaveLength(before);
        });
    });

    describe("the color groups of an assembly document", () => {
        it("should color the faces of each group in one mesh", async () => {
            // Arrange
            const mesh = { ...boxMesh(), colorGroups: { "#00ff00ff": [0, 1], "#0000ff80": [2] } };
            const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, { faceColour: "#ff0000", drawEdges: false, drawTwoSided: false }) as Resolved.Draw.DrawOcctShapeOptions;

            // Act
            const drawn = await drawHelper.handleDecomposedMesh(options, mesh, options);

            // Assert
            const surface = surfacesOf(drawn)[0]!;
            expect(lookColours(surface)).toEqual(["#ff0000", "#00ff00", "#0000ff"]);
            expect(((surface.material as BABYLON.MultiMaterial).subMaterials[2] as BABYLON.PBRMetallicRoughnessMaterial).alpha).toBeCloseTo(128 / 255);
            expect(surface.subMeshes.map(subMesh => subMesh.indexCount)).toEqual([18, 12, 6]);
        });
    });

    describe("a design build", () => {
        const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#ff0000", precision: 0.1 };

        it("should mesh each part once and draw one mesh and one line per part, a thin instance per placement", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
            const [box, pin] = surfacesOf(drawn);
            expect(lookColours(box!)).toEqual(["#ffffff", "#000000"]);
            expect(lookColours(pin!)).toEqual(["#ff0000"]);
            expect([box!.thinInstanceCount, pin!.thinInstanceCount]).toEqual([2, 1]);
            expect(instanceMatrices(box!)[1]).toEqual(at(10));
            expect(box!.metadata).toEqual(expect.objectContaining({ part: "box-1", paths: ["box0", "box1"] }));
            const lines = linesOf(drawn);
            expect(lines.map(line => line.thinInstanceCount)).toEqual([2, 1]);
            expect(instanceMatrices(lines[1]!)[0]).toEqual(at(20));
            expect(drawn.metadata.type).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should name the edge each line of a part's edges draws, so a viewer can tell which edge it shows", async () => {
            // Arrange
            const reversed = boxMesh();
            reversed.edgeList = [...reversed.edgeList].reverse();
            workerCall.mockResolvedValueOnce([meshBuffersOf(reversed), boxBuffers()]);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Assert
            const [box] = linesOf(drawn);
            expect(box!.metadata.edgeIndexes).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
            expect(box!.points).toHaveLength(12);
            expect(box!.points[0]).toEqual([...CORNERS[3]!, ...CORNERS[7]!]);
            expect(box!.metadata).toEqual(expect.objectContaining({ part: "box-1", paths: ["box0"] }));
        });

        it("should only move the instances when redrawn with the same parts at the same paths, leaving each mesh's metadata as it was", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });
            const children = drawn.getChildMeshes(true);
            const metadata = children.map(child => child.metadata);

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([5, 15], [25]), options, babylonMesh: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(redrawn.getChildMeshes(true)).toEqual(children);
            expect(redrawn.getChildMeshes(true).every((child, index) => child.metadata === metadata[index])).toBe(true);
            const [box, pin] = surfacesOf(redrawn);
            expect(instanceMatrices(box!)[1]).toEqual(at(15));
            expect(instanceMatrices(pin!)[0]).toEqual(at(25));
            expect(instanceMatrices(linesOf(redrawn)[0]!)[0]).toEqual(at(5));
        });

        it("should hand out the moved world matrices after moving instances whose matrices were read before", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });
            const [box, pin] = surfacesOf(drawn);
            const before = [instanceMatrices(box!)[1], instanceMatrices(pin!)[0], instanceMatrices(linesOf(drawn)[0]!)[0]];

            // Act
            await draw.drawAnyAsync({ entity: buildOf([5, 15], [25]), options, babylonMesh: drawn });

            // Assert
            expect(before).toEqual([at(10), at(20), at(0)]);
            expect(instanceMatrices(box!)[1]).toEqual(at(15));
            expect(instanceMatrices(pin!)[0]).toEqual(at(25));
            expect(instanceMatrices(linesOf(drawn)[0]!)[0]).toEqual(at(5));
        });

        it("should keep and place again what it drew for the parts that stay, and mesh and draw only a new part", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = surfacesOf(drawn);
            const lookMaterial = box!.material as BABYLON.MultiMaterial;

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20], { id: "nut-3", shape: shapeC }), options, babylonMesh: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            const surfaces = surfacesOf(redrawn);
            expect([surfaces[0] === box, surfaces[1] === pin]).toEqual([true, true]);
            expect(surfaces.map(surface => surface.thinInstanceCount)).toEqual([2, 1, 1]);
            expect(instanceMatrices(box!)[1]).toEqual(at(10));
            expect(box!.metadata).toEqual(expect.objectContaining({ part: "box-1", paths: ["box0", "box1"] }));
            expect(box!.material).toBe(lookMaterial);
            expect(scene.multiMaterials).toContain(lookMaterial);
            expect(linesOf(redrawn).map(line => line.thinInstanceCount)).toEqual([2, 1, 1]);
        });

        it("should dispose what it drew for a part that is no longer placed", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = surfacesOf(drawn);
            const [, pinLine] = linesOf(drawn);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], []), options, babylonMesh: drawn });

            // Assert
            expect([box!.isDisposed(), pin!.isDisposed(), pinLine!.isDisposed()]).toEqual([false, true, true]);
            expect(surfacesOf(drawn)).toHaveLength(1);
        });

        it("should mesh and draw again only a part whose shape changed under the same id, freeing its look materials", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = surfacesOf(drawn);
            const [boxLine, pinLine] = linesOf(drawn);
            const lookMaterial = box!.material as BABYLON.MultiMaterial;
            const edited = buildOf([0], [20]);
            edited.parts[0] = partOf("box-1", shapeC, boxAppearance, "box-1-edited");

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: edited, options, babylonMesh: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            expect([box!.isDisposed(), boxLine!.isDisposed(), pin!.isDisposed(), pinLine!.isDisposed()]).toEqual([true, true, false, false]);
            expect(scene.multiMaterials).not.toContain(lookMaterial);
            expect(lookMaterial.subMaterials.every(material => material !== null && scene.materials.includes(material))).toBe(true);
            expect(surfacesOf(redrawn)).toHaveLength(2);
        });

        it("should draw again a part whose appearance changed without meshing it again, and every part when the options change", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = surfacesOf(drawn);
            const restyled = buildOf([0], [20]);
            restyled.parts[1] = partOf("pin-2", shapeB, { color: "#00ff00", faces: [] });

            // Act
            await draw.drawAnyAsync({ entity: restyled, options, babylonMesh: drawn });
            const afterLook = [box!.isDisposed(), pin!.isDisposed()];
            const [keptBox, newPin] = surfacesOf(drawn);
            await draw.drawAnyAsync({ entity: restyled, options: { ...options, faceColour: "#0000ff" }, babylonMesh: drawn });

            // Assert
            expect(afterLook).toEqual([false, true]);
            expect(lookColours(newPin!)).toEqual(["#00ff00"]);
            expect([keptBox!.isDisposed(), newPin!.isDisposed()]).toEqual([true, true]);
            expect(workerCall).toHaveBeenCalledTimes(1);
        });

        it("should hand out the meshes it keeps by shape hash for these options, and draw parts from meshes handed back without meshing them", async () => {
            // Arrange
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const kept = drawHelper.keptDesignMeshes(["box-1-shape", "pin-2-shape", "elsewhere"], options);
            const coarse = drawHelper.keptDesignMeshes(["box-1-shape"], { ...options, precision: 0.5 });
            drawHelper.dispose();
            workerCall.mockClear();

            // Act
            drawHelper.keepDesignMeshes([kept[0]!, { shapeHash: "pin-2-shape", mesh: { faceList: "none", edgeList: [] } }], options);
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Assert
            expect(kept.map(each => each.shapeHash)).toEqual(["box-1-shape", "pin-2-shape"]);
            expect(coarse).toEqual([]);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeB]);
        });

        it("should draw parts from kept meshes handed back as a structured clone, without meshing them", async () => {
            // Arrange
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const kept = structuredClone(drawHelper.keptDesignMeshes(["box-1-shape", "pin-2-shape"], options));
            drawHelper.dispose();
            workerCall.mockClear();

            // Act
            drawHelper.keepDesignMeshes(kept, options);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Assert
            expect(workerCall).not.toHaveBeenCalled();
            expect(surfacesOf(drawn).map(surface => surface.getTotalIndices())).toEqual([36, 36]);
        });

        it("should refuse kept meshes whose buffers were handed away to another thread, and keep none of them", async () => {
            // Arrange
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const kept = drawHelper.keptDesignMeshes(["box-1-shape", "pin-2-shape"], options);
            structuredClone(kept, { transfer: buffersOfMesh(kept[1]!.mesh as Inputs.OCCT.DecomposedMeshBuffersDto) });
            drawHelper.dispose();
            workerCall.mockClear();

            // Act
            const keeping = (): void => drawHelper.keepDesignMeshes(kept, options);

            // Assert
            expect(keeping).toThrow("The mesh kept for pin-2-shape cannot be drawn: face 0 counts 2 triangles but holds no indexes, as a mesh does once its buffers were handed away to another thread.");
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
        });

        it("should refuse kept meshes stored as JSON, whose typed arrays come back as plain records", async () => {
            // Arrange
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const restored: unknown = JSON.parse(JSON.stringify(drawHelper.keptDesignMeshes(["box-1-shape"], options)));

            // Act
            const keeping = (): void => drawHelper.keepDesignMeshes(restored as KeptDesignMesh<unknown>[], options);

            // Assert
            expect(keeping).toThrow("The mesh kept for box-1-shape cannot be drawn: face 0 holds its positions, normals or indexes as something other than a list of numbers, as typed arrays stored as JSON come back.");
        });

        it("should mesh a part once for every build it draws, a preview beside the model say, until the meshing changes", async () => {
            // Arrange
            const first = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Act
            const second = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precision: 0.5 } });

            // Assert
            expect(second).not.toBe(first);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeA, shapeB]);
        });

        it("should mesh every part again when the precision share changes, and hand the share to the worker", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precisionShare: 0.00005 }, babylonMesh: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ precisionShare: 0 }));
            expect(workerCall.mock.calls[1]![1]).toEqual(expect.objectContaining({ shapes: [shapeA, shapeB], precisionShare: 0.00005 }));
        });

        it("should mesh and draw every part again when the precision changes", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const before = drawn.getChildMeshes(true);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precision: 0.5 }, babylonMesh: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeA, shapeB]);
            expect(before.every(child => child.isDisposed())).toBe(true);
        });

        it("should color the edges of each part as its appearance says, and draw them again when the edge contrast changes", async () => {
            // Arrange
            const build = buildOf([0, 10], [20]);
            build.parts[0] = partOf("box-1", shapeA, { ...boxAppearance, edgeColor: "#333333", edges: [{ indexes: [0], color: "#0000ff" }] });
            const drawn = await draw.drawAnyAsync({ entity: build, options: { ...options, edgeColour: "#00ff00" } });
            const [boxLine, pinLine] = linesOf(drawn);
            const coloured = [lineColours(boxLine!, [0, 2]), lineColours(pinLine!, [0])];

            // Act
            await draw.drawAnyAsync({ entity: build, options: { ...options, edgeColour: "#00ff00", edgeContrast: 0.5 }, babylonMesh: drawn });

            // Assert
            expect(coloured).toEqual([["#0000ff", "#333333"], ["#00ff00"]]);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(boxLine!.isDisposed()).toBe(true);
            expect(lineColours(linesOf(drawn)[1]!, [0])).toEqual(["#ff8080"]);
        });

        it("should pose the lines, and draw only a new part's line, when the faces are off", async () => {
            // Arrange
            const linesOnly = { ...options, drawFaces: false };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: linesOnly });
            const before = linesOf(drawn);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([7], [20]), options: linesOnly, babylonMesh: drawn });
            const posed = instanceMatrices(linesOf(drawn)[0]!)[0];
            await draw.drawAnyAsync({ entity: buildOf([7], [20], { id: "nut-3", shape: shapeC }), options: linesOnly, babylonMesh: drawn });

            // Assert
            expect(posed).toEqual(at(7));
            expect(surfacesOf(drawn)).toHaveLength(0);
            expect(before.every(line => !line.isDisposed())).toBe(true);
            expect(linesOf(drawn)).toHaveLength(3);
        });

        it("should place each part of a build without components once, at the origin", async () => {
            // Arrange
            const partDocument: Build = { parts: [partOf("box-1", shapeA, boxAppearance)], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: partDocument, options });

            // Assert
            const surface = surfacesOf(drawn)[0]!;
            expect(surface.thinInstanceCount).toBe(1);
            expect(instanceMatrices(surface)[0]).toEqual(at(0));
        });

        it("should hold as many meshes, materials, multi-materials, textures and geometries after a build is drawn and disposed through the mesh service as before it was drawn", async () => {
            // Arrange
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options })));
            const before = sceneCounts();
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Act
            meshService.dispose(new Inputs.BabylonMesh.BabylonMeshDto(drawn));

            // Assert
            expect(sceneCounts()).toEqual(before);
        });

        it("should draw each part's faces in the colors of its surface analysis when asked, one mesh in the analysis material with every face where it lies, an instance per placement", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian } });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "gaussian" }));
            const [box, pin] = surfacesOf(drawn);
            expect(box!.material!.name).toContain("brepAnalysisMaterial");
            expect(pin!.material).toBe(box!.material);
            expect([box!.subMeshes.length, pin!.subMeshes.length]).toEqual([1, 1]);
            expect([box!.thinInstanceCount, pin!.thinInstanceCount]).toEqual([2, 1]);
            expect(box!.metadata).toEqual(expect.objectContaining({ part: "box-1", paths: ["box0", "box1"], faceRanges: BOX_FACE_RANGES }));
            expect(vertexColours(box!, [0])).toEqual([BLUE]);
            expect(vertexColours(pin!, [20])).toEqual([RED]);
            expect(vertexColours(box!, [20])).not.toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 15 });
        });

        it("should color the analysis between the values the options give, whatever the parts carry", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: 5 } });

            // Assert
            const [box, pin] = surfacesOf(drawn);
            expect(vertexColours(box!, [0, 20])).toEqual([BLUE, RED]);
            expect(vertexColours(pin!, [0])).toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 5 });
        });

        it("should mesh and draw every part again when the surface analysis is turned on, and draw the looks again from the meshes it kept when it is turned off", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const plain = drawn.getChildMeshes(true);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian }, babylonMesh: drawn });
            const analysed = surfacesOf(drawn).map(mesh => mesh.material!.name);
            const range = draw.drawHelper.surfaceAnalysisRangeOf(drawn);
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options, babylonMesh: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "none", isoCurvesU: 0, isoCurvesV: 0 }));
            expect(workerCall.mock.calls[1]![1]).toEqual(expect.objectContaining({ shapes: [shapeA, shapeB], surfaceAnalysis: "gaussian" }));
            expect(plain.every(child => child.isDisposed())).toBe(true);
            expect(analysed.every(name => name.includes("brepAnalysisMaterial"))).toBe(true);
            expect(lookColours(surfacesOf(drawn)[0]!)).toEqual(["#ffffff", "#000000"]);
            expect(range).toEqual({ min: 0, max: 15 });
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toBeUndefined();
        });

        it("should draw again the parts it kept when a new part moves the range of the surface analysis", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const analysed = { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: analysed });
            const [box] = surfacesOf(drawn);
            const before = vertexColours(box!, [20]);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20], { id: "extra-3", shape: shapeC }), options: analysed, babylonMesh: drawn });

            // Assert
            const [redrawnBox] = surfacesOf(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            expect(box!.isDisposed()).toBe(true);
            expect(vertexColours(redrawnBox!, [20])).not.toEqual(before);
        });

        it("should draw each part's iso curves when asked, as a line in their color that follows the part's instances when they move", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const isoOptions = { ...options, drawIsoCurves: true, isoCurvesColour: "#00ff00" };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: isoOptions });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0, 30], [20]), options: isoOptions, babylonMesh: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ drawIsoCurves: true, isoCurvesU: 5, isoCurvesV: 5 }));
            const isoLines = linesOf(drawn).filter(line => line.name.includes("isoCurves"));
            expect(isoLines.map(line => line.thinInstanceCount)).toEqual([2, 1]);
            expect(isoLines[0]!.metadata).toEqual(expect.objectContaining({ part: "box-1", paths: ["box0", "box1"] }));
            expect(lineColours(isoLines[0]!, [0])).toEqual(["#00ff00"]);
            expect(instanceMatrices(isoLines[0]!)[1]).toEqual(at(30));
            expect((surfacesOf(drawn)[0]!.material as BABYLON.MultiMaterial).subMaterials.map(material => material!.zOffset)).toEqual([2, 2]);
        });

        it("should dispose the iso curves of a part it draws again, and draw none once they are turned off", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawIsoCurves: true } });
            const isoLines = linesOf(drawn).filter(line => line.name.includes("isoCurves"));

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawIsoCurves: false }, babylonMesh: drawn });

            // Assert
            expect(isoLines).toHaveLength(2);
            expect(isoLines.every(line => line.isDisposed())).toBe(true);
            expect(linesOf(drawn).filter(line => line.name.includes("isoCurves"))).toHaveLength(0);
        });

        it("should draw no faces and no edges when the options turn them off", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawFaces: false, drawEdges: false } });

            // Assert
            expect(drawn.getChildMeshes(true)).toHaveLength(0);
        });

        it("should make every drawn part a shadow caster and receiver when the scene has shadows", async () => {
            // Arrange
            const light = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(0, -1, 0), scene);
            const shadows = new BABYLON.ShadowGenerator(256, light);
            scene.metadata = { shadowGenerators: [shadows] };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Assert
            const children = drawn.getChildMeshes(true);
            expect(children.every(child => shadows.getShadowMap()!.renderList!.includes(child) && child.receiveShadows)).toBe(true);
        });
    });
});
