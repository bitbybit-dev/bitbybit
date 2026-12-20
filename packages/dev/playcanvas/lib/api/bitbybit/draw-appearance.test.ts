import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as pc from "playcanvas";
import { Tag, type KeptDesignMesh } from "@bitbybit-dev/core";
import type * as Models from "@bitbybit-dev/core/lib/api/models";
import { GeometryHelper, MathBitByBit, Vector, resolveDto } from "@bitbybit-dev/base";
import { JSCADText, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { meshBuffersOf } from "../__mocks__/mesh-buffers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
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
const BOX_FACE_RANGES = [0, 1, 2, 3, 4, 5].map(face => ({ face, start: face * 6, count: 6 }));
const BLUE = [0, 0, 1];
const RED = [1, 0, 0];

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

const meshInstancesOf = (root: pc.Entity): pc.MeshInstance[] => {
    const found: pc.MeshInstance[] = [];
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render) {
            found.push(...node.render.meshInstances);
        }
    });
    return found;
};
const surfacesOf = (root: pc.Entity): pc.MeshInstance[] => meshInstancesOf(root).filter(instance => instance.mesh!.primitive[0]!.type === pc.PRIMITIVE_TRIANGLES);
const linesOf = (root: pc.Entity): pc.MeshInstance[] => meshInstancesOf(root).filter(instance => instance.mesh!.primitive[0]!.type === pc.PRIMITIVE_LINES);
const diffuseOf = (instance: pc.MeshInstance): string => (instance.material as pc.StandardMaterial).diffuse.toString(false);
const lineColours = (line: pc.MeshInstance, vertices: readonly number[]): string[] => {
    const colours: number[] = [];
    line.mesh!.getColors(colours);
    return vertices.map(vertex => `#${colours.slice(vertex * 4, vertex * 4 + 3).map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`);
};
const instanceMatrices = (instance: pc.MeshInstance): number[][] => {
    const buffer = instance.instancingData!.vertexBuffer!;
    const locked = buffer.lock();
    const data = ArrayBuffer.isView(locked) ? new Float32Array(locked.buffer, locked.byteOffset, locked.byteLength / Float32Array.BYTES_PER_ELEMENT) : new Float32Array(locked);
    buffer.unlock();
    return Array.from({ length: instance.instancingCount }, (_, index) => Array.from(data.slice(index * 16, index * 16 + 16)));
};
const vertexColours = (instance: pc.MeshInstance, vertices: readonly number[]): number[][] => {
    const colours: number[] = [];
    instance.mesh!.getColors(colours);
    return vertices.map(vertex => colours.slice(vertex * 4, vertex * 4 + 3));
};
const isoCurvesOf = (root: pc.Entity): pc.MeshInstance[] => {
    const found: pc.MeshInstance[] = [];
    root.forEach(node => {
        if (node instanceof pc.Entity && node.render && node.name.includes("isoCurves")) {
            found.push(...node.render.meshInstances);
        }
    });
    return found;
};
const partEntitiesOf = (root: pc.Entity): (pc.Entity & { designPart?: { part: string; paths: string[] } })[] => root.children.filter((child): child is pc.Entity => child instanceof pc.Entity);

describe("drawing shapes with their appearance and design builds in PlayCanvas", () => {
    let app: pc.AppBase;
    let device: pc.NullGraphicsDevice;
    let draw: Draw;
    let drawHelper: DrawHelper;
    let workerCall: Mock;

    beforeEach(() => {
        const canvas = document.createElement("canvas");
        device = new pc.NullGraphicsDevice(canvas);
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
        drawHelper = new DrawHelper(context, new JSCADText(jscadWorkerManager), new Vector(new MathBitByBit(), new GeometryHelper()), jscadWorkerManager, new ManifoldWorkerManager(), occtWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
        workerCall = vi.fn((_method: string, inputs: { shapes: unknown[] }) => Promise.resolve(inputs.shapes.map(() => boxBuffers())));
        occtWorkerManager.genericCallToWorkerPromise = workerCall;
    });

    afterEach(() => {
        app.destroy();
    });

    describe("a shape with roles", () => {
        it("should draw a sheet metal part as its shape in the colors of the options, the worker meshing nothing but the shape", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#00ff00", drawTwoSided: false, drawEdges: false };
            const part: Models.OCCT.SheetPart<Inputs.OCCT.TopoDSShapePointer> = { shape: shapeA, roles: { end: [3] }, frames: {}, record: "{}" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: part, options });

            // Assert
            expect(surfacesOf(drawn).map(diffuseOf)).toEqual([new pc.Color().fromString("#00ff00").toString(false)]);
            expect(workerCall.mock.calls.map(call => (call[1] as { shapes: unknown[] }).shapes)).toEqual([[shapeA]]);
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

        const faceColoursOf = (drawn: pc.Entity): string[] => {
            const looked = drawn.children[0] as pc.Entity & { faceRanges?: { face: number }[][] };
            const surfaces = surfacesOf(looked);
            const byFace: string[] = [];
            looked.faceRanges!.forEach((ranges, look) => ranges.forEach(range => {
                byFace[range.face] = diffuseOf(surfaces[look]!);
            }));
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
            expect((workerCall.mock.calls[1]![1] as { shapes: unknown[] }).shapes).toEqual([lookedOf(shapeA)]);
            expect(faceColoursOf(drawn)).toEqual(["#ffffff", "#ffffff", "#9fb8d6", "#9fb8d6", "#ff4400", "#333333"]);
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
            expect(faceColoursOf(drawn)).toEqual(["#ffffff", "#ffffff", "#9fb8d6", "#9fb8d6", "#ff4400", "#ffffff"]);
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
            const containers = drawn.children.filter((child): child is pc.Entity => child instanceof pc.Entity && child.name.includes("-shapesMeshContainer-"));
            const bendLines = containers.flatMap(linesOf);
            expect(containers).toHaveLength(1);
            expect(bendLines.length).toBeGreaterThan(0);
            expect(surfacesOf(containers[0]!)).toEqual([]);
            expect([...new Set(bendLines.flatMap(line => lineColours(line, [0, 1])))]).toEqual(["#00ff00"]);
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
        const partsDrawnIn = (drawn: pc.Entity, count: number): pc.Entity[] => drawn.children.slice(0, count) as pc.Entity[];

        it("should draw a list of sheet metal parts each in its looks, asking for every part's looks at once and meshing them in one call", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({}), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect((workerCall.mock.calls[2]![1] as { shapes: unknown[] }).shapes).toEqual([lookedOf(shapeA), lookedOf(shapeC)]);
            expect(partsDrawnIn(drawn, 2).map(faceColoursOf)).toEqual([LOOKED, LOOKED]);
            expect(surfacesOf(drawn).map(diffuseOf)).not.toContain("#ff0000");
        });

        it("should draw the bend lines of every part of a list when asked, as one child of what draws them all", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ drawBendLines: true, bendLineColour: "#00ff00" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.colorByKind", "fabrication.sheetMetal.bendLines", "fabrication.sheetMetal.bendLines", "shapesToMeshBuffers", "shapesToMeshBuffers"]);
            expect((workerCall.mock.calls[5]![1] as { shapes: unknown[] }).shapes).toEqual([...linesOfPart(shapeA), ...linesOfPart(shapeC)]);
            const containers = drawn.children.filter((child): child is pc.Entity => child instanceof pc.Entity && child.name.includes("-shapesMeshContainer-"));
            expect(containers).toHaveLength(1);
            const bendLines = linesOf(containers[0]!);
            expect(bendLines.length).toBeGreaterThan(0);
            expect([...new Set(bendLines.flatMap(line => lineColours(line, [0, 1])))]).toEqual(["#00ff00"]);
        });

        it("should draw the plain shapes of a mixed list in the region color with the sheet's edges, and its sheet metal parts in their looks", async () => {
            // Arrange
            const options = { ...draw.optionsOcctSheet({ regionColour: "#eeeeee" }), drawTwoSided: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [sheetPart, shapeB, { shape: shapeC }], options });

            // Assert
            expect(methodsCalled()).toEqual(["fabrication.sheetMetal.colorByKind", "shapesToMeshBuffers"]);
            expect(workerCall.mock.calls[1]![1]).toMatchObject({ shapes: [lookedOf(shapeA), shapeB, shapeC], edgeColour: "#5f6773", edgeWidth: 1 });
            expect(partsDrawnIn(drawn, 3).map(faceColoursOf)).toEqual([
                ["#eeeeee", "#eeeeee", "#9fb8d6", "#9fb8d6", "#ff4400", "#eeeeee"],
                Array<string>(6).fill("#eeeeee"),
                Array<string>(6).fill("#eeeeee"),
            ]);
            expect(surfacesOf(drawn).map(diffuseOf)).not.toContain("#ff0000");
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
            const bendLineColours = (drawn: pc.Entity): string[] => {
                const containers = drawn.children.filter((child): child is pc.Entity => child instanceof pc.Entity && child.name.includes("-shapesMeshContainer-"));
                return [...new Set(containers.flatMap(linesOf).flatMap(line => lineColours(line, [0, 1])))];
            };

            // Act
            const single = await draw.drawAnyAsync({ entity: sheetPart, options });
            const list = await draw.drawAnyAsync({ entity: [sheetPart, { ...sheetPart, shape: shapeC }], options });

            // Assert
            expect(bendLineColours(single)).toEqual(["#ff6a00"]);
            expect(bendLineColours(list)).toEqual(["#ff6a00"]);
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
        it("should draw one entity with a mesh instance and a material per look", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const surfaces = surfacesOf(drawn);
            expect(surfaces.map(diffuseOf)).toEqual(["#ffffff", "#000000"]);
            expect(surfaces.map(surface => surface.mesh!.primitive[0]!.count)).toEqual([24, 12]);
            expect(surfaces.map(surface => [(surface.material as pc.StandardMaterial).useMetalness, (surface.material as pc.StandardMaterial).metalness])).toEqual([[true, 0], [true, 1]]);
            expect((surfaces[0]!.material as pc.StandardMaterial).gloss).toBeCloseTo(0.6);
            expect(drawn.parent).toBe(app.root);
        });

        it("should record where the triangles of each face sit in each look's mesh", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            const looked = drawn.children[0] as pc.Entity & { faceRanges?: unknown };
            expect(looked.faceRanges).toEqual([
                [{ face: 2, start: 0, count: 6 }, { face: 3, start: 6, count: 6 }, { face: 4, start: 12, count: 6 }, { face: 5, start: 18, count: 6 }],
                [{ face: 0, start: 0, count: 6 }, { face: 1, start: 6, count: 6 }],
            ]);
        });

        it("should make a look glow in its emissive color at its strength", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", emissive: "#3cf2ff", emissiveStrength: 2.6, faces: [] } }, options });

            // Assert
            const material = surfacesOf(drawn)[0]!.material as pc.StandardMaterial;
            expect([material.emissive.toString(false), material.emissiveIntensity]).toEqual(["#3cf2ff", 2.6]);
        });

        it("should keep the plain faces' finish for a look without its own and make a see-through look blend", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceOpacity: 0.5, drawTwoSided: false, drawEdges: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", opacity: 0.5, faces: [] } }, options });

            // Assert
            const material = surfacesOf(drawn)[0]!.material as pc.StandardMaterial;
            expect([material.useMetalness, material.gloss, material.opacity, material.blendType, material.depthWrite]).toEqual([false, 0.2, 0.25, pc.BLEND_NORMAL, false]);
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

        it("should mark the line colors as gamma colors, as the hex colors they come from are", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawFaces: false };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA }, options });

            // Assert
            const material = linesOf(drawn)[0]!.material as pc.StandardMaterial;
            expect([Reflect.get(material, "vertexColorGamma"), material.emissiveVertexColor, material.useLighting]).toEqual([true, true, false]);
        });

        it("should give edges no appearance colors the shape's color moved by the edge contrast", async () => {
            // Arrange
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawFaces: false, edgeColour: "#00ff00", edgeContrast: 0.4 };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: { color: "#ffffff", faces: [] } }, options });

            // Assert
            expect(lineColours(linesOf(drawn)[0]!, [0, 23])).toEqual(["#999999", "#999999"]);
        });

        it("should draw a shape with its appearance in the colors of its surface analysis and with its iso curves when the options ask, its faces pushed behind the lines", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false, drawIsoCurves: true, isoCurvesColour: "#00ff00", surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: { shape: shapeA, appearance: boxAppearance }, options });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "gaussian", isoCurvesU: 5, isoCurvesV: 5 }));
            const surfaces = surfacesOf(drawn);
            expect(surfaces).toHaveLength(1);
            const material = surfaces[0]!.material as pc.StandardMaterial;
            expect([material.diffuseVertexColor, material.depthBias, material.slopeDepthBias]).toEqual([true, 2, 2]);
            expect(vertexColours(surfaces[0]!, [0, 20])).toEqual([BLUE, RED]);
            expect((drawn.children[0] as pc.Entity & { faceRanges?: unknown }).faceRanges).toEqual([BOX_FACE_RANGES]);
            const isoCurves = isoCurvesOf(drawn);
            expect(isoCurves).toHaveLength(1);
            expect(lineColours(isoCurves[0]!, [0, 3])).toEqual(["#00ff00", "#00ff00"]);
        });

        it("should color a list of shapes with their appearance by one analysis range across them all", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), drawTwoSided: false, drawEdges: false, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.mean };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: [{ shape: shapeA, appearance: boxAppearance }, { shape: shapeB, appearance: boxAppearance }], options });

            // Assert
            const [first, second] = drawn.children.map(child => surfacesOf(child as pc.Entity)[0]!);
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
            const before = app.root.children.length;

            // Act
            const first = draw.drawAnyAsync({ entity: tenCoordinates() });
            const second = draw.drawAnyAsync({ entity: tenCoordinates() });

            // Assert
            await expect(first).rejects.toThrow("Face 3 cannot be drawn: it holds 10 position values and 6 indexes; both must be whole points and triangles, three values each.");
            await expect(second).rejects.toThrow("Face 3 cannot be drawn");
            expect(app.root.children).toHaveLength(before);
        });

        it("should refuse a list of meshes before drawing any of them", async () => {
            // Arrange
            const before = app.root.children.length;

            // Act
            const drawing = draw.drawAnyAsync({ entity: [boxMesh(), tenCoordinates()] });

            // Assert
            await expect(drawing).rejects.toThrow("Face 3 cannot be drawn");
            expect(app.root.children).toHaveLength(before);
        });
    });

    describe("the color groups of an assembly document", () => {
        it("should color the faces of each group in one entity", async () => {
            // Arrange
            const mesh = { ...boxMesh(), colorGroups: { "#00ff00ff": [0, 1], "#0000ff80": [2] } };
            const options = resolveDto(Inputs.Draw.DrawOcctShapeOptions, { faceColour: "#ff0000", drawEdges: false, drawTwoSided: false }) as Resolved.Draw.DrawOcctShapeOptions;

            // Act
            const drawn = await drawHelper.handleDecomposedMesh(options, mesh, options);

            // Assert
            const surfaces = surfacesOf(drawn);
            expect(surfaces.map(diffuseOf)).toEqual(["#ff0000", "#00ff00", "#0000ff"]);
            expect((surfaces[2]!.material as pc.StandardMaterial).opacity).toBeCloseTo(128 / 255);
            expect(surfaces.map(surface => surface.mesh!.primitive[0]!.count)).toEqual([18, 12, 6]);
        });
    });

    describe("a design build", () => {
        const options = { ...new Inputs.Draw.DrawOcctShapeOptions(), faceColour: "#ff0000", precision: 0.1 };

        it("should mesh each part once and draw an entity per part, a hardware instance per placement", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1].shapes).toEqual([shapeA, shapeB]);
            const [box, pin] = partEntitiesOf(drawn);
            expect(box!.designPart).toEqual({ part: "box-1", paths: ["box0", "box1"] });
            expect(surfacesOf(box!).map(diffuseOf)).toEqual(["#ffffff", "#000000"]);
            expect(surfacesOf(pin!).map(diffuseOf)).toEqual(["#ff0000"]);
            expect(meshInstancesOf(box!).map(instance => instance.instancingCount)).toEqual([2, 2, 2]);
            expect(meshInstancesOf(pin!).map(instance => instance.instancingCount)).toEqual([1, 1]);
            expect(instanceMatrices(surfacesOf(box!)[0]!)[1]).toEqual(at(10));
            expect(instanceMatrices(linesOf(pin!)[0]!)[0]).toEqual(at(20));
            expect(surfacesOf(box!)[0]!.instancingData!.vertexBuffer).toBe(linesOf(box!)[0]!.instancingData!.vertexBuffer);
        });

        it("should only move the instances when redrawn with the same parts at the same paths, leaving each part's label as it was", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });
            const parts = partEntitiesOf(drawn);
            const labels = parts.map(part => part.designPart);

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([5, 15], [25]), options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(partEntitiesOf(redrawn)).toEqual(parts);
            expect(partEntitiesOf(redrawn).every((part, index) => part.designPart === labels[index])).toBe(true);
            expect(instanceMatrices(surfacesOf(parts[0]!)[0]!)[1]).toEqual(at(15));
            expect(instanceMatrices(linesOf(parts[1]!)[0]!)[0]).toEqual(at(25));
        });

        it("should keep and place again what it drew for the parts that stay, and mesh and draw only a new part", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = partEntitiesOf(drawn);
            const lookMaterial = surfacesOf(box!)[0]!.material;
            const pinBuffer = surfacesOf(pin!)[0]!.instancingData!.vertexBuffer;

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20], { id: "nut-3", shape: shapeC }), options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            const after = partEntitiesOf(redrawn);
            expect([after[0] === box, after[1] === pin]).toEqual([true, true]);
            expect(after.map(part => part.designPart!.part)).toEqual(["box-1", "pin-2", "nut-3"]);
            expect(box!.designPart).toEqual({ part: "box-1", paths: ["box0", "box1"] });
            expect(meshInstancesOf(box!).map(instance => instance.instancingCount)).toEqual([2, 2, 2]);
            expect(instanceMatrices(surfacesOf(box!)[0]!)[1]).toEqual(at(10));
            expect(surfacesOf(box!)[0]!.instancingData!.vertexBuffer).toBe(linesOf(box!)[0]!.instancingData!.vertexBuffer);
            expect(surfacesOf(pin!)[0]!.instancingData!.vertexBuffer).toBe(pinBuffer);
            expect(surfacesOf(box!)[0]!.material).toBe(lookMaterial);
        });

        it("should destroy what it drew for a part that is no longer placed", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = partEntitiesOf(drawn);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], []), options, group: drawn });

            // Assert
            expect(partEntitiesOf(drawn)).toHaveLength(1);
            expect(partEntitiesOf(drawn)[0]).toBe(box);
            expect(pin!.parent).toBeNull();
        });

        it("should free every GPU buffer of a build when the caller destroys it", async () => {
            // Arrange
            const buffersBefore = device.buffers.size;
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options });

            // Act
            drawn.destroy();

            // Assert
            expect(device.buffers.size).toBe(buffersBefore);
        });

        it("should free the GPU buffer a redraw gave a part placed more often when the caller destroys the build", async () => {
            // Arrange
            const buffersBefore = device.buffers.size;
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            await draw.drawAnyAsync({ entity: buildOf([0, 10, 30], [20]), options, group: drawn });

            // Act
            drawn.destroy();

            // Assert
            expect(device.buffers.size).toBe(buffersBefore);
        });

        it("should hold as many GPU buffers after a part is dropped and placed again as after the build was drawn once", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const buffersOnce = device.buffers.size;

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], []), options, group: drawn });
            await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options, group: drawn });

            // Assert
            expect(device.buffers.size).toBe(buffersOnce);
        });

        it("should mesh and draw again only a part whose shape changed under the same id", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = partEntitiesOf(drawn);
            const edited = buildOf([0], [20]);
            edited.parts[1] = partOf("pin-2", shapeC, undefined, "pin-2-edited");

            // Act
            const redrawn = await draw.drawAnyAsync({ entity: edited, options, group: drawn });

            // Assert
            expect(redrawn).toBe(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            const after = partEntitiesOf(redrawn);
            expect([after.includes(box!), after.includes(pin!), pin!.parent]).toEqual([true, false, null]);
            expect(after.map(part => part.designPart!.part)).toEqual(["box-1", "pin-2"]);
        });

        it("should draw again a part whose appearance changed without meshing it again, and every part when the options change", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [box, pin] = partEntitiesOf(drawn);
            const restyled = buildOf([0], [20]);
            restyled.parts[1] = partOf("pin-2", shapeB, { color: "#00ff00", faces: [] });

            // Act
            await draw.drawAnyAsync({ entity: restyled, options, group: drawn });
            const afterLook = partEntitiesOf(drawn);
            const restyledColours = surfacesOf(afterLook[1]!).map(diffuseOf);
            await draw.drawAnyAsync({ entity: restyled, options: { ...options, faceColour: "#0000ff" }, group: drawn });

            // Assert
            expect([afterLook.includes(box!), afterLook.includes(pin!)]).toEqual([true, false]);
            expect(restyledColours).toEqual(["#00ff00"]);
            expect(partEntitiesOf(drawn).some(part => afterLook.includes(part))).toBe(false);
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
            expect(partEntitiesOf(drawn)).toHaveLength(2);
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

        it("should mesh and draw every part again when the precision changes", async () => {
            // Arrange
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const before = partEntitiesOf(drawn);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, precision: 0.5 }, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeA, shapeB]);
            expect(partEntitiesOf(drawn).some(part => before.includes(part))).toBe(false);
        });

        it("should color the edges of each part as its appearance says, and draw them again when the edge contrast changes", async () => {
            // Arrange
            const build = buildOf([0, 10], [20]);
            build.parts[0] = partOf("box-1", shapeA, { ...boxAppearance, edgeColor: "#333333", edges: [{ indexes: [0], color: "#0000ff" }] });
            const drawn = await draw.drawAnyAsync({ entity: build, options: { ...options, edgeColour: "#00ff00" } });
            const [boxLine, pinLine] = linesOf(drawn);
            const coloured = [lineColours(boxLine!, [0, 2]), lineColours(pinLine!, [0])];

            // Act
            await draw.drawAnyAsync({ entity: build, options: { ...options, edgeColour: "#00ff00", edgeContrast: 0.5 }, group: drawn });

            // Assert
            expect(coloured).toEqual([["#0000ff", "#333333"], ["#00ff00"]]);
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(linesOf(drawn)).not.toContain(boxLine);
            expect(lineColours(linesOf(drawn)[1]!, [0])).toEqual(["#ff8080"]);
        });

        it("should place each part of a build without components once, at the origin", async () => {
            // Arrange
            const partDocument: Build = { parts: [partOf("box-1", shapeA, boxAppearance)], report: [], issues: [], parameters: {}, units: { length: "mm", angle: "deg" }, up: "y" };

            // Act
            const drawn = await draw.drawAnyAsync({ entity: partDocument, options });

            // Assert
            const surface = surfacesOf(drawn)[0]!;
            expect(surface.instancingCount).toBe(1);
            expect(instanceMatrices(surface)[0]).toEqual(at(0));
        });

        it("should draw each part's faces in the colors of its surface analysis when asked, one mesh instance in the analysis material, a hardware instance per placement", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian } });

            // Assert
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "gaussian" }));
            const [box, pin] = partEntitiesOf(drawn);
            const [boxSurface, pinSurface] = [surfacesOf(box!), surfacesOf(pin!)];
            expect([boxSurface.length, pinSurface.length]).toEqual([1, 1]);
            expect((boxSurface[0]!.material as pc.StandardMaterial).diffuseVertexColor).toBe(true);
            expect(pinSurface[0]!.material).toBe(boxSurface[0]!.material);
            expect([boxSurface[0]!.instancingCount, pinSurface[0]!.instancingCount]).toEqual([2, 1]);
            expect(boxSurface[0]!.instancingData!.vertexBuffer).toBe(linesOf(box!)[0]!.instancingData!.vertexBuffer);
            expect(vertexColours(boxSurface[0]!, [0])).toEqual([BLUE]);
            expect(vertexColours(pinSurface[0]!, [20])).toEqual([RED]);
            expect(vertexColours(boxSurface[0]!, [20])).not.toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 15 });
        });

        it("should color the analysis between the values the options give, whatever the parts carry", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);

            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: 5 } });

            // Assert
            const [box, pin] = partEntitiesOf(drawn);
            expect(vertexColours(surfacesOf(box!)[0]!, [0, 20])).toEqual([BLUE, RED]);
            expect(vertexColours(surfacesOf(pin!)[0]!, [0])).toEqual([RED]);
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: 0, max: 5 });
        });

        it("should mesh and draw every part again when the surface analysis is turned on, and draw the looks again from the meshes it kept when it is turned off", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options });
            const [plainBox] = partEntitiesOf(drawn);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian }, group: drawn });
            const analysed = partEntitiesOf(drawn).map(part => (surfacesOf(part)[0]!.material as pc.StandardMaterial).diffuseVertexColor);
            const range = draw.drawHelper.surfaceAnalysisRangeOf(drawn);
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ surfaceAnalysis: "none", isoCurvesU: 0, isoCurvesV: 0 }));
            expect(workerCall.mock.calls[1]![1]).toEqual(expect.objectContaining({ shapes: [shapeA, shapeB], surfaceAnalysis: "gaussian" }));
            expect(plainBox!.parent).toBeNull();
            expect(analysed).toEqual([true, true]);
            expect(surfacesOf(partEntitiesOf(drawn)[0]!).map(diffuseOf)).toEqual(["#ffffff", "#000000"]);
            expect(range).toEqual({ min: 0, max: 15 });
            expect(draw.drawHelper.surfaceAnalysisRangeOf(drawn)).toBeUndefined();
        });

        it("should draw again the parts it kept when a new part moves the range of the surface analysis", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const analysed = { ...options, surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: analysed });
            const [box] = partEntitiesOf(drawn);
            const before = vertexColours(surfacesOf(box!)[0]!, [20]);

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20], { id: "nut-3", shape: shapeC }), options: analysed, group: drawn });

            // Assert
            const [redrawnBox] = partEntitiesOf(drawn);
            expect(workerCall).toHaveBeenCalledTimes(2);
            expect(workerCall.mock.calls[1]![1].shapes).toEqual([shapeC]);
            expect(box!.parent).toBeNull();
            expect(vertexColours(surfacesOf(redrawnBox!)[0]!, [20])).not.toEqual(before);
        });

        it("should draw each part's iso curves when asked, in their color, on the part's hardware instances as they move", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const isoOptions = { ...options, drawIsoCurves: true, isoCurvesColour: "#00ff00" };
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0, 10], [20]), options: isoOptions });

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0, 30], [20]), options: isoOptions, group: drawn });

            // Assert
            expect(workerCall).toHaveBeenCalledTimes(1);
            expect(workerCall.mock.calls[0]![1]).toEqual(expect.objectContaining({ drawIsoCurves: true, isoCurvesU: 5, isoCurvesV: 5 }));
            const [box] = partEntitiesOf(drawn);
            const [isoCurves] = isoCurvesOf(box!);
            expect(isoCurves!.instancingCount).toBe(2);
            expect(isoCurves!.instancingData!.vertexBuffer).toBe(surfacesOf(box!)[0]!.instancingData!.vertexBuffer);
            expect(instanceMatrices(isoCurves!)[1]).toEqual(at(30));
            expect(lineColours(isoCurves!, [0])).toEqual(["#00ff00"]);
        });

        it("should free the line material of the iso curves of a part it draws again", async () => {
            // Arrange
            workerCall.mockImplementation(meshedAsAsked);
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawIsoCurves: true } });
            const [isoCurves] = isoCurvesOf(partEntitiesOf(drawn)[0]!);
            const destroy = vi.spyOn(isoCurves!.material!, "destroy");

            // Act
            await draw.drawAnyAsync({ entity: buildOf([0], [20]), options, group: drawn });

            // Assert
            expect(destroy).toHaveBeenCalled();
            expect(isoCurvesOf(drawn)).toHaveLength(0);
        });

        it("should draw no faces and no edges when the options turn them off", async () => {
            // Act
            const drawn = await draw.drawAnyAsync({ entity: buildOf([0], [20]), options: { ...options, drawFaces: false, drawEdges: false } });

            // Assert
            expect(meshInstancesOf(drawn)).toHaveLength(0);
        });
    });
});
