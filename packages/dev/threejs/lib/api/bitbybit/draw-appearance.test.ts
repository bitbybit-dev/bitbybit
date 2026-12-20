import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import type { InstancedBufferAttribute, MeshPhysicalMaterial, Object3D } from "three";
import { BatchedMesh, Color, Group, Matrix4, Mesh, Raycaster, Scene, type Intersection, type WebGLRenderer } from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { Tag } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { GeometryHelper, MathBitByBit, Vector, resolveDto } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker/lib";
import { mockOCCTBoxDecomposedMesh, mockOCCTBoxMeshBuffers } from "../__mocks__/test-data";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import type { KeptDesignMesh } from "@bitbybit-dev/core";
import { partialMock, testLook } from "../__mocks__/test-helpers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import { Draw } from "./draw";

type Build = Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer>;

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

const batchesOf = (group: Group): BatchedMesh[] => group.children.filter((child): child is BatchedMesh => child instanceof BatchedMesh);
const linesOf = (group: Group): LineSegments2[] => group.children.filter((child): child is LineSegments2 => child instanceof LineSegments2);
const colorOf = (batch: BatchedMesh): string => (batch.material as MeshPhysicalMaterial).color.getHexString();
const matrixAt = (batch: BatchedMesh, id: number): number[] => batch.getMatrixAt(id, new Matrix4()).toArray();
const segmentColor = (line: LineSegments2, segment: number): string => {
    const colors = line.geometry.getAttribute("instanceColorStart");
    return new Color(colors.getX(segment), colors.getY(segment), colors.getZ(segment)).getHexString();
};
const segmentColors = (line: LineSegments2, segments: readonly number[]): string[] => segments.map(segment => segmentColor(line, segment));

const ISO_CURVES: Inputs.Base.Point3[][] = [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]]];
const BOX_FACE_RANGES = [0, 1, 2, 3, 4, 5].map(face => ({ face, start: face * 6, count: 6 }));
const BLUE = [0, 0, 1];
const RED = [1, 0, 0];

const boxBuffersAsAsked = (analysisOffset: number | undefined, isoCurves: boolean): Inputs.OCCT.DecomposedMeshBuffersDto => {
    const box = mockOCCTBoxDecomposedMesh();
    return meshBuffersOf({
        ...box,
        faceList: box.faceList.map(face => analysisOffset === undefined ? face : { ...face, analysisValues: [0, 1, 2, 3].map(() => face.faceIndex + analysisOffset) }),
        ...(isoCurves ? { isoCurveList: ISO_CURVES } : {}),
    });
};

const meshedAsAsked = (_method: string, inputs: { shapes: Inputs.OCCT.TopoDSShapePointer[]; surfaceAnalysis: string; isoCurvesU: number }): Promise<Inputs.OCCT.DecomposedMeshBuffersDto[]> =>
    Promise.resolve(inputs.shapes.map(shape => boxBuffersAsAsked(inputs.surfaceAnalysis === "none" ? undefined : (shape.hash - 101) * 10, inputs.isoCurvesU > 0)));

const vertexColours = (mesh: Mesh, vertices: readonly number[]): number[][] => {
    const colors = mesh.geometry.getAttribute("color");
    return vertices.map(vertex => [colors.getX(vertex), colors.getY(vertex), colors.getZ(vertex)]);
};
const surfacesOf = (group: Object3D): Mesh[] => group.children.filter((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2));

describe("drawing shapes with their appearance and design builds", () => {
    let draw: Draw;
    let scene: Scene;
    let drawHelper: DrawHelper;
    let occtWorkerManager: OCCTWorkerManager;
    let workerCall: Mock;

    beforeEach(() => {
        const context = new Context();
        scene = new Scene();
        context.scene = scene;
        const jscadWorkerManager = new JSCADWorkerManager();
        occtWorkerManager = new OCCTWorkerManager();
        const vector = new Vector(new MathBitByBit(), new GeometryHelper());
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), vector, jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        workerCall = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => mockOCCTBoxMeshBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    describe("a shape with roles", () => {
        it("should draw a sheet metal part as its shape in the colors of the options, the worker meshing nothing but the shape", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#00ff00", drawTwoSided: false, drawEdges: false };
            const part: Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer> = { shape: shapeA, roles: { end: [3] }, frames: {}, record: "{}" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: part, options });

            // Assert
            const meshes = drawn.children.filter((child): child is Mesh => child instanceof Mesh);
            expect(meshes.flatMap(mesh => [mesh.material].flat()).map(material => (material as MeshPhysicalMaterial).color.getHexString())).toEqual(["00ff00"]);
            expect(workerCall.mock.calls.map(call => (call[1] as { shapes: unknown[] }).shapes)).toEqual([[shapeA]]);
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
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
            return Promise.resolve(Array.isArray(shapes) ? shapes.map(() => mockOCCTBoxMeshBuffers()) : mockOCCTBoxMeshBuffers());
        };
        const methodsCalled = (): string[] => workerCall.mock.calls.map(call => call[0] as string);
        const lookInputs = (): { part: unknown; colours: Record<string, unknown> } => {
            const { part, ...colours } = workerCall.mock.calls.find(call => call[0] === "fabrication.sheetMetal.colorByKind")![1] as Record<string, unknown>;
            return { part, colours };
        };

        const surfaceOf = (drawn: Group): Mesh => drawn.children.find((child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2))!;
        const faceColoursOf = (mesh: Mesh): string[] => {
            const materials = mesh.material as MeshPhysicalMaterial[];
            const byFace: string[] = [];
            (mesh.userData["faceRanges"] as { face: number; start: number }[]).forEach(range => {
                const group = mesh.geometry.groups.find(each => range.start >= each.start && range.start < each.start + each.count)!;
                byFace[range.face] = materials[group.materialIndex!]!.color.getHexString();
            });
            return byFace;
        };
        const bendLinesOf = (drawn: Group): LineSegments2[] => {
            const found: LineSegments2[] = [];
            drawn.children.filter(child => child instanceof Group).forEach(container => container.traverse(node => {
                if (node instanceof LineSegments2) {
                    found.push(node);
                }
            }));
            return found;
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
            expect((workerCall.mock.calls[1]![1] as { shapes: unknown[] }).shapes).toEqual([lookedOf(shapeA)]);
            expect(faceColoursOf(surfaceOf(drawn))).toEqual(["ffffff", "ffffff", "9fb8d6", "9fb8d6", "ff4400", "333333"]);
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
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
            expect(faceColoursOf(surfaceOf(drawn))).toEqual(["ffffff", "ffffff", "9fb8d6", "9fb8d6", "ff4400", "ffffff"]);
        });

        it("should ask for the bend lines only when they are drawn, and draw them in their color as a child of the part", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true, bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, bendLineColour: "#00ff00" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.bendLines", "shapesToMeshBuffers", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[1]![1]).toEqual({ part: sheetPart, kind: Inputs.OCCT.sheetMetalBendLineEnum.insideCenter, lift: 0.02 });
            expect((workerCall.mock.calls[3]![1] as { shapes: unknown[] }).shapes).toEqual([lineA, lineB]);
            const bendLines = bendLinesOf(drawn);
            expect(bendLines.length).toBeGreaterThan(0);
            expect([...new Set(bendLines.flatMap(line => segmentColors(line, [0, 11])))]).toEqual(["00ff00"]);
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

        const LOOKED = ["ffffff", "ffffff", "9fb8d6", "9fb8d6", "ff4400", "ffffff"];
        const partsDrawnIn = (drawn: Group, count: number): Group[] => drawn.children.slice(0, count) as Group[];
        const allColoursOf = (drawn: Group): string[] => {
            const colours: string[] = [];
            drawn.traverse(node => {
                if (node instanceof Mesh && !(node instanceof LineSegments2)) {
                    [node.material].flat().forEach(material => colours.push((material as MeshPhysicalMaterial).color.getHexString()));
                }
            });
            return colours;
        };

        it("should draw a list of sheet metal parts each in its looks, asking for every part's looks at once and meshing them in one call", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({}), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect((workerCall.mock.calls[2]![1] as { shapes: unknown[] }).shapes).toEqual([lookedOf(shapeA), lookedOf(shapeC)]);
            expect(partsDrawnIn(drawn, 2).map(part => faceColoursOf(surfaceOf(part)))).toEqual([LOOKED, LOOKED]);
            expect(allColoursOf(drawn)).not.toContain("ff0000");
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should draw the bend lines of every part of a list when asked, as one child of what draws them all", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true, bendLineColour: "#00ff00" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.bendLines", "fabrication.sheetMetal.bendLines", "shapesToMeshBuffers", "shapesToMeshBuffers"]);
            expect((workerCall.mock.calls[5]![1] as { shapes: unknown[] }).shapes).toEqual([...linesOfPart(shapeA), ...linesOfPart(shapeC)]);
            expect(drawn.children).toHaveLength(3);
            const bendLines: LineSegments2[] = [];
            drawn.children.at(-1)!.traverse(node => {
                if (node instanceof LineSegments2) {
                    bendLines.push(node);
                }
            });
            expect(bendLines.length).toBeGreaterThan(0);
            expect([...new Set(bendLines.flatMap(line => segmentColors(line, [0, 11])))]).toEqual(["00ff00"]);
        });

        it("should draw the plain shapes of a mixed list in the region color with the sheet's edges, and its sheet metal parts in their looks", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ regionColour: "#eeeeee" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, shapeB, { shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[1]![1]).toMatchObject({ shapes: [lookedOf(shapeA), shapeB, shapeC], edgeColour: "#5f6773", edgeWidth: 1 });
            expect(partsDrawnIn(drawn, 3).map(part => faceColoursOf(surfaceOf(part)))).toEqual([
                ["eeeeee", "eeeeee", "9fb8d6", "9fb8d6", "ff4400", "eeeeee"],
                Array<string>(6).fill("eeeeee"),
                Array<string>(6).fill("eeeeee"),
            ]);
            expect(allColoursOf(drawn)).not.toContain("ff0000");
        });

        it("should draw a list of sheet metal parts with OCCT shape options as before, asking for no looks", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["shapesToMeshBuffers"]);
        });

        it("should draw the bend lines of a part and of a list in their color when the options carry a white wire color", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true }), wireColour: "#ffffff", drawTwoSided: false };
            const bendLineColours = (container: Object3D): string[] => {
                const lines: LineSegments2[] = [];
                container.traverse(node => {
                    if (node instanceof LineSegments2) {
                        lines.push(node);
                    }
                });
                return [...new Set(lines.flatMap(line => segmentColors(line, [0, 11])))];
            };

            // Act
            const single = await draw.drawAnyAsync({ entity: sheetPart, options });
            const list = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(bendLineColours(single.children.at(-1)!)).toEqual(["ff6a00"]);
            expect(bendLineColours(list.children.at(-1)!)).toEqual(["ff6a00"]);
        });

        it("should ask for no looks when a sheet metal part is drawn with OCCT shape options", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            await draw.drawAnyAsync({ entity: sheetPart, options });

            // Assert
            expect(methodsCalled()).toEqual(["shapesToMeshBuffers"]);
        });
    });

    describe("a shape with its appearance", () => {
        it("should draw one mesh with a geometry group and a material per look", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const meshes = drawn.children.filter((child): child is Mesh => child instanceof Mesh);
            expect(meshes).toHaveLength(1);
            const mesh = meshes[0]!;
            const materials = mesh.material as MeshPhysicalMaterial[];
            expect(mesh.geometry.groups).toEqual([{ start: 0, count: 24, materialIndex: 0 }, { start: 24, count: 12, materialIndex: 1 }]);
            expect(materials.map(material => material.color.getHexString())).toEqual(["ffffff", "000000"]);
            expect(materials.map(material => material.metalness)).toEqual([0, 1]);
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should put every look's faces in one geometry with the faces' own winding and normals, look after look", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const box = mockOCCTBoxDecomposedMesh();

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const mesh = drawn.children[0] as Mesh;
            const faceOrder = [2, 3, 4, 5, 0, 1];
            expect(Array.from(mesh.geometry.getIndex()!.array)).toEqual([
                1, 3, 0, 0, 3, 2, 7, 5, 4, 7, 4, 6, 9, 11, 8, 8, 11, 10, 15, 13, 12, 15, 12, 14,
                16, 17, 18, 18, 17, 19, 21, 20, 22, 21, 22, 23,
            ]);
            expect(Array.from(mesh.geometry.getAttribute("normal").array)).toEqual(faceOrder.flatMap(face => box.faceList[face]!.normalCoord));
            expect(Array.from(mesh.geometry.getAttribute("position").array)).toEqual(faceOrder.flatMap(face => box.faceList[face]!.vertexCoord));
        });

        it("should record where the triangles of each face sit in the index buffer", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const mesh = drawn.children[0] as Mesh;
            expect(mesh.userData["faceRanges"]).toEqual([
                { face: 2, start: 0, count: 6 }, { face: 3, start: 6, count: 6 }, { face: 4, start: 12, count: 6 },
                { face: 5, start: 18, count: 6 }, { face: 0, start: 24, count: 6 }, { face: 1, start: 30, count: 6 },
            ]);
        });

        it("should draw the edges once, as one line, and the back faces when asked", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: true, drawEdges: true };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            expect(linesOf(drawn)).toHaveLength(1);
            expect(linesOf(drawn)[0]!.geometry.attributes["instanceStart"]!.count).toBe(12);
            expect(drawn.children.filter(child => child instanceof Group)).toHaveLength(1);
        });

        it("should color each edge as the appearance says and the rest in its edge color", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawFaces: false };
            const appearance = { color: "#ffffff", edgeColor: "#333333", faces: [], edges: [{ indexes: [2, 5], color: "#ff0000" }] };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance }, options });

            // Assert
            expect(segmentColors(linesOf(drawn)[0]!, [0, 2, 5, 11])).toEqual(["333333", "ff0000", "ff0000", "333333"]);
        });

        it("should give edges no appearance colors the shape's color moved by the edge contrast", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawFaces: false, edgeColour: "#00ff00", edgeContrast: 0.4 };

            // Act
            const light = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", faces: [] } }, options });
            const optionsColor = await draw.drawAnyAsync({ entity: { shape: shapeA }, options: { ...options, faceColour: "#000000" } });

            // Assert
            expect(segmentColor(linesOf(light)[0]!, 0)).toBe("999999");
            expect(segmentColor(linesOf(optionsColor)[0]!, 0)).toBe("666666");
        });

        it("should give every face the face color of the options when there is no appearance", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#00ff00", drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA }, options });

            // Assert
            const materials = (drawn.children[0] as Mesh).material as MeshPhysicalMaterial[];
            expect(materials.map(material => material.color.getHexString())).toEqual(["00ff00"]);
        });

        it("should make a look glow in its emissive color at its strength", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };
            const appearance = { color: "#ffffff", emissive: "#3cf2ff", emissiveStrength: 2.6, faces: [{ indexes: [0], emissive: "#ff0000", emissiveStrength: 1 }] };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance }, options });

            // Assert
            const materials = (drawn.children[0] as Mesh).material as MeshPhysicalMaterial[];
            expect(materials.map(material => [material.emissive.getHexString(), material.emissiveIntensity])).toEqual([["3cf2ff", 2.6], ["ff0000", 1]]);
        });

        it("should multiply the opacity of each look by the face opacity", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceOpacity: 0.5, drawTwoSided: false, drawEdges: false };
            const appearance = { color: "#ffffff", opacity: 0.5, faces: [] };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance }, options });

            // Assert
            const [material] = (drawn.children[0] as Mesh).material as MeshPhysicalMaterial[];
            expect(material!.opacity).toBe(0.25);
            expect(material!.transparent).toBe(true);
            expect(material!.depthWrite).toBe(false);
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
            const material = surface!.material as MeshPhysicalMaterial;
            expect([material.name.includes("brepAnalysisMaterial"), material.vertexColors, material.polygonOffsetFactor]).toEqual([true, true, 2]);
            expect(vertexColours(surface!, [0, 20])).toEqual([BLUE, RED]);
            expect(surface!.userData["faceRanges"]).toEqual(BOX_FACE_RANGES);
            expect(drawn.children.filter(child => child.name.includes("isoCurves"))).toHaveLength(1);
        });

        it("should color a list of shapes with their appearance by one analysis range across them all", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.mean };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }, { shape: shapeB, appearance: boxAppearance }], options });

            // Assert
            const [first, second] = drawn.children.map(child => surfacesOf(child)[0]!);
            expect(vertexColours(first!, [0])).toEqual([BLUE]);
            expect(vertexColours(second!, [20])).toEqual([RED]);
            expect(vertexColours(first!, [20])).not.toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 15 });
        });

        it("should mesh a list of them in one call to the worker", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }, { shape: shapeB }], options });

            // Assert
            expect(drawn.children).toHaveLength(2);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![0]).toBe("shapesToMeshBuffers");
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should mesh at the angular and relative deflection the options give", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, angularDeflection: 0.2, relativeDeflection: true };

            // Act
            await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }], options });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ angularDeflection: 0.2, relativeDeflection: true }));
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
            const mesh = mockOCCTBoxDecomposedMesh();
            mesh.faceList = [...mesh.faceList].reverse();
            mesh.faceList[2]!.vertexCoord = [...mesh.faceList[2]!.vertexCoord.slice(0, 9), 5];
            return mesh;
        };

        it("should refuse it naming the face, and leave nothing in the scene however often it is tried", async () => {
            // Arrange
            const before = scene.children.length;

            // Act
            const first = draw.drawAnyAsync({ entity: tenCoordinates() });
            const second = draw.drawAnyAsync({ entity: tenCoordinates() });

            // Assert
            await expect(first).rejects.toThrow("Face 3 cannot be drawn: it holds 10 position values and 6 indexes; both must be whole points and triangles, three values each.");
            await expect(second).rejects.toThrow("Face 3 cannot be drawn");
            expect(scene.children).toHaveLength(before);
        });

        it("should refuse a list of meshes before drawing any of them", async () => {
            // Arrange
            const before = scene.children.length;

            // Act
            const drawing = draw.drawAnyAsync({ entity: [mockOCCTBoxDecomposedMesh(), tenCoordinates()] });

            // Assert
            await expect(drawing).rejects.toThrow("Face 3 cannot be drawn");
            expect(scene.children).toHaveLength(before);
        });
    });

    describe("the color groups of an assembly document", () => {
        it("should color the faces of each group in one mesh", async () => {
            // Arrange
            const mesh = { ...mockOCCTBoxDecomposedMesh(), colorGroups: { "#00ff00ff": [0, 1], "#0000ff80": [2] } };
            const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, { faceColour: "#ff0000", drawEdges: false }) as Resolved.Draw.DrawOcctShapeOptions;

            // Act
            const drawn = await drawHelper.handleDecomposedMesh(options, mesh, options);

            // Assert
            const surface = drawn.children[0] as Mesh;
            const materials = surface.material as MeshPhysicalMaterial[];
            expect(materials.map(material => material.color.getHexString())).toEqual(["ff0000", "00ff00", "0000ff"]);
            expect(materials[2]!.opacity).toBeCloseTo(128 / 255);
            expect(surface.geometry.groups.map(group => group.count)).toEqual([18, 12, 6]);
        });
    });

    describe("the edges of a shape drawn without an appearance", () => {
        it("should take the edge color of the options, or the face color moved by the edge contrast", async () => {
            // Arrange
            workerCall.mockResolvedValueOnce(mockOCCTBoxMeshBuffers()).mockResolvedValueOnce(mockOCCTBoxMeshBuffers());
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#ffffff", edgeColour: "#00ff00", drawFaces: false };

            // Act
            const plain = await draw.drawAnyAsync({ entity: shapeA, options });
            const contrasted = await draw.drawAnyAsync({ entity: shapeA, options: { ...options, edgeContrast: 0.4 } });

            // Assert
            expect(segmentColor(linesOf(plain)[0]!, 0)).toBe("00ff00");
            expect(segmentColor(linesOf(contrasted)[0]!, 0)).toBe("999999");
        });

        it("should give each edge drawn on its own the same contrasted color", async () => {
            // Arrange
            const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, { faceColour: "#000000", drawFaces: false, edgeContrast: 1 }) as Resolved.Draw.DrawOcctShapeOptions;

            // Act
            const drawn = await drawHelper.handleDecomposedMeshIndividually(options, mockOCCTBoxDecomposedMesh(), options);

            // Assert
            const lines = linesOf(drawn);
            expect(lines).toHaveLength(12);
            expect(lines.map(line => segmentColor(line, 0))).toEqual(Array.from({ length: 12 }, () => "ffffff"));
        });
    });

    describe("a design build", () => {
        const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#ff0000", precision: 0.1 };

        it("should mesh each part once and draw one batch per look with an instance per placement", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
            const batches = batchesOf(drawn);
            expect(batches.map(colorOf)).toEqual(["ffffff", "000000", "ff0000"]);
            expect(batches.map(batch => batch.instanceCount)).toEqual([2, 2, 1]);
            expect(batches[0]!.userData["instancePaths"]).toEqual(["box0", "box1"]);
            expect(matrixAt(batches[0]!, 1)).toEqual(at(10));
            expect(drawn.userData["type"]).toBe(Inputs.Draw.drawingTypes.occtShapes);
        });

        it("should record per geometry its part and where the triangles of its faces sit", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Assert
            const black = batchesOf(drawn)[1]!;
            expect(black.userData["geometries"]).toEqual([{ part: "box-1", indexStart: 0, faceRanges: [{ face: 0, start: 0, count: 6 }, { face: 1, start: 6, count: 6 }] }]);
        });

        it("should only move the instances when redrawn with the same parts at the same paths", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });
            const batches = batchesOf(drawn);

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([5, 15], [25]), options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(batchesOf(redrawn)).toEqual(batches);
            expect(matrixAt(batches[0]!, 1)).toEqual(at(15));
            expect(matrixAt(batches[2]!, 0)).toEqual(at(25));
        });

        it("should mesh only the parts it has not when the placements change, in the same group", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([0], [20], { id: "nut-3", shape: shapeC }), options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            expect(batchesOf(redrawn).map(batch => batch.instanceCount)).toEqual([1, 1, 2]);
        });

        it("should mesh a part again when its shape changed under the same id, and only that part", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const edited = buildOf([0], [20]);
            edited.parts[1] = partOf("pin-2", shapeC, undefined, "pin-2-edited");

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: edited, options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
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
            expect(batchesOf(drawn).length).toBeGreaterThan(0);
        });

        it("should refuse kept meshes whose buffers were handed away to another thread, and keep none of them", async () => {
            // Arrange
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const kept = drawHelper.keptDesignMeshes(["box-1-shape", "pin-2-shape"], options);
            const pinFaces = (kept[1]!.mesh as Inputs.OCCT.DecomposedMeshBuffersDto).faceList;
            structuredClone(kept, { transfer: [...new Set(pinFaces.flatMap(face => [face.vertexCoord.buffer, face.normalCoord.buffer, face.triIndexes.buffer, face.uvs.buffer]))] as ArrayBuffer[] });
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
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precisionShare: 0.00005 }, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ precisionShare: 0 }));
            expect(workerCall.mock.calls[1]![1]).toEqual(expect.objectContaining({ shapes: [shapeA, shapeB], precisionShare: 0.00005 }));
        });

        it("should mesh every part again when the precision changes", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precision: 0.5 }, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeA, shapeB]);
        });

        it("should draw every edge of every placement in one line, each copy moved by its placement", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Assert
            const lines = linesOf(drawn);
            expect(lines).toHaveLength(1);
            const line = lines[0]!;
            const batch = line.geometry.getAttribute("instanceBatch") as InstancedBufferAttribute;
            expect(batch.count).toBe(36);
            expect([batch.getX(0), batch.getX(12), batch.getX(24)]).toEqual([0, 1, 2]);
            expect(line.userData["paths"]).toEqual(["box0", "box1", "pin0"]);
            expect(line.userData["segmentStarts"]).toEqual([0, 12, 24]);
            const texture = line.material.uniforms["batchMatrices"]!.value as { image: { data: Float32Array } };
            expect(Array.from(texture.image.data.slice(16, 32))).toEqual(at(10));
            expect(line.frustumCulled).toBe(false);
        });

        it("should compile the edges with each segment moved by its matrix, keyed apart from plain lines and never picked", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const line = linesOf(drawn)[0]!;
            const shader = { vertexShader: new LineMaterial().vertexShader, fragmentShader: "", uniforms: {} } as Parameters<LineMaterial["onBeforeCompile"]>[0];
            const intersects: Intersection[] = [];

            // Act
            line.material.onBeforeCompile(shader, partialMock<WebGLRenderer>({}));
            line.raycast(new Raycaster(), intersects);

            // Assert
            expect(shader.vertexShader).toContain("mat4 batchMatrix = batchMatrixOf( instanceBatch );");
            expect(line.material.customProgramCacheKey()).toBe("bitbybit-batched-line");
            expect(intersects).toEqual([]);
        });

        it("should move the edges with the instances when redrawn with new matrices", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0, 30], [20]), options, group: drawn });

            // Assert
            const texture = linesOf(drawn)[0]!.material.uniforms["batchMatrices"]!.value as { image: { data: Float32Array } };
            expect(Array.from(texture.image.data.slice(16, 32))).toEqual(at(30));
        });

        it("should place each part of a build without components once, at the origin", async () => {
            // Arrange
            const partDocument: Build = { parts: [partOf("box-1", shapeA, boxAppearance)], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: partDocument, options });

            // Assert
            const batches = batchesOf(drawn);
            expect(batches.map(batch => batch.instanceCount)).toEqual([1, 1]);
            expect(matrixAt(batches[0]!, 0)).toEqual(at(0));
        });

        it("should color the edges of each placement as its part's appearance says, in one line", async () => {
            // Arrange
            const build = buildOf([0, 10], [20]);
            build.parts[0] = partOf("box-1", shapeA, { ...boxAppearance, edgeColor: "#333333", edges: [{ indexes: [0], color: "#0000ff" }] });

            // Act
            const drawn = await draw.drawAnyAsync({ entity: build, options: { ...options, edgeColour: "#00ff00" } });

            // Assert
            const line = linesOf(drawn)[0]!;
            expect(segmentColors(line, [0, 1, 12, 13, 24, 35])).toEqual(["0000ff", "333333", "0000ff", "333333", "00ff00", "00ff00"]);
            expect(line.material.vertexColors).toBe(true);
            expect(line.material.color.getHexString()).toBe("ffffff");
        });

        it("should draw the edges again when the edge contrast changes, without meshing again", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const before = linesOf(drawn)[0]!;

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, edgeContrast: 0.5 }, group: drawn });

            // Assert
            const after = linesOf(drawn)[0]!;
            expect(after).not.toBe(before);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(segmentColors(after, [0, 12])).toEqual(["808080", "ff8080"]);
        });

        it("should draw the parts' faces in the colors of their surface analysis when asked, in one batch with the analysis material and an instance per placement", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian } });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "gaussian" }));
            const batches = batchesOf(drawn);
            expect(batches).toHaveLength(1);
            const batch = batches[0]!;
            const material = batch.material as MeshPhysicalMaterial;
            expect([material.name.includes("brepAnalysisMaterial"), material.vertexColors]).toEqual([true, true]);
            expect(batch.instanceCount).toBe(3);
            expect(batch.userData["instancePaths"]).toEqual(["box0", "box1", "pin0"]);
            expect(batch.userData["geometries"].map((geometry: { part: string; faceRanges: unknown }) => [geometry.part, geometry.faceRanges])).toEqual([["box-1", BOX_FACE_RANGES], ["pin-2", BOX_FACE_RANGES]]);
            const pinStart = batch.getGeometryRangeAt(1).vertexStart;
            expect(vertexColours(batch, [0, pinStart + 20])).toEqual([BLUE, RED]);
            expect(vertexColours(batch, [20])).not.toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 15 });
        });

        it("should color the analysis between the values the options give, whatever the parts carry", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: 5 } });

            // Assert
            const batch = batchesOf(drawn)[0]!;
            const pinStart = batch.getGeometryRangeAt(1).vertexStart;
            expect(vertexColours(batch, [0, 20, pinStart])).toEqual([BLUE, RED, RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 5 });
        });

        it("should mesh every part again when the surface analysis is turned on, and draw the looks again from the meshes it kept when it is turned off", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian }, group: drawn });
            const analysed = batchesOf(drawn).map(batch => (batch.material as MeshPhysicalMaterial).vertexColors);
            const range = draw.drawHelper.surfaceAnalysisRangeOf(drawn);
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "none", isoCurvesU: 0, isoCurvesV: 0 }));
            expect(workerCall.mock.calls[1]![1]).toEqual(expect.objectContaining({ shapes: [shapeA, shapeB], surfaceAnalysis: "gaussian" }));
            expect(analysed).toEqual([true]);
            expect(batchesOf(drawn).map(colorOf)).toEqual(["ffffff", "000000", "ff0000"]);
            expect(range).toEqual({ min: 0, max: 15 });
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toBeUndefined();
        });

        it("should draw every iso curve of every placement in one line of their color when asked, each copy moved by its placement", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const isoOptions = { ...options, drawIsoCurves: true, isoCurvesColour: "#00ff00" };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: isoOptions });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0, 30], [20]), options: isoOptions, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ drawIsoCurves: true, isoCurvesU: 5, isoCurvesV: 5 }));
            const isoLine = linesOf(drawn).find(line => line.name.includes("designIsoCurves"))!;
            const batch = isoLine.geometry.getAttribute("instanceBatch") as InstancedBufferAttribute;
            expect(Array.from({ length: batch.count }, (_, segment) => batch.getX(segment))).toEqual([0, 0, 1, 1, 2, 2]);
            expect(isoLine.userData["paths"]).toEqual(["box0", "box1", "pin0"]);
            expect(segmentColors(isoLine, [0, 5])).toEqual(["00ff00", "00ff00"]);
            const texture = isoLine.material.uniforms["batchMatrices"]!.value as { image: { data: Float32Array } };
            expect(Array.from(texture.image.data.slice(16, 32))).toEqual(at(30));
            expect(batchesOf(drawn).map(each => (each.material as MeshPhysicalMaterial).polygonOffsetFactor)).toEqual([2, 2, 2]);
        });

        it("should take the iso curves away when they are turned off, and free what drew them", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawIsoCurves: true } });
            const isoLine = linesOf(drawn).find(line => line.name.includes("designIsoCurves"))!;
            const dispose = vi.spyOn(isoLine.geometry, "dispose");

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options, group: drawn });

            // Assert
            expect(isoLine.parent).toBeNull();
            expect(dispose).toHaveBeenCalled();
            expect(linesOf(drawn).map(line => line.name.includes("designIsoCurves"))).toEqual([false]);
        });

        it("should draw no faces and no edges when the options turn them off", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawFaces: false, drawEdges: false } });

            // Assert
            expect(drawn.children).toHaveLength(0);
        });
    });
});
