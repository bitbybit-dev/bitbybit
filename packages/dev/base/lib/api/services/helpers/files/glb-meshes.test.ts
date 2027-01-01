import { describe, expect, it } from "vitest";
import type { GltfNumbers } from "../helper-types";
import { glbFileOf } from "./glb";
import { glbPrimitivesOf } from "./glb-meshes";

const FLOAT = 5126;
const UNSIGNED_INT = 5125;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_BYTE = 5121;
const POSITIONS = [0, 0, 0, 2, 0, 0, 2, 1.5, 0];
const MOVES = [0, 0, 0, 0, 0.25, 0, 0, 0.5, 0];

const bytesOf = (numbers: GltfNumbers | Uint16Array<ArrayBuffer>): Uint8Array => new Uint8Array(numbers.buffer);

const BINARY = [bytesOf(Float32Array.from(POSITIONS)), bytesOf(Float32Array.from(MOVES)), bytesOf(Uint32Array.from([0, 1, 2])), bytesOf(Uint16Array.from([2, 1, 0, 9])), new Uint8Array([255, 0, 0, 255])];

const DOCUMENT = {
    asset: { version: "2.0" },
    bufferViews: [{ byteLength: 72 }, { byteOffset: 72, byteLength: 12 }, { byteOffset: 84, byteLength: 8 }, { byteOffset: 92, byteLength: 4 }],
    accessors: [
        { bufferView: 0, componentType: FLOAT, count: 3, type: "VEC3" },
        { bufferView: 0, byteOffset: 36, componentType: FLOAT, count: 3, type: "VEC3" },
        { bufferView: 1, componentType: UNSIGNED_INT, count: 3, type: "SCALAR" },
        { bufferView: 2, componentType: UNSIGNED_SHORT, count: 3, type: "SCALAR" },
        { bufferView: 3, componentType: UNSIGNED_BYTE, count: 1, type: "VEC4" },
    ],
    meshes: [
        { primitives: [{ attributes: { POSITION: 0, COLOR_0: 4 }, indices: 2, material: 1, targets: [{ POSITION: 1 }] }] },
        { primitives: [{ attributes: { POSITION: 0 }, indices: 3 }, { attributes: {}, mode: 1 }] },
    ],
};

describe("the numbers of a glb's meshes are read back", () => {
    it("should give every primitive its attributes, corners and moved shapes by name, short corners widened", () => {
        // Arrange
        const glb = glbFileOf(DOCUMENT, BINARY);

        // Act
        const [first, second, third] = glbPrimitivesOf(glb);

        // Assert
        expect(first).toStrictEqual({ mesh: 0, mode: 4, material: 1, attributes: { POSITION: Float32Array.from(POSITIONS), COLOR_0: Uint32Array.from([255, 0, 0, 255]) }, indices: Uint32Array.from([0, 1, 2]), isIndexed: true, targets: [{ POSITION: Float32Array.from(MOVES) }] });
        expect(second).toStrictEqual({ mesh: 1, mode: 4, material: undefined, attributes: { POSITION: Float32Array.from(POSITIONS) }, indices: Uint32Array.from([2, 1, 0]), isIndexed: true, targets: [] });
        expect(third).toStrictEqual({ mesh: 1, mode: 1, material: undefined, attributes: {}, indices: undefined, isIndexed: false, targets: [] });
    });

    it("should read an accessor two meshes share once, and from a file that does not start its buffer", () => {
        // Arrange
        const glb = glbFileOf(DOCUMENT, BINARY);
        const inside = new Uint8Array(glb.length + 3);
        inside.set(glb, 3);

        // Act
        const [first, second] = glbPrimitivesOf(inside.subarray(3));

        // Assert
        expect(first!.attributes["POSITION"]).toBe(second!.attributes["POSITION"]);
        expect(first!.attributes["POSITION"]).toStrictEqual(Float32Array.from(POSITIONS));
    });

    it("should read numbers woven into others, and leave out those of no known accessor, view or shape", () => {
        // Arrange
        const [view] = DOCUMENT.bufferViews;
        const [accessor] = DOCUMENT.accessors;
        const unread = { bufferViews: [{ ...view, byteStride: 24 }, view], accessors: [{ ...accessor, count: 2 }, { ...accessor, bufferView: 7 }, { ...accessor, bufferView: 1, type: "MAT9" }] };
        const glb = glbFileOf({ ...unread, meshes: [{ primitives: [{ attributes: { WOVEN: 0, NOWHERE: 1, SHAPELESS: 2, MISSING: 3 } }] }] }, BINARY);

        // Act
        const [primitive] = glbPrimitivesOf(glb);

        // Assert
        expect(primitive!.attributes).toStrictEqual({ WOVEN: Float32Array.from([0, 0, 0, 2, 1.5, 0]), NOWHERE: undefined, SHAPELESS: undefined, MISSING: undefined });
    });

    it.each([
        ["four bytes", UNSIGNED_INT, bytesOf(Uint32Array.from([2, 77_000, 1, 77_000, 70_000, 77_000])), 8, [2, 1, 70_000]],
        ["two bytes", UNSIGNED_SHORT, bytesOf(Uint16Array.from([2, 9, 1, 9, 40_000, 9])), 4, [2, 1, 40_000]],
    ])("should read corners of %s woven into others", (_, componentType, stored, byteStride, corners) => {
        // Arrange
        const json = { bufferViews: [{ byteStride }], accessors: [{ bufferView: 0, componentType, count: 3, type: "SCALAR" }], meshes: [{ primitives: [{ attributes: {}, indices: 0 }] }] };

        // Act
        const [primitive] = glbPrimitivesOf(glbFileOf(json, [stored]));

        // Assert
        expect(primitive!.indices).toStrictEqual(Uint32Array.from(corners));
    });

    it("should put the numbers a sparse accessor replaces in their places, also over none at all", () => {
        // Arrange
        const sparse = { count: 1, indices: { bufferView: 1, byteOffset: 4, componentType: UNSIGNED_INT }, values: { bufferView: 0, byteOffset: 48 } };
        const [accessor] = DOCUMENT.accessors;
        const { bufferView: _, ...bare } = accessor!;
        const glb = glbFileOf({ bufferViews: DOCUMENT.bufferViews, accessors: [{ ...accessor, sparse }, { ...bare, sparse }], meshes: [{ primitives: [{ attributes: { REPLACED: 0, FILLED: 1 } }] }] }, BINARY);
        const past = glbFileOf({ bufferViews: DOCUMENT.bufferViews, accessors: [{ ...accessor, sparse: { ...sparse, count: 40 } }], meshes: [{ primitives: [{ attributes: { PAST: 0 } }] }] }, BINARY);

        // Act
        const [primitive] = glbPrimitivesOf(glb);

        // Assert
        expect(primitive!.attributes).toStrictEqual({ REPLACED: Float32Array.from([0, 0, 0, 0, 0.25, 0, 2, 1.5, 0]), FILLED: Float32Array.from([0, 0, 0, 0, 0.25, 0, 0, 0, 0]) });
        expect(() => glbPrimitivesOf(past)).toThrow("past the end");
    });

    it("should refuse a sparse accessor over none at all that counts more numbers than the file has bytes", () => {
        // Arrange
        const sparse = { count: 1, indices: { bufferView: 1, byteOffset: 4, componentType: UNSIGNED_INT }, values: { bufferView: 0, byteOffset: 48 } };
        const { bufferView: _, ...bare } = DOCUMENT.accessors[0]!;
        const size = BINARY.reduce((sum, { byteLength }) => sum + byteLength, 0);
        const glbOf = (count: number): Uint8Array => glbFileOf({ bufferViews: DOCUMENT.bufferViews, accessors: [{ ...bare, count, sparse }], meshes: [{ primitives: [{ attributes: { FILLED: 0 } }] }] }, BINARY);

        // Act
        const [primitive] = glbPrimitivesOf(glbOf(size));

        // Assert
        expect(primitive!.attributes["FILLED"]).toHaveLength(size * 3);
        expect(() => glbPrimitivesOf(glbOf(3_000_000))).toThrow("counts more numbers than its file has bytes");
    });

    it("should take a stride of nothing for numbers side by side, and refuse numbers that overlap or no whole count of them", () => {
        // Arrange
        const [view] = DOCUMENT.bufferViews;
        const [accessor] = DOCUMENT.accessors;
        const glbWith = (byteStride: number, count: number): Uint8Array => glbFileOf({ bufferViews: [{ ...view, byteStride }], accessors: [{ ...accessor, count }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }, BINARY);

        // Act
        const [primitive] = glbPrimitivesOf(glbWith(0, 3));

        // Assert
        expect(primitive!.attributes["POSITION"]).toStrictEqual(Float32Array.from(POSITIONS));
        expect(() => glbPrimitivesOf(glbWith(4, 3))).toThrow("overlap");
        [-1, 1.5].forEach(count => expect(() => glbPrimitivesOf(glbWith(12, count))).toThrow("not glTF"));
    });

    it.each([
        ["before the first byte", { byteOffset: -12 }, {}],
        ["in the middle of a byte", { byteOffset: 0.5 }, {}],
        ["at a place that is no number", {}, { byteOffset: "4" }],
        ["a step of part of a byte apart", { byteStride: 12.5 }, {}],
        ["a step of text apart", { byteStride: "12" }, {}],
    ])("should refuse numbers that lie %s", (_, view, accessor) => {
        // Arrange
        const glb = glbFileOf({ bufferViews: [view], accessors: [{ bufferView: 0, componentType: FLOAT, count: 2, type: "VEC3", ...accessor }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }, BINARY);

        // Act
        const act = (): unknown => glbPrimitivesOf(glb);

        // Assert
        expect(act).toThrow("The glb's JSON is not glTF: its numbers start or step by something else than whole bytes from 0");
    });

    it("should refuse a small file whose accessors ask for the same numbers over and over", () => {
        // Arrange
        const numbers = new Uint8Array(40_000);
        const accessors = Array.from({ length: 1000 }, () => ({ bufferView: 0, componentType: UNSIGNED_BYTE, count: 10_000, type: "VEC4" }));
        const glbOf = (used: number): Uint8Array => glbFileOf({ bufferViews: [{}], accessors, meshes: [{ primitives: accessors.slice(0, used).map((_, at) => ({ attributes: { COLOR_0: at } })) }] }, [numbers]);

        // Act
        const act = (): unknown => glbPrimitivesOf(glbOf(1000));

        // Assert
        expect(glbPrimitivesOf(glbOf(4))).toHaveLength(4);
        expect(act).toThrow("ask for its numbers so often that they make more than are read");
    });

    it("should leave out numbers of a shape that only looks known", () => {
        // Arrange
        const glb = glbFileOf({ bufferViews: [{}], accessors: [{ bufferView: 0, componentType: FLOAT, count: 1, type: "constructor" }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }, BINARY);

        // Act
        const [primitive] = glbPrimitivesOf(glb);

        // Assert
        expect(primitive!.attributes).toStrictEqual({ POSITION: undefined });
    });

    it("should find nothing in a glb without meshes, and refuse numbers past its end and JSON that is not glTF", () => {
        // Arrange
        const past = glbFileOf({ ...DOCUMENT, accessors: DOCUMENT.accessors.map(accessor => ({ ...accessor, count: 300 })) }, BINARY);
        const broken = [{ meshes: [{}] }, { meshes: [{ primitives: [{}] }] }, { meshes: [{ primitives: [{ attributes: {}, targets: [1] }] }] }, { meshes: {} }, { accessors: [1] }];

        // Act & Assert
        expect(glbPrimitivesOf(glbFileOf({ asset: { version: "2.0" } }, []))).toStrictEqual([]);
        expect(() => glbPrimitivesOf(past)).toThrow("past the end");
        broken.forEach(json => expect(() => glbPrimitivesOf(glbFileOf(json, []))).toThrow("not glTF"));
    });
});
