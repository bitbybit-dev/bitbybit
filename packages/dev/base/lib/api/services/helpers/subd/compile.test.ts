import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { distanceToSegment3, vectorAt } from "../geometry/vectors";
import { subdMap, subdMapEvaluated, subdMapInto, subdSignature } from "./compile";
import { subdToMesh } from "./limit";
import { INFINITE_SHARPNESS } from "./subd.constants";
import type { SubdCage } from "./subd-types";
import { bottleCage, boxOf486, creasedEverywhere, edgesOf, expectNear, sampleTorus, trianglesOf, unitCube } from "./__test__/subd-samples";

type Point3 = Inputs.Base.Point3;

const moved = (cage: SubdCage, shift: (point: Point3, at: number) => Point3): SubdCage => ({ ...cage, points: cage.points.map(shift) });

const wobble = (point: Point3, at: number): Point3 => [point[0] + Math.sin(at), point[1] + 0.3 * Math.cos(2 * at), point[2] - 0.2 * Math.sin(3 * at)];

describe("compiled subdivision maps", () => {
    it.each([["a cube", unitCube], ["a torus", sampleTorus], ["a bottle with creases", bottleCage]])("should give rows whose weights add up to one, for %s", (_, sample) => {
        // Act
        const map = subdMap(sample(), 3);

        // Assert
        for (let row = 0; row < map.limitPointCount; row++) {
            const sum = map.weight.slice(map.rowStart[row], map.rowStart[row + 1]).reduce((total, share) => total + share, 0);
            expect(sum).toBeCloseTo(1, 12);
        }
    });

    it.each([1, 2, 3])("should give the positions and normals subdivision gives directly once the points move, at level %i", (level) => {
        // Arrange
        const cage = bottleCage();
        const map = subdMap(cage, level);
        const shifted = moved(cage, wobble);

        // Act
        const output = subdMapEvaluated(map, shifted.points.flat(), undefined);

        // Assert
        const direct = subdToMesh(shifted, level);
        const count = map.limitPointCount * 3;
        expectNear(Array.from(output.subarray(0, count)), direct.positions, 1e-10);
        expectNear(Array.from(output.subarray(count)), direct.normals!, 1e-10);
        expect(map.triangles).toEqual(direct.indices);
    });

    it("should fill the output it is given, positions first and normals after", () => {
        // Arrange
        const cage = unitCube();
        const map = subdMap(cage, 2);
        const output = new Float32Array(map.limitPointCount * 6);

        // Act
        const filled = subdMapEvaluated(map, Float64Array.from(cage.points.flat()), output);

        // Assert
        expect(filled).toBe(output);
        expect(Math.hypot(output[map.limitPointCount * 3]!, output[map.limitPointCount * 3 + 1]!, output[map.limitPointCount * 3 + 2]!)).toBeCloseTo(1, 6);
    });

    it("should keep the signature when only the points move and change it when the creases or faces do", () => {
        // Arrange
        const cage = bottleCage();

        // Act
        const signature = subdSignature(cage);

        // Assert
        expect(subdSignature(moved(cage, wobble))).toBe(signature);
        expect(subdSignature({ ...cage, creases: cage.creases!.slice(1) })).not.toBe(signature);
        expect(subdSignature({ ...cage, creases: cage.creases!.map((crease) => ({ ...crease, sharpness: 3 })) })).not.toBe(signature);
        expect(subdSignature({ ...cage, corners: ["p3"] })).not.toBe(signature);
        expect(subdSignature(sampleTorus())).not.toBe(signature);
        expect(subdMap(cage, 2).signature).toBe(signature);
    });

    it("should refuse a map that is not one, too few points and too short an output", () => {
        // Arrange
        const cage = unitCube();
        const map = subdMap(cage, 1);

        // Act & Assert
        expect(() => subdMapEvaluated({ ...map, rowStart: map.rowStart.slice(1) }, cage.points.flat(), undefined)).toThrow(expect.objectContaining({ property: "map" }));
        expect(() => subdMapEvaluated({ ...map, level: 0 }, cage.points.flat(), undefined)).toThrow(/has no signature or no level/);
        expect(() => subdMapEvaluated({ ...map, triangles: undefined }, cage.points.flat(), undefined)).toThrow(/has no list of triangles/);
        expect(() => subdMapEvaluated(null, cage.points.flat(), undefined)).toThrow(/is not an object/);
        expect(() => subdMapEvaluated(map, cage.points.flat().slice(3), undefined)).toThrow(expect.objectContaining({ property: "points" }));
        expect(() => subdMapEvaluated(map, cage.points.flat(), new Float64Array(6))).toThrow(expect.objectContaining({ property: "output" }));
    });

    it("should refuse a level whose map would be too large", () => {
        // Act & Assert
        expect(() => subdMap(boxOf486(), 5)).toThrow(expect.objectContaining({ property: "level" }));
    });

    it("should redraw a box cage of 486 faces at level 3, positions and normals, under a ceiling only a slower kind of algorithm would cross", () => {
        // Arrange
        const cage = boxOf486();
        const map = subdMap(cage, 3);
        const points = Float64Array.from(moved(cage, wobble).points.flat());
        const output = new Float32Array(map.limitPointCount * 6);
        const runs = 20;
        subdMapInto(map, points, output);

        // Act
        const start = performance.now();
        for (let run = 0; run < runs; run++) {
            subdMapInto(map, points, output);
        }
        const perRun = (performance.now() - start) / runs;

        // Assert
        expect(map.limitPointCount).toBe(31106);
        expect(perRun).toBeLessThan(100);
    });
});

const TRIANGLE_CORNERS = 3;
const TRIANGLES_PER_QUAD = 2;
const QUADS_PER_QUAD_SPLIT = 4;
const SEGMENTS_PER_SEGMENT_SPLIT = 2;
const AXES = [0, 1, 2];
const STRAIGHT_LINE_TOLERANCE = 1e-12;
const SHARP_CUBE_LEVEL = 3;
const BOTTLE_MAP_LEVEL = 2;

const triangleBesidePentagon = (): SubdCage => ({ points: [[0, 0, 0], [1, -1, 0], [2, 0, 0], [2, 1, 0], [1, 2, 0], [0, 1, 0]], faces: [[0, 1, 2], [0, 2, 3, 4, 5]] });

const sharpCube = (): SubdCage => {
    const cube = unitCube();
    return { ...cube, creases: creasedEverywhere(cube, INFINITE_SHARPNESS), corners: [...cube.pointIds!] };
};

const trianglesOwnedPerFace = (cage: SubdCage, level: number): number[] => cage.faces.map((face) => TRIANGLES_PER_QUAD * face.length * QUADS_PER_QUAD_SPLIT ** (level - 1));

const runsOf = (owners: readonly number[]): number[][] => owners.reduce((runs: number[][], owner, at) => (at > 0 && owners[at - 1] === owner ? [...runs.slice(0, -1), [owner, runs[runs.length - 1]![1]! + 1]] : [...runs, [owner, 1]]), []);

const edgeKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

const pairsAlong = (line: readonly number[]): [number, number][] => line.slice(1).map((point, at): [number, number] => [line[at]!, point]);

const lowerEndFirst = ([a, b]: [number, number]): number[] => [Math.min(a, b), Math.max(a, b)];

const sideOf = (point: readonly number[]): string => {
    const axis = point.reduce((widest, value, at) => (Math.abs(value) > Math.abs(point[widest]!) ? at : widest), 0);
    return `${point[axis]! < 0 ? "-" : "+"}${axis}`;
};

const pointsAlongEdgeAt = (level: number): number => SEGMENTS_PER_SEGMENT_SPLIT ** level + 1;

const middleOf = (points: readonly (readonly number[])[]): number[] => AXES.map((axis) => points.reduce((sum, point) => sum + point[axis]!, 0) / points.length);

describe("the cage faces and edges of a compiled map", () => {
    it.each([
        ["a box", unitCube, 1],
        ["a box", unitCube, 3],
        ["a triangle beside a pentagon", triangleBesidePentagon, 1],
        ["a triangle beside a pentagon", triangleBesidePentagon, 2],
    ])("should give each face of %s one run of triangles, two per quad its corners make, at level %i", (_, sample, level) => {
        // Arrange
        const cage = sample();

        // Act
        const map = subdMap(cage, level);

        // Assert
        expect(map.triangleFaces).toHaveLength(map.triangles.length / TRIANGLE_CORNERS);
        expect(runsOf(map.triangleFaces)).toEqual(trianglesOwnedPerFace(cage, level).map((count, face) => [face, count]));
    });

    it("should place every triangle of a box's limit mesh on the side of the cage face it names", () => {
        // Arrange
        const cube = unitCube();
        const map = subdMap(cube, SHARP_CUBE_LEVEL);

        // Act
        const positions = subdMapEvaluated(map, cube.points.flat(), undefined);

        // Assert
        const faceSides = cube.faces.map((face) => sideOf(middleOf(face.map((point) => cube.points[point]!))));
        const triangleSides = trianglesOf(map.triangles).map((corners) => sideOf(middleOf(corners.map((corner) => vectorAt(positions, corner)))));
        expect(triangleSides).toEqual(map.triangleFaces.map((face) => faceSides[face]));
    });

    it.each([
        ["a box", unitCube, 1],
        ["a bottle with creases", bottleCage, 3],
        ["a triangle beside a pentagon", triangleBesidePentagon, 2],
    ])("should give %s one line per cage edge at level %i, from its lower cage point to the other, each step along an edge of a triangle", (_, sample, level) => {
        // Arrange
        const cage = sample();

        // Act
        const map = subdMap(cage, level);

        // Assert
        const triangleEdges = new Set(trianglesOf(map.triangles).flatMap(([a, b, c]) => [edgeKey(a!, b!), edgeKey(b!, c!), edgeKey(c!, a!)]));
        expect(map.edgeLines.map((line) => [line[0], line[line.length - 1]])).toEqual(edgesOf(cage).map(lowerEndFirst));
        expect(new Set(map.edgeLines.map((line) => line.length))).toEqual(new Set([pointsAlongEdgeAt(level)]));
        expect(map.edgeLines.flatMap(pairsAlong).filter(([a, b]) => !triangleEdges.has(edgeKey(a, b)))).toEqual([]);
    });

    it("should run every edge line straight between its corners on a cube whose edges are all infinitely sharp and whose corners are held", () => {
        // Arrange
        const cube = sharpCube();
        const map = subdMap(cube, SHARP_CUBE_LEVEL);

        // Act
        const positions = subdMapEvaluated(map, cube.points.flat(), undefined);

        // Assert
        const offTheirEdges = map.edgeLines.flatMap((line) => {
            const [start, end] = [cube.points[line[0]!]!, cube.points[line[line.length - 1]!]!];
            return line.map((point) => distanceToSegment3(vectorAt(positions, point), start, end));
        });
        expect(offTheirEdges).toHaveLength(map.edgeLines.length * pointsAlongEdgeAt(SHARP_CUBE_LEVEL));
        expect(Math.max(...offTheirEdges)).toBeLessThan(STRAIGHT_LINE_TOLERANCE);
    });

    it("should evaluate a map without its triangle faces and edge lines as it evaluates the whole map", () => {
        // Arrange
        const cage = bottleCage();
        const map = subdMap(cage, BOTTLE_MAP_LEVEL);
        const listsOnly = new Set(["triangleFaces", "edgeLines"]);
        const withoutLists = Object.fromEntries(Object.entries(map).filter(([key]) => !listsOnly.has(key)));

        // Act
        const output = subdMapEvaluated(withoutLists, cage.points.flat(), undefined);

        // Assert
        expect(Array.from(output)).toEqual(Array.from(subdMapEvaluated(map, cage.points.flat(), undefined)));
    });
});
