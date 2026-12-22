import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { subdPointsAt, subdUvsAt } from "./address";
import { checkedCage } from "./cage";
import { uvCageOf } from "./cage-uvs";
import { subdCage } from "./create";
import { subdToMesh } from "./limit";
import { cornersOf, edgeBetween, edgeCountOf, isBoundaryEdge } from "./topology";
import { expectNear, gridCage, heightAt, pointOf, seamedTube, trianglesOf, withHeightUvs } from "./__test__/subd-samples";
import type { SubdCage } from "./subd-types";

type SurfaceAddress = Inputs.Base.SurfaceAddress;

const AROUND = 6;
const ROWS = 3;

const uvCageFor = (cage: SubdCage): ReturnType<typeof uvCageOf> => {
    const checked = checkedCage(cage, "cage.");
    return uvCageOf(checked, checked.uvs!);
};

const boundaryEdgeCount = (cage: ReturnType<typeof uvCageOf>): number => Array.from({ length: edgeCountOf(cage.level.topology) }, (_, edge) => edge).filter((edge) => isBoundaryEdge(cage.level.topology, edge)).length;

const xAndHeight = (point: readonly number[]): number[] => [point[0]!, point[2]!];

const uvPairs = (uvs: readonly number[]): [number, number][] => Array.from({ length: uvs.length / 2 }, (_, at) => [uvs[at * 2]!, uvs[at * 2 + 1]!]);

const ownCoordinatesPerFace = (cage: SubdCage): Inputs.Base.SubdUvs => ({
    coordinates: cage.faces.flatMap((face, at) => face.map((_, slot): [number, number] => [at, slot])),
    faces: cage.faces.map((face, at) => face.map((_, slot) => at * 4 + slot)),
});

describe("texture coordinates on a cage", () => {
    it("should give the limit mesh of a grid whose coordinates are its x and height the x and height of its own points", () => {
        // Arrange
        const cage = withHeightUvs(gridCage(5));

        // Act
        const mesh = subdToMesh(cage, 3);

        // Assert
        const plain = subdToMesh(gridCage(5), 3);
        expect(mesh.positions).toStrictEqual(plain.positions);
        expect(mesh.indices).toStrictEqual(plain.indices);
        uvPairs(mesh.uvs!).forEach((uv, at) => expectNear(uv, xAndHeight(pointOf(mesh.positions, at)), 1e-12));
    });

    it("should carry creases and held points into the coordinates, so they follow the surface across both", () => {
        // Arrange
        const grid = gridCage(5);
        const cage = withHeightUvs({ ...grid, creases: [{ a: "p13", b: "p14", sharpness: 1.5 }, { a: "p14", b: "p15", sharpness: 10 }], corners: ["p20"] });

        // Act
        const mesh = subdToMesh(cage, 3);

        // Assert
        uvPairs(mesh.uvs!).forEach((uv, at) => expectNear(uv, xAndHeight(pointOf(mesh.positions, at)), 1e-12));
    });

    it("should leave the mesh of a cage without coordinates as it was, with no uvs", () => {
        // Arrange
        const cage = gridCage(3);

        // Act
        const mesh = subdToMesh(cage, 2);

        // Assert
        expect(mesh).not.toHaveProperty("uvs");
        expect(mesh.positions.length / 3).toBe(13 ** 2);
    });

    it("should make a seam a boundary of the coordinates, doubling the points along it", () => {
        // Arrange
        const cage = seamedTube(AROUND, ROWS);

        // Act
        const uvCage = uvCageFor(cage);

        // Assert
        expect(uvCage.level.topology.pointCount).toBe((ROWS + 1) * (AROUND + 1));
        expect(boundaryEdgeCount(uvCage)).toBe(2 * AROUND + 2 * ROWS);
    });

    it("should cut the mesh along a seam: the same triangles, positions and normals, no triangle crossing it", () => {
        // Arrange
        const cage = seamedTube(AROUND, ROWS);
        const level = 2;

        // Act
        const mesh = subdToMesh(cage, level);

        // Assert
        const plain = subdToMesh({ points: cage.points, faces: cage.faces }, level);
        expect(mesh.positions.length / 3).toBe(plain.positions.length / 3 + ROWS * 2 ** level + 1);
        expect(mesh.indices.length).toBe(plain.indices.length);
        const uvs = uvPairs(mesh.uvs!);
        trianglesOf(mesh.indices).forEach((triangle, at) => {
            const before = plain.indices.slice(at * 3, at * 3 + 3);
            triangle.forEach((point, corner) => {
                expect(pointOf(mesh.positions, point)).toStrictEqual(pointOf(plain.positions, before[corner]!));
                expect(pointOf(mesh.normals!, point)).toStrictEqual(pointOf(plain.normals!, before[corner]!));
            });
            const us = triangle.map((point) => uvs[point]![0]);
            expect(Math.max(...us) - Math.min(...us)).toBeLessThan(0.5);
        });
    });

    it("should read at a seam the coordinates of the face an address names", () => {
        // Arrange
        const cage = seamedTube(AROUND, ROWS);
        const addresses: SurfaceAddress[] = [{ face: `f${AROUND - 1}`, u: 1, v: 0.5 }, { face: "f0", u: 0, v: 0.5 }];

        // Act
        const [last, first] = subdUvsAt(cage, addresses, 3);

        // Assert
        expectNear(subdPointsAt(cage, [addresses[0]!], 3)[0]!, subdPointsAt(cage, [addresses[1]!], 3)[0]!, 1e-12);
        expect(last![0]).toBeCloseTo(1, 12);
        expect(first![0]).toBeCloseTo(0, 12);
        expect(last![1]).toBeCloseTo(first![1], 12);
    });

    it("should find the coordinates at addresses on the mesh toMesh gives, as pointsAt finds points", () => {
        // Arrange
        const cage = withHeightUvs({ ...gridCage(4), creases: [{ a: "p6", b: "p7", sharpness: 2 }] });
        const addresses: SurfaceAddress[] = [{ face: "f0", u: 0.25, v: 0.5 }, { face: "f5", u: 0.9, v: 0.1 }, { face: "f15", u: 1, v: 1 }];

        // Act
        const uvs = subdUvsAt(cage, addresses, 3);

        // Assert
        const points = subdPointsAt(cage, addresses, 3);
        uvs.forEach((uv, at) => expectNear(uv, xAndHeight(points[at]!), 1e-12));
    });

    it("should split a coordinate shared at a point by faces that meet only there", () => {
        // Arrange
        const grid = gridCage(2);
        const own = ownCoordinatesPerFace(grid);
        const faces = own.faces!.map((face) => [...face]);
        faces[3]![0] = faces[0]![2]!;
        const cage = { ...grid, uvs: { coordinates: own.coordinates, faces } };

        // Act
        const uvCage = uvCageFor(cage);

        // Assert
        expect(uvCage.level.topology.pointCount).toBe(16);
        expect(() => subdToMesh(cage, 2)).not.toThrow();
    });

    it("should open a seam that ends inside the cage only as far as it runs", () => {
        // Arrange
        const grid = withHeightUvs(gridCage(2));
        const coordinates = [...grid.uvs!.coordinates, [1, 1] as [number, number]];
        const faces = grid.faces.map((face) => [...face]);
        faces[1]![0] = 9;
        const cage = { ...grid, uvs: { coordinates, faces } };

        // Act
        const uvCage = uvCageFor(cage);

        // Assert
        expect(uvCage.level.topology.pointCount).toBe(10);
        expect(boundaryEdgeCount(uvCage)).toBe(8 + 2);
    });

    it("should keep an edge between seams continuous when the faces on either side give its ends the same coordinates", () => {
        // Arrange
        const grid = gridCage(3);
        const coordinates = [0, 1, 2].flatMap((strip) => [strip, strip + 1].flatMap((i) => [0, 1, 2, 3].map((j): [number, number] => [i + 10 * strip, heightAt(i, j)])));
        const coordinateOf = (strip: number, point: number): number => strip * 8 + (Math.floor(point / 4) - strip) * 4 + (point % 4);
        const faces = grid.faces.map((face, at) => face.map((point) => coordinateOf(Math.floor(at / 3), point)));
        const cage = { ...grid, uvs: { coordinates, faces } };

        // Act
        const uvCage = uvCageFor(cage);
        const mesh = subdToMesh(cage, 1);

        // Assert
        const topology = uvCage.level.topology;
        const below = cornersOf(topology, 3);
        const above = cornersOf(topology, 4);
        expect([above[0], above[1]]).toStrictEqual([below[3], below[2]]);
        expect(isBoundaryEdge(topology, edgeBetween(topology, below[3]!, below[2]!))).toBe(false);
        expect(topology.pointCount).toBe(16 + 4 + 4);
        expect(boundaryEdgeCount(uvCage)).toBe(12 + 12);
        expect(mesh.uvs!.length / 2).toBe(24 + 30 + 9);
    });

    it("should copy the coordinates into a new cage without sharing them", () => {
        // Arrange
        const cage = seamedTube(AROUND, ROWS);
        const before = structuredClone(cage);

        // Act
        const copy = subdCage(cage);
        copy.uvs!.coordinates[0]![0] = 7;
        copy.uvs!.faces![0]![0] = 3;

        // Assert
        expect(cage).toStrictEqual(before);
        expect(subdCage(cage).uvs).toStrictEqual(before.uvs);
    });

    it("should leave the cage it reads unchanged", () => {
        // Arrange
        const cage = seamedTube(AROUND, ROWS);
        const before = structuredClone(cage);

        // Act
        subdToMesh(cage, 2);
        subdUvsAt(cage, [{ face: "f0", u: 0.5, v: 0.5 }], 2);

        // Assert
        expect(cage).toStrictEqual(before);
    });

    it("should refuse a level whose mesh of coordinates passes the point limit, though the cage's own does not", () => {
        // Arrange
        const grid = gridCage(210);
        const cage = { ...grid, uvs: ownCoordinatesPerFace(grid) };

        // Act
        const reading = (): unknown => subdUvsAt(cage, [{ face: "f0", u: 0.5, v: 0.5 }], 2);

        // Assert
        expect(reading).toThrow(expect.objectContaining({ property: "level", message: "`level` is 2, which makes 1102500 points from this cage; at most 1048576 are made, so choose a lower level." }));
    });

    it("should refuse to read coordinates from a cage that has none", () => {
        // Arrange
        const cage = gridCage(2);

        // Act
        const reading = (): unknown => subdUvsAt(cage, [{ face: "f0", u: 0.5, v: 0.5 }], 2);

        // Assert
        expect(reading).toThrow(expect.objectContaining({ property: "cage", message: "`cage.uvs` is left out, so the cage has no texture coordinates to read." }));
    });

    it.each<[string, unknown, string]>([
        ["not an object", [[0, 0]], "`cage.uvs` is not texture coordinates: an object with `coordinates` and, where the texture has seams, `faces`."],
        ["too few per point", { coordinates: [[0, 0]] }, "`cage.uvs.coordinates` holds 1 coordinate; without faces of its own it needs one per point of the cage, 4."],
        ["not a pair", { coordinates: [[0, 0], [1, 0], [1, Number.NaN], [0, 1]] }, "`cage.uvs.coordinates[2]` is not a coordinate: it needs two finite numbers."],
        ["more than the corners", { coordinates: Array.from({ length: 5 }, () => [0, 0]), faces: [[0, 1, 2, 3]] }, "`cage.uvs.coordinates` holds 5 coordinates; the cage's faces have 4 corners, so it takes from 1 to 4."],
        ["none", { coordinates: [], faces: [[0, 1, 2, 3]] }, "`cage.uvs.coordinates` holds 0 coordinates; the cage's faces have 4 corners, so it takes from 1 to 4."],
        ["a face too many", { coordinates: [[0, 0]], faces: [[0, 0, 0, 0], [0, 0, 0, 0]] }, "`cage.uvs.faces` holds 2 faces; it needs one per face of the cage, 1."],
        ["a corner short", { coordinates: [[0, 0]], faces: [[0, 0, 0]] }, "`cage.uvs.faces[0]` holds 3 corners; face 0 of the cage has 4."],
        ["a coordinate that is not there", { coordinates: [[0, 0], [1, 1]], faces: [[0, 1, 2, 0]] }, "`cage.uvs.faces[0][2]` is 2; it must be a whole number from 0 to 1, the position of a coordinate."],
        ["a fraction", { coordinates: [[0, 0], [1, 1]], faces: [[0, 1, 0.5, 0]] }, "`cage.uvs.faces[0][2]` is 0.5; it must be a whole number from 0 to 1, the position of a coordinate."],
    ])("should refuse coordinates that are %s", (_, uvs, message) => {
        // Arrange
        const cage = { ...gridCage(1), uvs };

        // Act
        const checking = (): unknown => checkedCage(cage, "cage.");

        // Assert
        expect(checking).toThrow(expect.objectContaining({ property: "cage", message }));
    });
});
