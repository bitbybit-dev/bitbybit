import { describe, expect, it } from "vitest";
import { vertexTangents, vertexTangentsInto } from "./mesh-tangents";

const SQUARE = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
const SQUARE_TRIANGLES = [0, 1, 2, 0, 2, 3];
const FACING_Z = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];

const uvsOf = (positions: readonly number[], uv: (x: number, y: number) => [number, number]): number[] =>
    Array.from({ length: positions.length / 3 }, (_, at) => uv(positions[at * 3]!, positions[at * 3 + 1]!)).flat();

const rounded = (values: readonly number[]): number[] => values.map(value => Math.round(value * 1e9) / 1e9 + 0);

describe("vertexTangents", () => {

    it("should run along u, square to the normal, with the sign 1 where the image reads unmirrored, v running down it", () => {
        // Arrange
        const uvs = uvsOf(SQUARE, (x, y) => [x, 1 - y]);

        // Act
        const tangents = vertexTangents(SQUARE, FACING_Z, uvs, [...SQUARE_TRIANGLES, 0, 0, 1]);

        // Assert
        expect(rounded(tangents)).toStrictEqual([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
    });

    it("should give the sign -1 where the image is mirrored, along u or along v", () => {
        // Arrange
        const mirroredAcross = uvsOf(SQUARE, (x, y) => [1 - x, 1 - y]);
        const mirroredUp = uvsOf(SQUARE, (x, y) => [x, y]);

        // Act
        const across = vertexTangents(SQUARE, FACING_Z, mirroredAcross, SQUARE_TRIANGLES);
        const up = vertexTangents(SQUARE, FACING_Z, mirroredUp, SQUARE_TRIANGLES);

        // Assert
        expect(rounded(across.slice(0, 4))).toStrictEqual([-1, 0, 0, -1]);
        expect(rounded(up.slice(0, 4))).toStrictEqual([1, 0, 0, -1]);
    });

    it("should lay u flat against each point's own normal when it leans from the triangle's", () => {
        // Arrange
        const leaning = [0.6, 0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.8];

        // Act
        const tangents = vertexTangents(SQUARE, leaning, uvsOf(SQUARE, (x, y) => [x, 1 - y]), SQUARE_TRIANGLES);

        // Assert
        expect(rounded(tangents.slice(0, 4))).toStrictEqual([0.8, 0, -0.6, 1]);
    });

    it("should weigh each triangle's direction at a point by the triangle's angle there", () => {
        // Arrange
        const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, 0, 1, -1, 0];
        const uvs = [0, 0, 1, 0, 0, -1, -1, 0, -1, 1];
        const normals = Array.from({ length: 5 }, () => [0, 0, 1]).flat();

        // Act
        const tangents = vertexTangents(positions, normals, uvs, [0, 1, 2, 0, 3, 4]);

        // Assert
        expect(rounded(tangents.slice(0, 4))).toStrictEqual(rounded([2 / Math.sqrt(5), 1 / Math.sqrt(5), 0, 1]));
    });

    it("should run round the outside of a cylinder whose image reads unmirrored from outside, along each point's circle", () => {
        // Arrange
        const radius = 2;
        const steps = 32;
        const ring = Array.from({ length: steps + 1 }, (_, at) => at * Math.PI / steps);
        const positions = [0, 1].flatMap(y => ring.flatMap(angle => [radius * Math.cos(angle), y, radius * Math.sin(angle)]));
        const normals = [0, 1].flatMap(() => ring.flatMap(angle => [Math.cos(angle), 0, Math.sin(angle)]));
        const uvs = [0, 1].flatMap(y => ring.flatMap(angle => [-radius * angle, 1 - y]));
        const triangles = ring.slice(1).flatMap((_, at) => [at, at + 1, at + steps + 2, at, at + steps + 2, at + steps + 1]);

        // Act
        const tangents = vertexTangents(positions, normals, uvs, triangles);

        // Assert
        const misses = ring.slice(1, -1).map((angle, at) => {
            const tangent = tangents.slice((at + 1) * 4, (at + 1) * 4 + 4);
            return [1 - (tangent[0]! * Math.sin(angle) - tangent[2]! * Math.cos(angle)), tangent[1], tangent[3]];
        });
        expect(misses.every(([away, rise, sign]) => away! < 1e-3 && Math.abs(rise!) < 1e-12 && sign === 1)).toBe(true);
    });

    it("should give a point no triangle gives a direction the axis squared to its normal and the sign 1", () => {
        // Arrange
        const positions = [...SQUARE, 5, 5, 5];
        const facingX = Array.from({ length: 5 }, () => [1, 0, 0]).flat();
        const flatUvs = Array.from({ length: 10 }, () => 0);

        // Act
        const tangents = vertexTangents(positions, facingX, flatUvs, SQUARE_TRIANGLES);

        // Assert
        expect(rounded(tangents.slice(0, 4))).toStrictEqual([0, 1, 0, 1]);
        expect(rounded(tangents.slice(16, 20))).toStrictEqual([0, 1, 0, 1]);
    });

    it("should keep u's direction as summed, with the sign 1, at a point whose normal has no length", () => {
        // Arrange
        const noNormals = Array.from({ length: 12 }, () => 0);

        // Act
        const tangents = vertexTangents(SQUARE, noNormals, uvsOf(SQUARE, (x, y) => [1 - x, 1 - y]), SQUARE_TRIANGLES);

        // Assert
        expect(rounded(tangents.slice(0, 4))).toStrictEqual([-1, 0, 0, 1]);
    });
});

describe("vertexTangentsInto", () => {

    it("should write the tangents into the buffer it is given and return it, leaving the mesh as it was", () => {
        // Arrange
        const positions = [...SQUARE];
        const uvs = uvsOf(SQUARE, (x, y) => [x, 1 - y]);
        const output = new Float32Array(18).fill(7);

        // Act
        const written = vertexTangentsInto(positions, FACING_Z, uvs, SQUARE_TRIANGLES, output);

        // Assert
        expect(written).toBe(output);
        expect(Array.from(output)).toStrictEqual([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 7, 7]);
        expect([positions, uvs]).toStrictEqual([SQUARE, uvsOf(SQUARE, (x, y) => [x, 1 - y])]);
    });
});
