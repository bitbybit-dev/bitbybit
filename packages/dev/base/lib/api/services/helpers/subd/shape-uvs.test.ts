import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { newellNormal } from "../geometry/triangulation";
import { dot3, subtract3 } from "../geometry/vectors";
import { subdBox, subdCage, subdCylinder, subdPlane, subdSphere, subdTorus } from "./create";
import { subdToMesh } from "./limit";
import type { SubdCage } from "./subd-types";

type Point2 = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;

const CENTER: Point3 = [3, -2, 5];

const cornerUvs = (cage: SubdCage, face: number): Point2[] => {
    const uvs = cage.uvs!;
    return (uvs.faces ?? cage.faces)[face]!.map((coordinate) => uvs.coordinates[coordinate]!);
};

const uvArea = (corners: readonly Point2[]): number => corners.reduce((sum, [u, v], at) => {
    const [nextU, nextV] = corners[(at + 1) % corners.length]!;
    return sum + u * nextV - nextU * v;
}, 0) / 2;

const centroidOf = (cage: SubdCage, face: number): Point3 => {
    const corners = cage.faces[face]!;
    return [0, 1, 2].map((axis) => corners.reduce((sum, point) => sum + cage.points[point]![axis]!, 0) / corners.length) as Point3;
};

const normalOf = (cage: SubdCage, face: number): Point3 => newellNormal(cage.points.flat(), cage.faces[face]!);

const readsRightWayRound = (cage: SubdCage, outwardAt: (centroid: Point3) => Point3): boolean[] =>
    cage.faces.map((_, face) => uvArea(cornerUvs(cage, face)) * dot3(normalOf(cage, face), outwardAt(centroidOf(cage, face))) < 0);

const fromCenter = (center: Point3) => (centroid: Point3): Point3 => subtract3(centroid, center);

const offTheRing = (majorRadius: number) => (centroid: Point3): Point3 => {
    const [x, y, z] = subtract3(centroid, CENTER);
    const around = Math.hypot(x, z);
    return [x - (majorRadius * x) / around, y, z - (majorRadius * z) / around];
};

const allTrue = (values: readonly boolean[]): boolean[] => values.map(() => true);

describe("the texture coordinates the subdivision shapes lay when asked", () => {
    it("should lay every face of every shape the right way round, seen from outside with v running down the image, with no face folded flat", () => {
        // Arrange
        const shapes: [SubdCage, (centroid: Point3) => Point3][] = [
            [subdBox(CENTER, { width: 4, height: 2, length: 3 }, { widthSpans: 2, heightSpans: 1, lengthSpans: 3 }, true), fromCenter(CENTER)],
            [subdPlane(CENTER, 4, 2, 2, 3, true), () => [0, 1, 0]],
            [subdCylinder(CENTER, 2, 5, 6, 2, true, true), fromCenter([CENTER[0], CENTER[1] + 2.5, CENTER[2]])],
            [subdCylinder(CENTER, 2, 5, 5, 1, false, true), fromCenter([CENTER[0], CENTER[1] + 2.5, CENTER[2]])],
            [subdSphere(CENTER, 2, 2, true), fromCenter(CENTER)],
            [subdSphere(CENTER, 2, 4, true), fromCenter(CENTER)],
            [subdTorus(CENTER, 4, 1, 8, 5, true), offTheRing(4)],
        ];

        // Act
        const readings = shapes.map(([cage, outwardAt]) => readsRightWayRound(cage, outwardAt));

        // Assert
        expect(readings).toStrictEqual(readings.map(allTrue));
    });

    it("should join the sides of a box's cross where the cross holds them together and cut it everywhere else", () => {
        // Arrange
        const cube = subdBox(CENTER, { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 }, true);

        // Act
        const front = cornerUvs(cube, 5);
        const top = cornerUvs(cube, 3);

        // Assert
        expect(cube.uvs!.coordinates).toHaveLength(14);
        expect(cube.uvs!.coordinates.every(([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1)).toBe(true);
        expect(new Set(front.map(String))).toStrictEqual(new Set(["0.25,0.375", "0.5,0.375", "0.5,0.625", "0.25,0.625"]));
        expect(new Set(top.map(String))).toStrictEqual(new Set(["0.25,0.125", "0.5,0.125", "0.5,0.375", "0.25,0.375"]));
    });

    it("should stand an image upright on a box's front, a cylinder's side and a sphere: v falls from their bottom to their top", () => {
        // Arrange
        const shapes = [
            { cage: subdBox(CENTER, { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 }, true), faces: [5] },
            { cage: subdCylinder(CENTER, 2, 5, 6, 1, true, true), faces: [0, 1, 2, 3, 4, 5] },
            { cage: subdSphere(CENTER, 2, 2, true), faces: [0, 1, 2, 3] },
        ];

        // Act
        const rises = shapes.flatMap(({ cage, faces }) => faces.map((face) => {
            const corners = cage.faces[face]!.map((point, at) => ({ y: cage.points[point]![1], v: cornerUvs(cage, face)[at]![1] })).sort((a, b) => a.y - b.y);
            return corners[0]!.v - corners.at(-1)!.v;
        }));

        // Assert
        expect(rises.every((rise) => rise > 0)).toBe(true);
    });

    it("should lay a plane's image once over it per point, its right along X and its top toward -Z", () => {
        // Arrange
        const plane = subdPlane(CENTER, 4, 2, 2, 3, true);

        // Act
        const expected = plane.points.map(([x, , z]): Point2 => [(x - CENTER[0] + 2) / 4, (z - CENTER[2] + 1) / 2]);

        // Assert
        expect(plane.uvs!.faces).toBeUndefined();
        plane.uvs!.coordinates.forEach(([u, v], at) => {
            expect(u).toBeCloseTo(expected[at]![0], 12);
            expect(v).toBeCloseTo(expected[at]![1], 12);
        });
    });

    it("should wrap a cylinder's side once with a cut at its start, and lay each capped end as a disc below it", () => {
        // Arrange
        const open = subdCylinder(CENTER, 2, 5, 6, 2, false, true);
        const capped = subdCylinder(CENTER, 2, 5, 6, 2, true, true);

        // Act
        const sideV = capped.faces.slice(0, 12).flatMap((_, face) => cornerUvs(capped, face).map(([, v]) => v));
        const ends = [12, 13].map((face) => cornerUvs(capped, face));

        // Assert
        expect(open.uvs!.coordinates).toHaveLength(7 * 3);
        expect(capped.uvs!.coordinates).toHaveLength(7 * 3 + 6 + 6);
        expect(Math.max(...sideV)).toBe(0.5);
        expect(ends.map((corners) => corners.every(([u, v]) => Math.hypot(u - (corners === ends[0] ? 0.25 : 0.75), v - 0.75) - 0.25 < 1e-12 && v >= 0.5))).toStrictEqual([true, true]);
    });

    it("should run a torus's image once round the ring and once round the tube, cut where each starts", () => {
        // Act
        const torus = subdTorus(CENTER, 4, 1, 8, 5, true);

        // Assert
        expect(torus.uvs!.coordinates).toHaveLength(9 * 6);
        expect(new Set(torus.uvs!.coordinates.map(([u]) => u)).size).toBe(9);
        expect(new Set(torus.uvs!.coordinates.map(([, v]) => v)).size).toBe(6);
    });

    it("should lay a sphere by longitude and latitude, cut along the meridian on the -X side, with the poles at the image's top and bottom", () => {
        // Arrange
        const sphere = subdSphere(CENTER, 2, 4, true);

        // Act
        const corners = sphere.faces.flatMap((points, face) => points.map((point, corner): [Point3, Point2] => [subtract3(sphere.points[point]!, CENTER), cornerUvs(sphere, face)[corner]!]));

        // Assert
        corners.forEach(([[x, y, z], [u, v]]) => {
            expect(v).toBeCloseTo(0.5 - Math.atan2(y, Math.hypot(x, z)) / Math.PI, 12);
            if (Math.hypot(x, z) > 1e-9) {
                const turn = Math.atan2(z, -x) / (2 * Math.PI);
                expect(Math.abs(u - turn - Math.round(u - turn))).toBeLessThan(1e-12);
            }
        });
        expect(corners.filter(([[x, , z]]) => Math.hypot(x, z) <= 1e-9).map(([, [, v]]) => v).sort()).toStrictEqual([0, 0, 0, 0, 1, 1, 1, 1]);
        expect(sphere.faces.every((_, face) => Math.max(...cornerUvs(sphere, face).map(([u]) => u)) - Math.min(...cornerUvs(sphere, face).map(([u]) => u)) < 0.5)).toBe(true);
    });

    it("should give cages the cage check takes and the limit surface reads, and none unless asked", () => {
        // Arrange
        const asked = [subdBox(CENTER, { width: 1, height: 1, length: 1 }, { widthSpans: 2, heightSpans: 2, lengthSpans: 2 }, true), subdPlane(CENTER, 1, 1, 2, 2, true), subdCylinder(CENTER, 1, 1, 4, 1, true, true), subdSphere(CENTER, 1, 3, true), subdTorus(CENTER, 2, 1, 4, 3, true)];
        const plain = [subdBox(CENTER, { width: 1, height: 1, length: 1 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 }), subdPlane(CENTER, 1, 1, 1, 1), subdCylinder(CENTER, 1, 1, 4, 1, true), subdSphere(CENTER, 1, 1), subdTorus(CENTER, 2, 1, 4, 3)];

        // Act
        const checked = asked.map((cage) => subdCage(cage).uvs);
        const meshes = asked.map((cage) => subdToMesh(cage, 2));

        // Assert
        expect(checked).toStrictEqual(asked.map((cage) => cage.uvs));
        expect(meshes.every((mesh) => mesh.uvs !== undefined && mesh.uvs.length === (mesh.positions.length / 3) * 2)).toBe(true);
        expect(plain.some((cage) => "uvs" in cage)).toBe(false);
    });
});
