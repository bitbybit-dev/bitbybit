import { describe, expect, it } from "vitest";
import { WORLD_AXES } from "../geometry/frame-axes";
import { laidMesh } from "./mesh-laid";
import { cornerUvs } from "./mesh-uvs";

const CUBE_POSITIONS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
const CUBE_INDICES = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
const SQUARE_POSITIONS = [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0];
const SQUARE_INDICES = [0, 1, 2, 0, 2, 3];

const triple = (values: ArrayLike<number>, at: number): number[] => [values[at * 3]!, values[at * 3 + 1]!, values[at * 3 + 2]!];
const pair = (values: ArrayLike<number>, at: number): number[] => [values[at * 2]!, values[at * 2 + 1]!];

describe("mesh: laidMesh", () => {
    it("should split a welded cube laid as box into four points a face, each corner keeping its point and its coordinates", () => {
        // Arrange
        const corners = cornerUvs({ positions: CUBE_POSITIONS, indices: CUBE_INDICES }, "box", WORLD_AXES);

        // Act
        const laid = laidMesh(CUBE_POSITIONS, CUBE_INDICES, corners, 30);

        // Assert
        expect(laid.positions.length / 3).toBe(24);
        expect(CUBE_INDICES.every((point, corner) => triple(laid.positions, laid.indices[corner]!).join() === triple(CUBE_POSITIONS, point).join())).toBe(true);
        expect(CUBE_INDICES.every((_, corner) => pair(laid.uvs, laid.indices[corner]!).join() === pair(corners, corner).join())).toBe(true);
        expect(Array.from(laid.sources).every((source, at) => triple(laid.positions, at).join() === triple(CUBE_POSITIONS, source).join())).toBe(true);
    });

    it("should give each point of a creased cube its face's normal", () => {
        // Arrange
        const corners = cornerUvs({ positions: CUBE_POSITIONS, indices: CUBE_INDICES }, "box", WORLD_AXES);

        // Act
        const laid = laidMesh(CUBE_POSITIONS, CUBE_INDICES, corners, 30);

        // Assert
        const normalOfTriangle = (triangle: number): number[] => triple(laid.normals, laid.indices[triangle * 3]!);
        expect([0, 2, 4, 6, 8, 10].map(normalOfTriangle)).toStrictEqual([[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]]);
        expect(Array.from({ length: 12 }, (_, triangle) => [0, 1, 2].every(corner => triple(laid.normals, laid.indices[triangle * 3 + corner]!).join() === normalOfTriangle(triangle).join()))).toStrictEqual(Array.from({ length: 12 }, () => true));
    });

    it("should keep one point where every corner takes the same coordinates and normal", () => {
        // Arrange
        const corners = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];

        // Act
        const laid = laidMesh(SQUARE_POSITIONS, SQUARE_INDICES, corners, 30);

        // Assert
        expect(Array.from(laid.indices)).toStrictEqual([0, 1, 2, 0, 2, 3]);
        expect(Array.from(laid.uvs)).toStrictEqual([0, 0, 1, 0, 1, 1, 0, 1]);
        expect(Array.from(laid.normals)).toStrictEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    });

    it("should split the points of a flat seam, where the corners on either side take different coordinates", () => {
        // Arrange
        const corners = [0, 0, 1, 0, 1, 1, 5, 5, 6, 6, 5, 6];

        // Act
        const laid = laidMesh(SQUARE_POSITIONS, SQUARE_INDICES, corners, 30);

        // Assert
        expect(Array.from(laid.indices)).toStrictEqual([0, 1, 2, 3, 4, 5]);
        expect(Array.from(laid.sources)).toStrictEqual([0, 1, 2, 0, 2, 3]);
        expect(Array.from(laid.uvs)).toStrictEqual(corners);
    });

    it("should shade smoothly across a fold whose points are split, counting points at one place as one", () => {
        // Arrange
        const positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 2, 0, 0.5, 2, 1, 0.5, 1, 1, 0];
        const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
        const corners = new Array<number>(indices.length * 2).fill(0);

        // Act
        const laid = laidMesh(positions, indices, corners, 30);

        // Assert
        const onFold = Array.from(laid.sources).flatMap((source, at) => triple(positions, source)[0] === 1 ? [at] : []);
        expect(laid.positions.length / 3).toBe(6);
        expect(onFold.map(at => laid.sources[at])).toStrictEqual([1, 2]);
        expect(onFold.map(at => triple(laid.normals, at)[0]! < 0 && triple(laid.normals, at)[2]! < 1)).toStrictEqual([true, true]);
    });

    it("should leave out a point no triangle uses", () => {
        // Arrange
        const positions = [...SQUARE_POSITIONS, 9, 9, 9];
        const corners = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];

        // Act
        const laid = laidMesh(positions, SQUARE_INDICES, corners, 30);

        // Assert
        expect(Array.from(laid.sources)).toStrictEqual([0, 1, 2, 3]);
    });
});
