import { describe, expect, it } from "vitest";
import { glbFileOf } from "./glb";
import { GLTF_BYTE, GLTF_FLOAT, GLTF_SHORT, GLTF_TRIANGLE_FAN, GLTF_TRIANGLE_STRIP, GLTF_UNSIGNED_BYTE, GLTF_UNSIGNED_INT, GLTF_UNSIGNED_SHORT } from "./glb.constants";
import { partsOfMeshFile } from "./mesh-file-parts";
import { stlOfTriangles } from "./stl";

const CORNERS = [0, 0, 0, 2, 0, 0, 0, 3, 0];
const FACING = [0, 0, 1, 0, 0, 1, 0, 0, 1];
const HALF = Math.SQRT1_2;

const bytesOf = (numbers: { buffer: ArrayBuffer }): Uint8Array => new Uint8Array(numbers.buffer);

const triangle = (json: object = {}): Uint8Array => glbFileOf({
    asset: { version: "2.0" },
    bufferViews: [{ byteLength: 36 }, { byteOffset: 36, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }, { bufferView: 1, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 }] }],
    nodes: [{ name: "plate", mesh: 0 }],
    ...json,
}, [bytesOf(Float32Array.from(CORNERS)), bytesOf(Float32Array.from(FACING))]);

const cornersOf = ({ mesh }: { mesh: { positions: number[]; indices: number[] } }): number[][] => mesh.indices.map(at => mesh.positions.slice(at * 3, at * 3 + 3).map(value => value + 0));

const rounded = (numbers: readonly number[] | undefined): number[] | undefined => numbers?.map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("the parts of a glb", () => {
    it("should stand its Y axis up and turn its normals along, without scenes too", () => {
        // Act
        const [part, ...others] = partsOfMeshFile(triangle());

        // Assert
        expect(others).toEqual([]);
        expect(part!.names).toEqual(["plate"]);
        expect(rounded(part!.mesh.positions)).toEqual([0, 0, 0, 2, 0, 0, 0, 0, 3]);
        expect(part!.mesh.indices).toEqual([0, 1, 2]);
        expect(rounded(part!.mesh.normals)).toEqual([0, -1, 0, 0, -1, 0, 0, -1, 0]);
    });

    it("should place a part as every node above it does, and name it by them from the outermost in", () => {
        // Arrange
        const nodes = [
            { name: "arm", translation: [0, 10, 0], children: [1] },
            { rotation: [0, 0, 2 * HALF, 2 * HALF], children: [2] },
            { name: "hand", scale: [2, 2, 2], mesh: 0 },
            { name: "left out", mesh: 0 },
        ];

        // Act
        const parts = partsOfMeshFile(triangle({ nodes, scenes: [{ nodes: [3] }, { nodes: [0] }], scene: 1 }));

        // Assert
        expect(parts.map(({ names }) => names)).toEqual([["arm", "hand"]]);
        expect(rounded(parts[0]!.mesh.positions)).toEqual([0, 0, 10, 0, 0, 14, -6, 0, 10]);
    });

    it("should keep a mirrored part's faces outward, and square its normals to a part stretched one way", () => {
        // Arrange
        const mirrored = triangle({ nodes: [{ mesh: 0, matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] });
        const sheared = triangle({ nodes: [{ mesh: 0, matrix: [1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] });

        // Act
        const [turned] = partsOfMeshFile(mirrored);
        const [slanted] = partsOfMeshFile(sheared);

        // Assert
        expect(turned!.mesh.indices).toEqual([0, 2, 1]);
        expect(rounded(turned!.mesh.normals)!.slice(0, 3)).toEqual([0, -1, 0]);
        expect(rounded(slanted!.mesh.normals)!.slice(0, 3)).toEqual(rounded([-HALF, -HALF, 0]));
    });

    it("should work out the normals of a flattened part, and smooth one that comes without any across its split corners", () => {
        // Arrange
        const lean = Math.tan(20 * Math.PI / 180);
        const corners = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 2, 0, -lean, 2, 1, -lean, 1, 0, 0, 2, 1, -lean, 1, 1, 0];
        const split = glbFileOf({
            bufferViews: [{}], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 12, type: "VEC3" }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from(corners))]);

        // Act
        const [flattened] = partsOfMeshFile(triangle({ nodes: [{ mesh: 0, scale: [1, 1, 0] }] }));
        const [folded] = partsOfMeshFile(split);

        // Assert
        expect(rounded(flattened!.mesh.normals)).toEqual([0, -1, 0, 0, -1, 0, 0, -1, 0]);
        expect(folded!.mesh.positions).toHaveLength(6 * 3);
        const atFold = folded!.mesh.normals!.filter((_, at) => folded!.mesh.positions[at - at % 3] === 1);
        expect(Math.atan2(atFold[0]!, -atFold[1]!) * 180 / Math.PI).toBeCloseTo(10, 0);
    });

    it("should be placed as often as its nodes ask, until that makes far more than the file holds", () => {
        // Arrange
        const strip = Float32Array.from({ length: 9000 }, (_, at) => Math.sin(at));
        const fileOf = (count: number): Uint8Array => glbFileOf({
            bufferViews: [{}], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3000, type: "VEC3" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: GLTF_TRIANGLE_STRIP }] }], nodes: Array.from({ length: count }, () => ({ mesh: 0 })),
        }, [bytesOf(strip)]);

        // Act
        const act = (): unknown => partsOfMeshFile(fileOf(1200));

        // Assert
        expect(partsOfMeshFile(fileOf(3))).toHaveLength(3);
        expect(act).toThrow("places its meshes so often that they make more triangles than are read");
    });

    it("should count the corners its meshes share before it builds any of them", () => {
        // Arrange
        const shared = new Uint32Array(300_000);
        const primitives = Array.from({ length: 4000 }, () => ({ attributes: { POSITION: 0 }, indices: 1 }));
        const glb = glbFileOf({
            bufferViews: [{ byteLength: 36 }, { byteOffset: 36 }],
            accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }, { bufferView: 1, componentType: GLTF_UNSIGNED_INT, count: shared.length, type: "SCALAR" }],
            meshes: [{ primitives }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from(CORNERS)), bytesOf(shared)]);

        // Act
        const act = (): unknown => partsOfMeshFile(glb);

        // Assert
        expect(act).toThrow("places its meshes so often that they make more triangles than are read");
    });

    it("should be refused when a small file places a tiny mesh more often than can be built", () => {
        // Arrange
        const primitives = Array.from({ length: 1000 }, () => ({ attributes: { POSITION: 0 } }));
        const glb = triangle({ meshes: [{ primitives }], nodes: Array.from({ length: 1000 }, () => ({ mesh: 0 })) });

        // Act
        const act = (): unknown => partsOfMeshFile(glb);

        // Assert
        expect(act).toThrow("places its meshes so often that they make more triangles than are read");
    });

    it("should be read beside a mesh that no node stands in the scene, whatever is wrong with that one", () => {
        // Arrange
        const glb = triangle({
            accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }, { bufferView: 0, componentType: GLTF_FLOAT, count: 3000, type: "VEC3" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, { primitives: [{ attributes: { POSITION: 1 } }] }],
        });

        // Act
        const parts = partsOfMeshFile(glb);

        // Assert
        expect(parts.map(cornersOf)).toEqual([[[0, 0, 0], [2, 0, 0], [0, 0, 3]]]);
    });

    it("should keep its shape far away from the middle of the file", () => {
        // Arrange
        const far = 1e8;
        const glb = triangle({ meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0, translation: [far, 0, 0] }] });

        // Act
        const [part] = partsOfMeshFile(glb);

        // Assert
        expect(cornersOf(part!)).toEqual([[far, 0, 0], [far + 2, 0, 0], [far, 0, 3]]);
        expect(rounded(part!.mesh.normals)).toEqual([0, -1, 0, 0, -1, 0, 0, -1, 0]);
    });

    it("should give a part only the points it uses of those it shares with others, and their normals", () => {
        // Arrange
        const points = [...CORNERS, 9, 9, 9, 8, 8, 8];
        const normals = [0, 1, 0, 0, 0, 1, 1, 0, 0, ...FACING.slice(0, 6)];
        const glb = glbFileOf({
            bufferViews: [{ byteLength: 60 }, { byteOffset: 60, byteLength: 60 }, { byteOffset: 120 }],
            accessors: [...[0, 1].map(bufferView => ({ bufferView, componentType: GLTF_FLOAT, count: 5, type: "VEC3" })), { bufferView: 2, componentType: GLTF_UNSIGNED_INT, count: 3, type: "SCALAR" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from(points)), bytesOf(Float32Array.from(normals)), bytesOf(Uint32Array.from([1, 2, 0]))]);

        // Act
        const [part] = partsOfMeshFile(glb);

        // Assert
        expect(rounded(part!.mesh.positions)).toEqual([2, 0, 0, 0, 0, 3, 0, 0, 0]);
        expect(rounded(part!.mesh.normals)).toEqual([0, -1, 0, 1, 0, 0, 0, 0, 1]);
        expect(part!.mesh.indices).toEqual([0, 1, 2]);
    });

    it("should refuse names that go on and on, one node above another, and read those of an ordinary depth", () => {
        // Arrange
        const chain = (count: number): Uint8Array => triangle({ nodes: Array.from({ length: count }, (_, at) => (at === count - 1 ? { name: "last", mesh: 0 } : { name: `link ${at}`, children: [at + 1] })) });

        // Act
        const [part] = partsOfMeshFile(chain(256));

        // Assert
        expect(part!.names).toHaveLength(256);
        expect(() => partsOfMeshFile(chain(257))).toThrow("more than 256 deep");
    });

    it.each([
        ["a strip", GLTF_TRIANGLE_STRIP, [0, 1, 2, 1, 3, 2]],
        ["a fan", GLTF_TRIANGLE_FAN, [0, 1, 2, 0, 2, 3]],
    ])("should read %s of four corners as two triangles", (_, mode, expected) => {
        // Arrange
        const glb = glbFileOf({
            bufferViews: [{}], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 4, type: "VEC3" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode }, { attributes: { POSITION: 0 }, mode: 1 }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]))]);
        const stoodUp = [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]];

        // Act
        const parts = partsOfMeshFile(glb);

        // Assert
        expect(parts.map(cornersOf)).toEqual([expected.map(at => stoodUp[at])]);
    });

    it.each([
        ["short", GLTF_SHORT, Int16Array.from([0, 0, 0, 32767, -32768, 0, 0, 0, 16384]), 6, 2],
        ["byte", GLTF_BYTE, Int8Array.from([0, 0, 0, 9, 127, -128, 0, 9, 0, 0, 64, 9]), 4, 2],
    ])("should read points stored as normalized %ss, woven or not", (_, componentType, stored, byteStride, digits) => {
        // Arrange
        const glb = glbFileOf({
            extensionsRequired: ["KHR_mesh_quantization"], bufferViews: [{ byteStride }],
            accessors: [{ bufferView: 0, componentType, normalized: true, count: 3, type: "VEC3" }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(stored)]);

        // Act
        const [part] = partsOfMeshFile(glb);

        // Assert
        [0, 0, 0, 1, 0, -1, 0, -0.5, 0].forEach((value, at) => expect(part!.mesh.positions[at]).toBeCloseTo(value, digits));
    });

    it("should give the plain look of a material as its color is seen, and none for one that shows a picture", () => {
        // Arrange
        const looks = (material: object) => partsOfMeshFile(triangle({ materials: [material] }))[0]!.look;

        // Act & Assert
        expect(looks({ pbrMetallicRoughness: { baseColorFactor: [1, 0.2158605, 0, 0.4], metallicFactor: 0.2, roughnessFactor: 0.6 } })).toEqual({ color: "#ff8000", metallic: 0.2, roughness: 0.6, opacity: 1, isTwoSided: false });
        expect(looks({ alphaMode: "BLEND", doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.4] } })).toEqual({ color: "#ffffff", metallic: 1, roughness: 1, opacity: 0.4, isTwoSided: true });
        expect(looks({})).toEqual({ color: "#ffffff", metallic: 1, roughness: 1, opacity: 1, isTwoSided: false });
        expect(looks({ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } })).toBeUndefined();
        expect(partsOfMeshFile(triangle())[0]!.look).toBeUndefined();
    });

    it.each([
        ["no list", { baseColorFactor: "red" }],
        ["something else than numbers", { baseColorFactor: ["a", null, {}], metallicFactor: "shiny", roughnessFactor: null }],
    ])("should look as if it gave no color, shine or roughness where a material gives %s", (_, pbrMetallicRoughness) => {
        // Act
        const [part] = partsOfMeshFile(triangle({ materials: [{ alphaMode: "BLEND", pbrMetallicRoughness }] }));

        // Assert
        expect(part!.look).toEqual({ color: "#ffffff", metallic: 1, roughness: 1, opacity: 1, isTwoSided: false });
    });

    it("should be named by text alone", () => {
        // Act
        const [part] = partsOfMeshFile(triangle({ nodes: [{ name: 7, children: [1] }, { name: "plate", mesh: 0 }] }));

        // Assert
        expect(part!.names).toEqual(["plate"]);
    });

    it("should stop at nodes that hold each other, and refuse a place that is not numbers", () => {
        // Arrange
        const ring = triangle({ nodes: [{ name: "a", mesh: 0, children: [1] }, { name: "b", children: [0, 7] }], scenes: [{ nodes: [0] }] });

        // Act & Assert
        expect(partsOfMeshFile(ring).map(({ names }) => names)).toEqual([["a"]]);
        [{ matrix: [1, 2] }, { rotation: [0, 0, 0, 0] }, { translation: "far" }, { scale: [1, null, 1] }].forEach(place =>
            expect(() => partsOfMeshFile(triangle({ nodes: [{ mesh: 0, ...place }] }))).toThrow("a node's place"));
    });

    it.each([["KHR_draco_mesh_compression", "Draco"], ["EXT_meshopt_compression", "Meshopt"]])("should say that a file packed with %s is not read", (extension, name) => {
        // Act & Assert
        expect(() => partsOfMeshFile(triangle({ extensionsRequired: [extension] }))).toThrow(`packed with ${name} compression`);
        expect(partsOfMeshFile(triangle({ extensionsUsed: [extension], extensionsRequired: ["constructor"] }))).toHaveLength(1);
    });

    it("should smooth a part whose normals are not numbers, and refuse one whose points are not or that it lacks", () => {
        // Arrange
        const facing = [...FACING.slice(0, 8), NaN];
        const withNumbers = (corners: number[], normals: number[], indices: number[], attributes: object): Uint8Array => glbFileOf({
            bufferViews: [{}, { byteOffset: 36 }, { byteOffset: 72 }],
            accessors: [...[0, 1].map(bufferView => ({ bufferView, componentType: GLTF_FLOAT, count: 3, type: "VEC3" })), { bufferView: 2, componentType: GLTF_UNSIGNED_SHORT, count: 3, type: "SCALAR" }],
            meshes: [{ primitives: [{ attributes, indices: 2 }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from(corners)), bytesOf(Float32Array.from(normals)), bytesOf(Uint16Array.from([...indices, 0]))]);
        const both = { POSITION: 0, NORMAL: 1 };

        // Act
        const [smoothed] = partsOfMeshFile(withNumbers(CORNERS, facing, [0, 1, 2], both));

        // Assert
        expect(rounded(smoothed!.mesh.normals)).toEqual([0, -1, 0, 0, -1, 0, 0, -1, 0]);
        [both, { POSITION: 0 }].forEach(attributes => expect(() => partsOfMeshFile(withNumbers(CORNERS, FACING, [0, 1, 7], attributes))).toThrow("point 7 of the 3 it has"));
        expect(() => partsOfMeshFile(withNumbers([...CORNERS.slice(0, 8), Infinity], FACING, [0, 1, 2], both))).toThrow("not finite numbers");
        expect(() => partsOfMeshFile(stlOfTriangles([[...CORNERS.slice(0, 8), NaN]]))).toThrow("not finite numbers");
    });

    it("should be refused when its corners number their points by something else than whole numbers from 0", () => {
        // Arrange
        const glbWith = (corners: number[]): Uint8Array => glbFileOf({
            bufferViews: [{ byteLength: 36 }, { byteOffset: 36 }], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }, { bufferView: 1, componentType: GLTF_FLOAT, count: 3, type: "SCALAR" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], nodes: [{ mesh: 0 }],
        }, [bytesOf(Float32Array.from(CORNERS)), bytesOf(Float32Array.from(corners))]);

        // Act & Assert
        [-1, 0.5, NaN].forEach(stray => expect(() => partsOfMeshFile(glbWith([0, 1, stray]))).toThrow(`uses point ${stray} of the 3 it has`));
    });

    it.each([
        ["points of a kind that is not read", { accessors: [{ bufferView: 0, componentType: 1, count: 3, type: "VEC3" }] }, {}],
        ["points in another file", { bufferViews: [{ buffer: 1, byteLength: 36 }] }, {}],
        ["corners that lie nowhere", {}, { indices: 9 }],
    ])("should refuse a glb with %s", (_, changed, primitive) => {
        // Arrange
        const glb = triangle({ meshes: [{ primitives: [{ attributes: { POSITION: 0 }, ...primitive }] }], ...changed });

        // Act & Assert
        expect(() => partsOfMeshFile(glb)).toThrow("cannot be read");
    });

    it("should read a node with very many children", () => {
        // Arrange
        const many = 200000;
        const nodes = [{ children: Array.from({ length: many }, (_, at) => at + 1) }, ...Array.from({ length: many }, (_, at) => (at === many - 1 ? { mesh: 0 } : {}))];

        // Act & Assert
        expect(partsOfMeshFile(triangle({ nodes }))).toHaveLength(1);
    });

    it("should read corners that number their points in bytes, and leave corners short of a triangle out", () => {
        // Arrange
        const json = (componentType: number, count: number): object => ({
            bufferViews: [{ byteLength: 36 }, { byteOffset: 36 }], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }, { bufferView: 1, componentType, count, type: "SCALAR" }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], nodes: [{ mesh: 0 }],
        });
        const corners = bytesOf(Float32Array.from(CORNERS));

        // Act
        const [bytes] = partsOfMeshFile(glbFileOf(json(GLTF_UNSIGNED_BYTE, 5), [corners, new Uint8Array([2, 1, 0, 1, 1])]));
        const [shorts] = partsOfMeshFile(glbFileOf(json(GLTF_UNSIGNED_SHORT, 3), [corners, bytesOf(Uint16Array.from([1, 2, 0]))]));

        // Assert
        const [origin, along, up] = [[0, 0, 0], [2, 0, 0], [0, 0, 3]];
        expect(cornersOf(bytes!)).toEqual([up, along, origin]);
        expect(cornersOf(shorts!)).toEqual([along, up, origin]);
    });
});

describe("the parts of an STL", () => {
    it("should be one part, in the file's own axes, that stores a shared corner once", () => {
        // Act
        const parts = partsOfMeshFile(stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]]));

        // Assert
        expect(parts).toEqual([{ names: [], look: undefined, mesh: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], indices: [0, 1, 2, 1, 3, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] } }]);
    });
});

describe("anything else", () => {
    it.each([["a web page", "<!doctype html><title>Not found</title>"], ["a glTF with files beside it", "{\"asset\":{\"version\":\"2.0\"}}"], ["nothing", ""]])("should be refused: %s", (_, text) => {
        // Act & Assert
        expect(() => partsOfMeshFile(new TextEncoder().encode(text))).toThrow("has to be a glb, an STL, a Collada file or an OBJ");
    });

    it("should be refused: a glb without a mesh", () => {
        // Act & Assert
        expect(() => partsOfMeshFile(glbFileOf({ asset: { version: "2.0" } }, []))).toThrow("holds no triangles");
    });
});
