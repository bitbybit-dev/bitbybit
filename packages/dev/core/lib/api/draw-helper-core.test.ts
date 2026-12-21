import { describe, expect, it, vi, afterEach } from "vitest";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { DrawHelperCore, type SurfaceAnalysisMesh } from "./draw-helper-core";
import type { ManifoldMeshAttributes, ManifoldVertexData, MeshPart } from "./draw-helper-types";
import type { WithDecals } from "./decal-text-types";
import * as Inputs from "./inputs";

class ColourReader extends DrawHelperCore {
    readColour(colour: number[] | string | undefined, fallback: string): string {
        return this.normalizeColor(colour, fallback);
    }
}

const reader = (): ColourReader =>
    new ColourReader(new Vector(new MathBitByBit(), new GeometryHelper()));

class AnalysisPainter extends DrawHelperCore {
    paint(mesh: SurfaceAnalysisMesh, fallback: string, min?: number, max?: number, components: 3 | 4 = 3): number[][] | undefined {
        return this.surfaceAnalysisColors(mesh, fallback, min, max, components);
    }
}

class ManifoldShader extends DrawHelperCore {
    sharpAngle(computeNormals: boolean, minSharpAngle: number): number {
        return this.manifoldSharpAngle({ computeNormals, minSharpAngle });
    }

    attributes(numProp: number, vertProperties: number[], triVerts: number[], minSharpAngle = 40): ManifoldMeshAttributes {
        return this.manifoldMeshAttributes({ numProp, vertProperties: new Float32Array(vertProperties), triVerts: new Uint32Array(triVerts) }, minSharpAngle);
    }
}

class IndexedAdapter extends DrawHelperCore {
    vertexData(mesh: Inputs.Base.IndexedMesh, name?: string): ManifoldVertexData {
        return this.indexedMeshVertexData(mesh, name);
    }
}

const adapter = (): IndexedAdapter =>
    new IndexedAdapter(new Vector(new MathBitByBit(), new GeometryHelper()));

class PartSorter extends DrawHelperCore {
    drawable(parts: readonly MeshPart[]): MeshPart[] {
        return this.drawableMeshParts(parts);
    }
}

class DecalLetterer extends DrawHelperCore {
    lettered(item: WithDecals): Promise<WithDecals> {
        return this.decalTexts.withTextImages(item);
    }
}

const sorter = (): PartSorter =>
    new PartSorter(new Vector(new MathBitByBit(), new GeometryHelper()));

const shader = (): ManifoldShader =>
    new ManifoldShader(new Vector(new MathBitByBit(), new GeometryHelper()));

const painter = (): AnalysisPainter =>
    new AnalysisPainter(new Vector(new MathBitByBit(), new GeometryHelper()));

const face = (analysisValues?: number[], vertices = analysisValues?.length ?? 1): { vertexCoord: number[]; analysisValues?: number[] } =>
    analysisValues === undefined
        ? { vertexCoord: new Array<number>(vertices * 3).fill(0) }
        : { vertexCoord: new Array<number>(vertices * 3).fill(0), analysisValues };

const triples = (colors: number[]): number[][] => colors.reduce<number[][]>((all, value, index) => index % 3 === 0 ? [...all, [value]] : [...all.slice(0, -1), [...all[all.length - 1]!, value]], []);

const loose = <T>(value: unknown): T => value as T;

const BLUE = [0, 0, 1];
const CYAN = [0, 1, 1];
const GREEN = [0, 1, 0];
const YELLOW = [1, 1, 0];
const RED = [1, 0, 0];
const MAGENTA = [1, 0, 1];

describe("DrawHelperCore colour normalization", () => {

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("should read a normalized triple as the hex the engines take", () => {
        // Act
        const hex = reader().readColour([1, 0, 0], "#000000");

        // Assert
        expect(hex).toBe("#ff0000");
    });

    it("should fall back when the array is too short to be a colour", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // Act
        const hex = reader().readColour([1, 0], "#123456");

        // Assert
        expect(hex).toBe("#123456");
        expect(warn).toHaveBeenCalledOnce();
    });

    it("should say so when handed byte values rather than normalized ones", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // Act
        const hex = reader().readColour([255, 128, 0], "#000000");

        // Assert
        expect(warn.mock.calls[0]![0]).toContain("normalized to 0-1");
        expect(hex).toBe("#ffff00");
    });

    it("should clamp rather than emit a hex string of the wrong length", () => {
        // Arrange
        vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // Act
        const tooHigh = reader().readColour([2, 1, 1], "#000000");
        const belowZero = reader().readColour([-1, 0, 0], "#000000");

        // Assert
        expect(tooHigh).toBe("#ffffff");
        expect(belowZero).toBe("#000000");
        expect(tooHigh).toHaveLength(7);
        expect(belowZero).toHaveLength(7);
    });

    it("should take a hex string unchanged", () => {
        // Act & Assert
        expect(reader().readColour("#00ff00", "#000000")).toBe("#00ff00");
    });
});

describe("DrawHelperCore surface analysis colors", () => {

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("should color the lowest value blue, the highest red, and cyan, green and yellow evenly between", () => {
        // Act
        const colors = painter().paint({ faceList: [face([0, 1, 2, 3, 4])] }, "#ff00ff");

        // Assert
        expect(triples(colors![0]!)).toEqual([BLUE, CYAN, GREEN, YELLOW, RED]);
    });

    it("should give a value between two stops its color in linear light", () => {
        // Arrange
        const halfway = Math.pow((0.5 + 0.055) / 1.055, 2.4);

        // Act
        const colors = painter().paint({ faceList: [face([0, 0.5, 4])] }, "#ff00ff");

        // Assert
        expect(colors![0]!.slice(3, 6).map(channel => Number(channel.toFixed(12)))).toEqual([0, Number(halfway.toFixed(12)), 1]);
    });

    it("should clamp values past the range it is given, infinite ones included", () => {
        // Act
        const colors = painter().paint({ faceList: [face([-5, 15, Infinity, -Infinity, 5])] }, "#ff00ff", 0, 10);

        // Assert
        expect(triples(colors![0]!)).toEqual([BLUE, RED, RED, BLUE, GREEN]);
    });

    it("should keep the fallback color, in linear light, for NaN, for a value that is not a number and for a face without values", () => {
        // Arrange
        const grey = Math.pow((128 / 255 + 0.055) / 1.055, 2.4);

        // Act
        const colors = painter().paint({ faceList: [face([0, NaN, 4, loose<number>(null)]), face(undefined, 2)] }, "#ff00ff");
        const greyed = painter().paint({ faceList: [face([NaN, 3])] }, "#808080");

        // Assert
        expect(colors!.map(triples)).toEqual([[BLUE, MAGENTA, RED, MAGENTA], [MAGENTA, MAGENTA]]);
        expect(greyed![0]!.slice(0, 3).map(channel => Number(channel.toFixed(12)))).toEqual([grey, grey, grey].map(channel => Number(channel.toFixed(12))));
    });

    it("should take the lowest and highest finite values of every face when no range is given", () => {
        // Act
        const colors = painter().paint({ faceList: [face([2, NaN]), face([6, Infinity, 4])] }, "#ff00ff");

        // Assert
        expect(colors!.map(triples)).toEqual([[BLUE, MAGENTA], [RED, RED, GREEN]]);
    });

    it("should fill in only the end of the range that is left out", () => {
        // Act
        const colors = painter().paint({ faceList: [face([0, 5, 10])] }, "#ff00ff", undefined, 20);

        // Assert
        expect(triples(colors![0]!)).toEqual([BLUE, CYAN, GREEN]);
    });

    it("should color values that are all the same green, and any other value by the side it lies on", () => {
        // Act
        const same = painter().paint({ faceList: [face([3, 3, 3])] }, "#ff00ff");
        const around = painter().paint({ faceList: [face([1, 2, 3])] }, "#ff00ff", 2, 2);

        // Assert
        expect(triples(same![0]!)).toEqual([GREEN, GREEN, GREEN]);
        expect(triples(around![0]!)).toEqual([BLUE, GREEN, RED]);
    });

    it("should run the ramp backwards when the value drawn blue is above the one drawn red", () => {
        // Act
        const colors = painter().paint({ faceList: [face([10, 5, 0])] }, "#ff00ff", 10, 0);

        // Assert
        expect(triples(colors![0]!)).toEqual([BLUE, GREEN, RED]);
    });

    it("should color a mesh of infinite values only at the ends of the ramp", () => {
        // Act
        const colors = painter().paint({ faceList: [face([Infinity, -Infinity])] }, "#ff00ff");

        // Assert
        expect(triples(colors![0]!)).toEqual([RED, BLUE]);
    });

    it("should add an alpha of 1 to every vertex when asked for four numbers each", () => {
        // Act
        const colors = painter().paint({ faceList: [face([0, 4])] }, "#ff00ff", undefined, undefined, 4);

        // Assert
        expect(colors).toEqual([[0, 0, 1, 1, 1, 0, 0, 1]]);
    });

    it("should give each face as many colors as it has vertices, however many values it carries", () => {
        // Act
        const colors = painter().paint({ faceList: [face([0, 1], 3), face([0, 1, 2], 2)] }, "#ff00ff");

        // Assert
        expect(colors!.map(each => each.length)).toEqual([9, 6]);
        expect(triples(colors![0]!)[2]).toEqual(MAGENTA);
    });

    it("should give nothing when no face carries values, so the faces keep their plain color", () => {
        // Act
        const plain = painter().paint({ faceList: [face(undefined, 3)] }, "#ff00ff");
        const empty = painter().paint({}, "#ff00ff");

        // Assert
        expect(plain).toBeUndefined();
        expect(empty).toBeUndefined();
    });

    it("should fall back to the default face color when the fallback is not a hex color", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // Act
        const colors = painter().paint({ faceList: [face([NaN])] }, "not a colour");

        // Assert
        expect(colors).toEqual([RED]);
        expect(warn).toHaveBeenCalledOnce();
    });

    it("should set the range of a list of meshes from the values of all of them", () => {
        // Arrange
        const options: { faceColour: string; analysisMin?: number; analysisMax?: number } = { faceColour: "#ff0000" };
        const meshes = [{ faceList: [face([3, NaN])] }, { faceList: [face([-2, Infinity])] }, {}];

        // Act
        const pooled = painter().withSurfaceAnalysisRange(options, meshes);

        // Assert
        expect(pooled).toEqual({ faceColour: "#ff0000", analysisMin: -2, analysisMax: 3 });
        expect(options).toEqual({ faceColour: "#ff0000" });
    });

    it("should keep the ends of the range that are given as finite numbers", () => {
        // Act
        const pooled = painter().withSurfaceAnalysisRange({ analysisMin: 0, analysisMax: NaN }, [{ faceList: [face([3, 7])] }]);

        // Assert
        expect(pooled).toEqual({ analysisMin: 0, analysisMax: 7 });
    });

    it("should hand the options back as they are when no mesh carries a finite value", () => {
        // Arrange
        const options = { analysisMax: 1 };

        // Act
        const pooled = painter().withSurfaceAnalysisRange(options, [{ faceList: [face([NaN]), face(undefined, 2)] }]);

        // Assert
        expect(pooled).toBe(options);
    });

    it("should give back the range a drawn result was colored over, and hand the result back", () => {
        // Arrange
        const helper = painter();
        const drawn = {};

        // Act
        const kept = helper.keepSurfaceAnalysisRange(drawn, { surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.mean, analysisMin: -0.5, analysisMax: 2 });

        // Assert
        expect(kept).toBe(drawn);
        expect(helper.surfaceAnalysisRangeOf(drawn)).toEqual({ min: -0.5, max: 2 });
        expect(helper.surfaceAnalysisRangeOf({})).toBeUndefined();
    });

    it("should forget the range when the same result is drawn again without an analysis or without a finite end", () => {
        // Arrange
        const helper = painter();
        const plain = {};
        const unbounded = {};
        helper.keepSurfaceAnalysisRange(plain, { surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: 1 });
        helper.keepSurfaceAnalysisRange(unbounded, { surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: 1 });

        // Act
        helper.keepSurfaceAnalysisRange(plain, { surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.none, analysisMin: 0, analysisMax: 1 });
        helper.keepSurfaceAnalysisRange(unbounded, { surfaceAnalysis: Inputs.OCCT.surfaceAnalysisEnum.gaussian, analysisMin: 0, analysisMax: Infinity });

        // Assert
        expect(helper.surfaceAnalysisRangeOf(plain)).toBeUndefined();
        expect(helper.surfaceAnalysisRangeOf(unbounded)).toBeUndefined();
    });

    it("should keep no range for options that name no analysis", () => {
        // Arrange
        const helper = painter();
        const drawn = {};

        // Act
        helper.keepSurfaceAnalysisRange(drawn, { analysisMin: 0, analysisMax: 1 });

        // Assert
        expect(helper.surfaceAnalysisRangeOf(drawn)).toBeUndefined();
    });
});

describe("DrawHelperCore Manifold shading", () => {
    it("should ask for the sharp angle when normals are computed, and 0 for flat faces when they are not", () => {
        // Act
        const angles = [shader().sharpAngle(true, 40), shader().sharpAngle(false, 40), shader().sharpAngle(true, 25)];

        // Assert
        expect(angles).toEqual([40, 0, 25]);
    });

    it("should use the normals the worker put after the positions, and the triangles as they are", () => {
        // Act
        const mesh = shader().attributes(6, [0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2]);

        // Assert
        expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        expect(Array.from(mesh.normals)).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]);
        expect(Array.from(mesh.indices)).toEqual([0, 1, 2]);
    });

    it("should read the texture coordinates a mesh carries after its normals", () => {
        // Act
        const mesh = shader().attributes(9, [0, 0, 0, 0, 0, 1, 0.5, 0.25, 7, 1, 0, 0, 0, 0, 1, 1.5, 0.25, 7, 0, 1, 0, 0, 0, 1, 0.5, 1.25, 7], [0, 1, 2]);

        // Assert
        expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        expect(Array.from(mesh.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
        expect(Array.from(mesh.uvs ?? [])).toEqual([0.5, 0.25, 1.5, 0.25, 0.5, 1.25]);
    });

    it("should give no texture coordinates to a mesh that carries only positions and normals", () => {
        // Act
        const mesh = shader().attributes(7, [0, 0, 0, 0, 0, 1, 9, 1, 0, 0, 0, 0, 1, 9, 0, 1, 0, 0, 0, 1, 9], [0, 1, 2]);

        // Assert
        expect(mesh.uvs).toBeUndefined();
    });

    it("should compute the normals by the same rule when an older worker sends none, keeping a cube's edges sharp", () => {
        // Arrange
        const corners = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
        const triangles = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];

        // Act
        const mesh = shader().attributes(3, corners, triangles);

        // Assert
        expect(mesh.positions.length / 3).toBe(24);
        expect(mesh.indices).toHaveLength(36);
    });

    it("should take only the positions of a vertex that carries other values, and compute its normals", () => {
        // Act
        const mesh = shader().attributes(4, [0, 0, 0, 9, 1, 0, 0, 9, 0, 1, 0, 9], [0, 1, 2]);

        // Assert
        expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        expect(Array.from(mesh.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    });

    it("should read a mesh that names no property count as positions only", () => {
        // Act
        const mesh = shader().attributes(0, [0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]);

        // Assert
        expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    });
});

describe("DrawHelperCore indexed meshes", () => {
    it("should hand an indexed mesh without normals over as positions only, three numbers per vertex", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };

        // Act
        const data = adapter().vertexData(mesh);

        // Assert
        expect(data.numProp).toBe(3);
        expect(data.vertProperties).toBeInstanceOf(Float32Array);
        expect(Array.from(data.vertProperties)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        expect(data.triVerts).toBeInstanceOf(Uint32Array);
        expect(Array.from(data.triVerts)).toEqual([0, 1, 2]);
    });

    it("should put each vertex's normal after its position when the mesh has normals, six numbers per vertex", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 1, 0, 1, 0, 0] };

        // Act
        const data = adapter().vertexData(mesh);

        // Assert
        expect(data.numProp).toBe(6);
        expect(Array.from(data.vertProperties)).toEqual([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0]);
        expect(Array.from(data.triVerts)).toEqual([0, 1, 2]);
    });

    it("should keep the mesh's normals and winding when they are read back as a Manifold mesh is", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] };
        const probe = new (class extends IndexedAdapter {
            readBack(): ManifoldMeshAttributes {
                return this.manifoldMeshAttributes(this.vertexData(mesh), 40);
            }
        })(new Vector(new MathBitByBit(), new GeometryHelper()));

        // Act
        const attributes = probe.readBack();

        // Assert
        expect(Array.from(attributes.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        expect(Array.from(attributes.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
        expect(Array.from(attributes.indices)).toEqual([0, 1, 2]);
    });

    it("should leave the caller's lists as they were, and hand out lists of its own", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
        const before = structuredClone(mesh);

        // Act
        const data = adapter().vertexData(mesh);
        data.vertProperties[0] = 9;
        data.triVerts[0] = 2;

        // Assert
        expect(mesh).toEqual(before);
    });

    it("should refuse a mesh that cannot be drawn before handing anything out, naming it as asked", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 3] };

        // Act
        const adapt = (): ManifoldVertexData => adapter().vertexData(mesh, "Indexed mesh 1");

        // Assert
        expect(adapt).toThrow("Indexed mesh 1 cannot be drawn: a triangle points at point 3 of its 3 points");
    });

    it("should refuse normals that do not give one direction per point", () => {
        // Arrange
        const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1] };

        // Act
        const adapt = (): ManifoldVertexData => adapter().vertexData(mesh);

        // Assert
        expect(adapt).toThrow("The indexed mesh cannot be drawn: it holds 6 normal values for 9 position values");
    });
});

describe("DrawHelperCore parts of a surface to draw", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("should leave out a missing part and a part without positions or indexes, with one warning", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const whole: MeshPart = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
        const parts = loose<MeshPart[]>([whole, null, { positions: null, indices: [0, 1, 2] }, { positions: [0, 0, 0], indices: undefined }, undefined]);

        // Act
        const drawable = sorter().drawable(parts);

        // Assert
        expect(drawable).toEqual([whole]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith("Skipping corrupted mesh item");
    });

    it("should keep every part without a warning when all of them can be drawn", () => {
        // Arrange
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const parts: MeshPart[] = [{ positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }, { positions: [], indices: [] }];

        // Act
        const drawable = sorter().drawable(parts);

        // Assert
        expect(drawable).toEqual(parts);
        expect(warn).not.toHaveBeenCalled();
    });
});

describe("DrawHelperCore text decals", () => {
    it("should read the fonts of text decals with the reader an application gives", async () => {
        // Arrange
        const helper = new DecalLetterer(new Vector(new MathBitByBit(), new GeometryHelper()));
        const readFont = vi.fn((_url: string) => Promise.resolve(new Uint8Array([1, 2, 3, 4])));
        helper.useDecalFontReader(readFont);
        const text = { text: "Oak", font: { url: "https://cdn.example.com/serif.ttf" }, color: "#1a1a1a", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 32 } as const;

        // Act
        await helper.lettered({ appearance: { color: "#ff0000", faces: [], decals: [{ id: "label", text, faces: [0], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [4, 2] }] } });

        // Assert
        expect(readFont.mock.calls.map(([url]) => url)).toStrictEqual(["https://cdn.example.com/serif.ttf"]);
    });
});
