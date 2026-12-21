import { describe, it, expect } from "vitest";
import { lookedSolidOf, solidLookMeshesOf } from "./draw-solid-looks";
import { lookedSolidMeshOf } from "./draw-look-maps";
import { baseLookOf } from "./draw-appearance";
import type { ManifoldMeshAttributes } from "./draw-helper-types";
import type { SolidLookMesh, SolidRuns } from "./draw-solid-looks-types";
import type * as Models from "./models";

const SIDE = 600;
const CREASE = 40;
const FALLBACK = "#123456";
const PLATE = 7;
const BOSS = 9;
const UNUSED = 42;

const look = (color: string, size?: number): Models.OCCT.DesignBuiltAppearance => ({
    color,
    faces: [],
    ...(size === undefined ? {} : { maps: { size: [size, size], baseColor: { url: `${color}.png` } }, mapping: { mode: "box" } }),
});

const oak = look("#aa7744", SIDE);
const steel = look("#c0c0c0", SIDE / 2);
const brass = look("#b5a642");
const rubber = look("#202020");

const threeQuads = (): ManifoldMeshAttributes => ({
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1], value => value * SIDE),
    normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 7, 6, 4, 6, 5, 8, 9, 10, 8, 10, 11]),
});

const RUNS: SolidRuns = { runIndex: [0, 6, 12, 18], runOriginalID: [PLATE, BOSS, PLATE] };

const trianglesOf = (mesh: ManifoldMeshAttributes): string[] => Array.from({ length: mesh.indices.length / 3 }, (_, triangle) => [0, 1, 2].map(corner => {
    const vertex = mesh.indices[triangle * 3 + corner]!;
    return Array.from(mesh.positions.subarray(vertex * 3, vertex * 3 + 3)).join(" ");
}).join(" | "));

const sourceTriangles = (mesh: ManifoldMeshAttributes, triangles: readonly number[]): string[] => {
    const all = trianglesOf(mesh);
    return triangles.map(triangle => all[triangle]!);
};

describe("the looks of a solid's parts", () => {
    it("should draw a solid without runs whole in its base look, laid as one solid in that look is", () => {
        // Arrange
        const mesh = threeQuads();

        // Act
        const parts = solidLookMeshesOf(mesh, {}, { base: oak, parts: [{ originalID: BOSS, look: steel }] }, FALLBACK, false, CREASE);

        // Assert
        const { look: worn, ...drawn } = parts[0]!;
        expect(parts).toHaveLength(1);
        expect(worn).toStrictEqual(baseLookOf(oak, FALLBACK));
        expect(drawn).toStrictEqual(lookedSolidMeshOf(mesh, baseLookOf(oak, FALLBACK), false, CREASE));
    });

    it("should give each look the triangles of the originals its pairs name, the plain color first", () => {
        // Arrange
        const mesh = threeQuads();

        // Act
        const parts = solidLookMeshesOf(mesh, RUNS, { base: undefined, parts: [{ originalID: BOSS, look: brass }] }, FALLBACK, false, CREASE);

        // Assert
        expect(parts.map(part => part.look)).toStrictEqual([undefined, baseLookOf(brass, FALLBACK)]);
        expect(trianglesOf(parts[0]!)).toStrictEqual(sourceTriangles(mesh, [0, 1, 4, 5]));
        expect(trianglesOf(parts[1]!)).toStrictEqual(sourceTriangles(mesh, [2, 3]));
        expect(parts.map(part => part.positions.length / 3)).toStrictEqual([8, 4]);
        expect(Array.from(parts[1]!.normals)).toStrictEqual([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
    });

    it("should let the last pair naming an id win, join a pair wearing the base look to it, and leave out looks no triangle wears", () => {
        // Arrange
        const mesh = threeQuads();
        const pairs = [{ originalID: BOSS, look: steel }, { originalID: UNUSED, look: rubber }, { originalID: BOSS, look: brass }, { originalID: PLATE, look: oak }];

        // Act
        const parts = solidLookMeshesOf(mesh, RUNS, { base: oak, parts: pairs }, FALLBACK, false, CREASE);

        // Assert
        expect(parts.map(part => part.look?.color)).toStrictEqual([oak.color, brass.color]);
        expect(trianglesOf(parts[1]!)).toStrictEqual(sourceTriangles(mesh, [2, 3]));
    });

    it("should read runs whose starts have no final end as running to the last triangle", () => {
        // Arrange
        const mesh = threeQuads();

        // Act
        const parts = solidLookMeshesOf(mesh, { runIndex: [0, 6, 12], runOriginalID: [PLATE, BOSS, BOSS] }, { base: undefined, parts: [{ originalID: BOSS, look: brass }] }, FALLBACK, false, CREASE);

        // Assert
        expect(trianglesOf(parts[1]!)).toStrictEqual(sourceTriangles(mesh, [2, 3, 4, 5]));
    });

    it("should place the coordinates a solid carries by the maps of the look each part wears", () => {
        // Arrange
        const uvs = Float32Array.from(Array.from({ length: 12 }, (_, vertex) => [vertex * 10, vertex * 20]).flat());
        const mesh = { ...threeQuads(), uvs };

        // Act
        const parts = solidLookMeshesOf(mesh, RUNS, { base: oak, parts: [{ originalID: BOSS, look: steel }] }, FALLBACK, false, CREASE);

        // Assert
        expect(Array.from(parts[0]!.uvs!)).toStrictEqual(Array.from([0, 1, 2, 3, 8, 9, 10, 11].flatMap(vertex => [vertex * 10 / SIDE, vertex * 20 / SIDE]), value => Math.fround(value)));
        expect(Array.from(parts[1]!.uvs!)).toStrictEqual(Array.from([4, 7, 6, 5].flatMap(vertex => [vertex * 10 / (SIDE / 2), vertex * 20 / (SIDE / 2)]), value => Math.fround(value)));
    });

    it("should join the looks look after look into one mesh, with the span of each", () => {
        // Arrange
        const mesh = threeQuads();
        const looks = { base: oak, parts: [{ originalID: BOSS, look: brass }] };
        const parts = solidLookMeshesOf(mesh, RUNS, looks, FALLBACK, false, CREASE);

        // Act
        const joined = lookedSolidOf(mesh, RUNS, looks, FALLBACK, false, CREASE);

        // Assert
        const [first, second] = parts as [SolidLookMesh, SolidLookMesh];
        const firstVertices = first.positions.length / 3;
        expect(joined.looks).toStrictEqual([
            { look: baseLookOf(oak, FALLBACK), vertexStart: 0, vertexCount: firstVertices, indexStart: 0, indexCount: first.indices.length },
            { look: baseLookOf(brass, FALLBACK), vertexStart: firstVertices, vertexCount: second.positions.length / 3, indexStart: first.indices.length, indexCount: second.indices.length },
        ]);
        expect(Array.from(joined.positions)).toStrictEqual([...first.positions, ...second.positions]);
        expect(Array.from(joined.indices)).toStrictEqual([...first.indices, ...Array.from(second.indices, index => index + firstVertices)]);
        expect(Array.from(joined.uvs!)).toStrictEqual([...first.uvs!, ...new Array<number>(second.positions.length / 3 * 2).fill(0)]);
    });

    it("should keep the arrays of a solid that wears one look", () => {
        // Arrange
        const mesh = threeQuads();

        // Act
        const joined = lookedSolidOf(mesh, RUNS, { base: undefined, parts: [{ originalID: UNUSED, look: brass }] }, FALLBACK, false, CREASE);

        // Assert
        expect(joined.positions).toBe(mesh.positions);
        expect(joined.indices).toBe(mesh.indices);
        expect(joined.looks).toStrictEqual([{ look: undefined, vertexStart: 0, vertexCount: 12, indexStart: 0, indexCount: 18 }]);
    });
});
