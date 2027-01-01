import { describe, it, expect, beforeAll } from "vitest";
import { GeometryHelper } from "./geometry-helper";
import { MathBitByBit } from "./math";
import { Point } from "./point";
import { Polyline } from "./polyline";
import { Transforms } from "./transforms";
import { Vector } from "./vector";
import * as Inputs from "../inputs";
import { MeshBitByBit } from "./mesh";
import { TOLERANCE, UnitTestHelper } from "../unit-test-helper";
import { Line } from "./line";
import { Lists } from "./lists";
import { InputError } from "../kernel-calls";

describe("Mesh unit tests", () => {
    const uh = new UnitTestHelper();

    let geometryHelper: GeometryHelper;
    let math: MathBitByBit;
    let vector: Vector;
    let transforms: Transforms;
    let point: Point;
    let line: Line;
    let lists: Lists;
    let polyline: Polyline;
    let meshBitByBit: MeshBitByBit;


    beforeAll(() => {
        geometryHelper = new GeometryHelper();
        math = new MathBitByBit();
        vector = new Vector(math, geometryHelper);
        transforms = new Transforms(vector, math);
        lists = new Lists();
        point = new Point(geometryHelper, transforms, vector, lists);
        line = new Line(vector, point, geometryHelper);
        polyline = new Polyline(vector, point, line, geometryHelper);
        meshBitByBit = new MeshBitByBit(vector, polyline);
    });

    const xyPlane: Inputs.Base.TrianglePlane3 = { normal: [0, 0, 1], d: 0 };
    const xyPlaneOffset: Inputs.Base.TrianglePlane3 = { normal: [0, 0, 1], d: 5 };
    const slantedPlane: Inputs.Base.TrianglePlane3 = { normal: uh.vector.normalized({ vector: [1, 1, 1] }) as Inputs.Base.Vector3, d: 0 };

    const triXY1: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
    const triXY2: Inputs.Base.Triangle3 = [[2, 0, 0], [3, 0, 0], [2, 1, 0]];
    const triXYOffset: Inputs.Base.Triangle3 = [[0, 0, 5], [1, 0, 5], [0, 1, 5]];
    const triXZ: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 0, 0], [0, 0, 1]];
    const triSlanted: Inputs.Base.Triangle3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const triDegenerateCollinear: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 1, 1], [2, 2, 2]];
    const triDegenerateCoincident: Inputs.Base.Triangle3 = [[0, 0, 0], [0, 0, 0], [1, 1, 1]];

    describe("signedDistanceToPlane", () => {
        it("should return 0 for a point on the plane", () => {
            const p: Inputs.Base.Point3 = [10, 20, 0];
            const dist = meshBitByBit.signedDistanceToPlane({ point: p, plane: xyPlane });
            expect(dist).toBeCloseTo(0, TOLERANCE);
        });

        it("should return positive distance for point on normal side", () => {
            const p: Inputs.Base.Point3 = [5, 5, 3];
            const dist = meshBitByBit.signedDistanceToPlane({ point: p, plane: xyPlane });
            expect(dist).toBeCloseTo(3, TOLERANCE);
        });

        it("should return negative distance for point on opposite side", () => {
            const p: Inputs.Base.Point3 = [5, 5, -2];
            const dist = meshBitByBit.signedDistanceToPlane({ point: p, plane: xyPlane });
            expect(dist).toBeCloseTo(-2, TOLERANCE);
        });

        it("should work for offset planes", () => {
            const p: Inputs.Base.Point3 = [1, 1, 7];
            const dist = meshBitByBit.signedDistanceToPlane({ point: p, plane: xyPlaneOffset });
            expect(dist).toBeCloseTo(2, TOLERANCE);
        });

        it("should work for slanted planes", () => {
            const p: Inputs.Base.Point3 = [1, 1, 1];
            const dist = meshBitByBit.signedDistanceToPlane({ point: p, plane: slantedPlane });
            expect(dist).toBeCloseTo(Math.sqrt(3), TOLERANCE);
        });
    });

    describe("closestPointOnTriangle", () => {
        it("should give the foot of a point above the face with the weight of each corner", () => {
            // Act
            const nearest = meshBitByBit.closestPointOnTriangle({ point: [0.25, 0.25, 2], triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] });

            // Assert
            uh.expectPointCloseTo(nearest.point, [0.25, 0.25, 0]);
            uh.expectPointCloseTo(nearest.weights, [0.5, 0.25, 0.25]);
        });

        it("should refuse a point or a corner that is not three finite numbers", () => {
            // Act & Assert
            expect(() => meshBitByBit.closestPointOnTriangle({ point: [Number.NaN, 0, 0], triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] })).toThrow(InputError);
            expect(() => meshBitByBit.closestPointOnTriangle({ point: [0, 0, 1], triangle: [[0, 0, 0], [Infinity, 0, 0], [0, 1, 0]] })).toThrow(InputError);
        });

        it("should give the nearest point of an edge for a point beyond it", () => {
            // Act
            const nearest = meshBitByBit.closestPointOnTriangle({ point: [1, 1, 5], triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] });

            // Assert
            uh.expectPointCloseTo(nearest.point, [0.5, 0.5, 0]);
            uh.expectPointCloseTo(nearest.weights, [0, 0.5, 0.5]);
        });
    });

    describe("calculateTrianglePlane", () => {
        it("should calculate plane for simple XY triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triXY1 });
            uh.expectPlaneCloseTo(plane, xyPlane);
        });

        it("should calculate plane for offset XY triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triXYOffset });
            uh.expectPlaneCloseTo(plane, xyPlaneOffset);
        });

        it("should calculate plane for XZ triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triXZ });
            const expectedPlane: Inputs.Base.TrianglePlane3 = { normal: [0, -1, 0], d: 0 };
            uh.expectPlaneCloseTo(plane, expectedPlane);
        });

        it("should calculate plane for slanted triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triSlanted });
            const expectedNormal = vector.normalized({ vector: [1, 1, 1] }) as Inputs.Base.Vector3;
            const expectedD = vector.dot({ first: expectedNormal, second: [1, 0, 0] });
            const expectedPlane: Inputs.Base.TrianglePlane3 = { normal: expectedNormal, d: expectedD };
            uh.expectPlaneCloseTo(plane, expectedPlane);
        });

        it("should return undefined for degenerate collinear triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triDegenerateCollinear });
            expect(plane).toBeUndefined();
        });

        it("should return undefined for degenerate coincident triangle", () => {
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triDegenerateCoincident });
            expect(plane).toBeUndefined();
        });

        it("should return undefined for triangle degenerate within tolerance", () => {
            const tolerance = 1e-7;
            const smallDist = tolerance * 0.1;
            const triDegenWithinTol: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 0, 0], [2, smallDist, 0]];
            const planeDegen = meshBitByBit.calculateTrianglePlane({ triangle: triDegenWithinTol, tolerance: tolerance });
            expect(planeDegen).toBeUndefined();
        });

        it("should calculate plane for triangle near-degenerate but outside tolerance", () => {
            const tolerance = 1e-7;
            const deviation = tolerance;
            const triBarelyValid: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 0, 0], [2, deviation, 0]];
            const plane = meshBitByBit.calculateTrianglePlane({ triangle: triBarelyValid, tolerance: tolerance });

            expect(plane).toBeDefined();
            if (plane) {
                const normalMagnitude = Math.sign(plane.normal[2]);
                uh.expectPointCloseTo(plane.normal, [0, 0, 1 * normalMagnitude]);
                expect(plane.d).toBeCloseTo(0, TOLERANCE);
            }
        });

        it("should return undefined for the second degenerate case within tolerance", () => {
            const degenTol = 1e-3;
            const triDegenWithinTol2: Inputs.Base.Triangle3 = [[0, 0, 0], [1, 0, 0], [2, degenTol * 0.1, 0]];
            const planeDegen = meshBitByBit.calculateTrianglePlane({ triangle: triDegenWithinTol2, tolerance: degenTol });
            expect(planeDegen).toBeUndefined();
        });
    });

    describe("triangleTriangleIntersection", () => {
        it("should return undefined for far-apart triangles", () => {
            const triFar: Inputs.Base.Triangle3 = [[10, 10, 10], [11, 10, 10], [10, 11, 10]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triFar });
            expect(result).toBeUndefined();
        });

        it("should return undefined for parallel, non-coplanar triangles", () => {
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triXYOffset });
            expect(result).toBeUndefined();
        });

        it("should return undefined if one triangle is fully \"above\" the others plane", () => {
            const triPlaneSep: Inputs.Base.Triangle3 = [[-1, 0, 0], [-1, 1, 0], [-1, 0, 1]];
            const triPositiveX: Inputs.Base.Triangle3 = [[1, 0, 0], [1, 1, 0], [1, 0, 1]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triPlaneSep, triangle2: triPositiveX });
            expect(result).toBeUndefined();
        });

        it("should return undefined for coplanar triangles (explicitly not handled)", () => {
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triXY2 });
            expect(result).toBeUndefined();
        });

        it("should return undefined for degenerate input triangles", () => {
            const result1 = meshBitByBit.triangleTriangleIntersection({ triangle1: triDegenerateCollinear, triangle2: triXY1 });
            const result2 = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triDegenerateCoincident });
            expect(result1).toBeUndefined();
            expect(result2).toBeUndefined();
        });

        it("should return undefined for triangles touching at an edge", () => {
            const triTouchingEdge: Inputs.Base.Triangle3 = [[1, 0, 0], [1, 1, 0], [0, 0, 0]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triTouchingEdge });
            expect(result).toBeUndefined();
        });

        it("should return undefined for triangles touching at a vertex", () => {
            const triTouchingVertex: Inputs.Base.Triangle3 = [[0, 0, 0], [-1, 0, 0], [0, -1, 0]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triTouchingVertex });
            expect(result).toBeUndefined();
        });

        it("should return correct segment for simple orthogonal intersection (XY and XZ)", () => {
            const expectedSegment: Inputs.Base.Segment3 = [[0, 0, 0], [1, 0, 0]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triXZ });
            uh.expectSegmentCloseTo(result, expectedSegment);
        });

        it("should return correct segment for shifted orthogonal intersection", () => {
            const triXZ_Shifted: Inputs.Base.Triangle3 = [[0.5, 0, 0], [1.5, 0, 0], [0.5, 0, 1]];
            const expectedSegment: Inputs.Base.Segment3 = [[0.5, 0, 0], [1.0, 0, 0]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: triXY1, triangle2: triXZ_Shifted });
            uh.expectSegmentCloseTo(result, expectedSegment);
        });

        it("should return correct segment for piercing intersection", () => {
            const triPiercing: Inputs.Base.Triangle3 = [[1, -1, -1], [1, 1, 1], [1, 3, -1]];
            const expectedSegment: Inputs.Base.Segment3 = [[1, 0, 0], [1, 1, 0]];
            const result = meshBitByBit.triangleTriangleIntersection({ triangle1: [[0, 0, 0], [2, 0, 0], [0, 2, 0]], triangle2: triPiercing });
            uh.expectSegmentCloseTo(result, expectedSegment);
        });

    });

    const cube1Tris: Inputs.Base.Triangle3[] = [
        [[1, -1, -1], [1, 1, -1], [1, 1, 1]], [[1, -1, -1], [1, 1, 1], [1, -1, 1]],
        [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1]], [[-1, -1, -1], [-1, 1, 1], [-1, 1, -1]],
        [[-1, -1, 1], [1, -1, 1], [1, 1, 1]], [[-1, -1, 1], [1, 1, 1], [-1, 1, 1]],
        [[-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[-1, -1, -1], [1, 1, -1], [1, -1, -1]],
        [[-1, 1, -1], [-1, 1, 1], [1, 1, 1]], [[-1, 1, -1], [1, 1, 1], [1, 1, -1]],
        [[-1, -1, -1], [1, -1, -1], [1, -1, 1]], [[-1, -1, -1], [1, -1, 1], [-1, -1, 1]],
    ];
    const cube2Tris: Inputs.Base.Triangle3[] = cube1Tris.map(tri => tri.map(p => [p[0] + 1.5, p[1], p[2]]) as Inputs.Base.Triangle3);
    const cube3Tris: Inputs.Base.Triangle3[] = cube1Tris.map(tri => tri.map(p => [p[0] + 5, p[1], p[2]]) as Inputs.Base.Triangle3);

    describe("meshMeshIntersectionSegments", () => {


        it("should return an empty array for non-intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionSegments({ mesh1: cube1Tris, mesh2: cube3Tris, tolerance: TOLERANCE });
            expect(result).toEqual([]);
        });

        it("should return intersection segments for intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionSegments({ mesh1: cube1Tris, mesh2: cube2Tris });
            expect(result.length).toBe(24);
        });

        it("should handle empty mesh inputs", () => {
            const result1 = meshBitByBit.meshMeshIntersectionSegments({ mesh1: [], mesh2: cube2Tris });
            const result2 = meshBitByBit.meshMeshIntersectionSegments({ mesh1: cube1Tris, mesh2: [] });
            const result3 = meshBitByBit.meshMeshIntersectionSegments({ mesh1: [], mesh2: [] });
            expect(result1).toEqual([]);
            expect(result2).toEqual([]);
            expect(result3).toEqual([]);
        });
    });
    describe("meshMeshIntersectionPolylines", () => {
        const intersectionTolerance = 1e-6;

        it("should return an empty array for non-intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: cube1Tris, mesh2: cube3Tris, tolerance: intersectionTolerance });
            expect(result).toEqual([]);
        });

        it("should return intersection polylines for intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: cube1Tris, mesh2: cube2Tris });
            expect(result.length).toBe(4);
        });

        it("should handle empty mesh inputs", () => {
            const result1 = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: [], mesh2: cube2Tris, tolerance: intersectionTolerance });
            const result2 = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: cube1Tris, mesh2: [], tolerance: intersectionTolerance });
            const result3 = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: [], mesh2: [], tolerance: intersectionTolerance });
            expect(result1).toEqual([]);
            expect(result2).toEqual([]);
            expect(result3).toEqual([]);
        });

    });

    describe("meshMeshIntersectionPoints", () => {
        const intersectionTolerance = 1e-6;

        it("should return an empty array for non-intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube3Tris, tolerance: intersectionTolerance });
            expect(result).toEqual([]);
        });

        it("should return intersection points for intersecting meshes", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            expect(result.length).toBe(4);
            expect(result).toEqual([
                [
                    [1, -0.5, -1],
                    [1, 1, -1],
                    [1, 1, -0.5],
                    [1, 1, 1],
                    [1, -0.5, 1],
                    [1, -1, 1],
                    [1, -1, -0.5],
                    [1, -1, -1],
                    [1, -0.5, -1]
                ],
                [
                    [0.5, 0.5, 1], [0.5, -1, 1],
                    [1, -1, 1], [0.5, -1, 1],
                    [0.5, -1, 0.5], [0.5, -1, -1],
                    [0.5, 0.5, -1], [0.5, 1, -1],
                    [1, 1, -1], [0.5, 1, -1],
                    [0.5, 1, 0.5], [0.5, 1, 1],
                    [0.5, 0.5, 1]
                ],
                [[1, 1, 1], [0.5, 1, 1], [1, 1, 1]],
                [[1, -1, -1], [0.5, -1, -1], [1, -1, -1]]
            ]);
        });

        it("should return arrays of points for each polyline", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            result.forEach(pointArray => {
                expect(Array.isArray(pointArray)).toBe(true);
                expect(pointArray.length).toBeGreaterThan(0);
                pointArray.forEach(point => {
                    expect(point.length).toBe(3);
                    expect(typeof point[0]).toBe("number");
                    expect(typeof point[1]).toBe("number");
                    expect(typeof point[2]).toBe("number");
                });
            });
        });

        it("should include closing point for closed polylines", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            result.forEach(pointArray => {
                if (pointArray.length > 1) {
                    const firstPoint = pointArray[0]!;
                    const lastPoint = pointArray[pointArray.length - 1]!;
                    const isClosed =
                        Math.abs(firstPoint[0] - lastPoint[0]) < intersectionTolerance &&
                        Math.abs(firstPoint[1] - lastPoint[1]) < intersectionTolerance &&
                        Math.abs(firstPoint[2] - lastPoint[2]) < intersectionTolerance;
                    expect(isClosed).toBe(true);
                }
            });
        });

        it("should handle empty mesh inputs", () => {
            const result1 = meshBitByBit.meshMeshIntersectionPoints({ mesh1: [], mesh2: cube2Tris, tolerance: intersectionTolerance });
            const result2 = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: [], tolerance: intersectionTolerance });
            const result3 = meshBitByBit.meshMeshIntersectionPoints({ mesh1: [], mesh2: [], tolerance: intersectionTolerance });
            expect(result1).toEqual([]);
            expect(result2).toEqual([]);
            expect(result3).toEqual([]);
        });

        it("should return points that lie on intersection plane X=0.5", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            result.forEach(pointArray => {
                pointArray.forEach(point => {
                    const xIsValid = Math.abs(point[0] - 0.5) < 0.01 || Math.abs(point[0] - 1) < 0.01;
                    expect(xIsValid).toBe(true);
                });
            });
        });

        it("should return points within the Y and Z bounds of both cubes", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            result.forEach(pointArray => {
                pointArray.forEach(point => {
                    expect(point[1]).toBeGreaterThanOrEqual(-1 - intersectionTolerance);
                    expect(point[1]).toBeLessThanOrEqual(1 + intersectionTolerance);
                    expect(point[2]).toBeGreaterThanOrEqual(-1 - intersectionTolerance);
                    expect(point[2]).toBeLessThanOrEqual(1 + intersectionTolerance);
                });
            });
        });

        it("should produce more points than polylines (due to closing point)", () => {
            const polylines = meshBitByBit.meshMeshIntersectionPolylines({ mesh1: cube1Tris, mesh2: cube2Tris });
            const points = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });

            expect(points.length).toBe(polylines.length);

            for (let i = 0; i < polylines.length; i++) {
                if (polylines[i]!.isClosed) {
                    expect(points[i]!.length).toBe(polylines[i]!.points.length + 1);
                } else {
                    expect(points[i]!.length).toBe(polylines[i]!.points.length);
                }
            }
        });

        it("should handle single triangle meshes that intersect", () => {
            const singleTri1: Inputs.Base.Triangle3[] = [[[0, 0, 0], [2, 0, 0], [0, 2, 0]]];
            const singleTri2: Inputs.Base.Triangle3[] = [[[0, 0, 0], [2, 0, 0], [0, 0, 2]]];
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: singleTri1, mesh2: singleTri2 });
            expect(result.length).toBe(1);
            expect(result[0]!.length).toBe(2);
        });

        it("should return points as valid 3D coordinates", () => {
            const result = meshBitByBit.meshMeshIntersectionPoints({ mesh1: cube1Tris, mesh2: cube2Tris });
            result.forEach(pointArray => {
                pointArray.forEach(point => {
                    expect(Number.isFinite(point[0])).toBe(true);
                    expect(Number.isFinite(point[1])).toBe(true);
                    expect(Number.isFinite(point[2])).toBe(true);
                    expect(Number.isNaN(point[0])).toBe(false);
                    expect(Number.isNaN(point[1])).toBe(false);
                    expect(Number.isNaN(point[2])).toBe(false);
                });
            });
        });
    });

    describe("two triangles that cannot cross", () => {
        it("should find no segment between two triangles on parallel planes", () => {
            const lower: Inputs.Base.Triangle3 = [[0, 0, 0], [4, 0, 0], [0, 4, 0]];
            const upper: Inputs.Base.Triangle3 = [[0, 0, 1], [4, 0, 1], [0, 4, 1]];

            // Act
            const segment = meshBitByBit.triangleTriangleIntersection({ triangle1: lower, triangle2: upper, tolerance: 1e-7 });

            // Assert
            expect(segment).toBeUndefined();
        });

        it("should find no segment between two triangles lying in the same plane", () => {
            const first: Inputs.Base.Triangle3 = [[0, 0, 0], [4, 0, 0], [0, 4, 0]];
            const second: Inputs.Base.Triangle3 = [[1, 1, 0], [5, 1, 0], [1, 5, 0]];

            // Act
            const segment = meshBitByBit.triangleTriangleIntersection({ triangle1: first, triangle2: second, tolerance: 1e-7 });

            // Assert
            expect(segment).toBeUndefined();
        });

        it("should find no segment where two triangles only touch at a point", () => {
            const first: Inputs.Base.Triangle3 = [[0, 0, 0], [4, 0, 0], [0, 4, 0]];
            const second: Inputs.Base.Triangle3 = [[0, 0, 0], [0, 0, 4], [-4, 0, 0]];

            // Act
            const segment = meshBitByBit.triangleTriangleIntersection({ triangle1: first, triangle2: second, tolerance: 1e-7 });

            // Assert
            expect(segment).toBeUndefined();
        });
    });

    describe("triangulatePolygon", () => {
        it("should cut a square into two triangles facing the way it turns", () => {
            // Act
            const triangles = meshBitByBit.triangulatePolygon({ points: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]] });

            // Assert
            expect(triangles).toEqual([[[0, 0, 0], [4, 0, 0], [4, 4, 0]], [[0, 0, 0], [4, 4, 0], [0, 4, 0]]]);
        });

        it("should leave a hole open and cover the rest once, keeping every corner", () => {
            // Arrange
            const outline: Inputs.Base.Point3[] = [[0, 0, 0], [0, 4, 4], [0, 0, 8]];
            const hole: Inputs.Base.Point3[] = [[0, 1, 3], [0, 1, 5], [0, 2, 4]];

            // Act
            const triangles = meshBitByBit.triangulatePolygon({ points: outline, holes: [hole] });
            const area = triangles.reduce((sum, [a, b, c]) => {
                const n = vector.cross({ first: vector.sub({ first: b, second: a }), second: vector.sub({ first: c, second: a }) });
                return sum + vector.length({ vector: n as Inputs.Base.Vector3 }) / 2;
            }, 0);
            const corners = new Set(triangles.flat().map((corner) => corner.join(",")));

            // Assert
            expect(area).toBeCloseTo(16 - 1, 12);
            expect(corners.size).toBe(6);
            expect(triangles.every(([a, b, c]) => (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]) >= 0)).toBe(true);
        });

        it("should give new points, nothing for fewer than three corners, and leave the input as it was", () => {
            // Arrange
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];

            // Act
            const triangles = meshBitByBit.triangulatePolygon({ points });
            const none = meshBitByBit.triangulatePolygon({ points: [[0, 0, 0], [1, 0, 0]], holes: [] });

            // Assert
            expect(triangles).toEqual([points]);
            expect(triangles[0]![0]).not.toBe(points[0]);
            expect(none).toEqual([]);
            expect(points).toEqual([[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
        });
    });

    describe("triangulateLoops", () => {
        const outer: Inputs.Base.Point3[] = [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [-2, 2, 0]];
        const inner: Inputs.Base.Point3[] = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
        const areaOf = (triangles: Inputs.Base.Mesh3): number => triangles.reduce((sum, [a, b, c]) => {
            const n = vector.cross({ first: vector.sub({ first: b, second: a }), second: vector.sub({ first: c, second: a }) });
            return sum + n[2]! / 2;
        }, 0);

        it("should fill the ring between two loops under the even-odd rule it takes by default", () => {
            // Act
            const ring = meshBitByBit.triangulateLoops({ loops: [inner, outer] });

            // Assert
            expect(areaOf(ring)).toBeCloseTo(12, 12);
            expect(ring.every(([a, b, c]) => [a, b, c].some(([x, y]) => Math.abs(x) > 1 || Math.abs(y) > 1))).toBe(true);
        });

        it("should fill both loops solid under the non-zero rule when they run the same way", () => {
            // Act
            const solid = meshBitByBit.triangulateLoops({ loops: [outer, inner], fillRule: Inputs.Base.loopFillRuleEnum.nonZero });

            // Assert
            expect(areaOf(solid)).toBeCloseTo(16, 12);
        });

        it("should refuse a fill rule it does not know, the helper's own spelling included", () => {
            // Act
            const lower = (): Inputs.Base.Mesh3 => meshBitByBit.triangulateLoops({ loops: [outer, inner], fillRule: "nonzero" as Inputs.Base.loopFillRuleEnum });

            // Assert
            expect(lower).toThrow("`fillRule` is nonzero, which is none of evenOdd, nonZero.");
        });

        it("should give new points and leave the loops as they were", () => {
            // Arrange
            const loops = [outer, inner];
            const before = JSON.stringify(loops);

            // Act
            const ring = meshBitByBit.triangulateLoops({ loops });

            // Assert
            expect(ring.flat().some((corner) => corner === outer[0] || corner === inner[0])).toBe(false);
            expect(JSON.stringify(loops)).toBe(before);
        });
    });

    describe("signedVolume", () => {
        const cube: Inputs.Base.Mesh3 = [
            [[0, 0, 0], [0, 1, 0], [1, 1, 0]], [[0, 0, 0], [1, 1, 0], [1, 0, 0]],
            [[0, 0, 1], [1, 0, 1], [1, 1, 1]], [[0, 0, 1], [1, 1, 1], [0, 1, 1]],
            [[0, 0, 0], [1, 0, 0], [1, 0, 1]], [[0, 0, 0], [1, 0, 1], [0, 0, 1]],
            [[0, 1, 0], [0, 1, 1], [1, 1, 1]], [[0, 1, 0], [1, 1, 1], [1, 1, 0]],
            [[0, 0, 0], [0, 0, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 1], [0, 1, 0]],
            [[1, 0, 0], [1, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1], [1, 0, 1]],
        ];

        it("should measure a closed mesh facing outwards as positive and one facing inwards as negative", () => {
            // Act
            const outward = meshBitByBit.signedVolume({ mesh: cube });
            const inward = meshBitByBit.signedVolume({ mesh: cube.map(([a, b, c]) => [a, c, b]) });

            // Assert
            expect(outward).toBeCloseTo(1, 14);
            expect(inward).toBeCloseTo(-1, 14);
        });

        it("should measure an empty mesh as holding nothing", () => {
            // Act
            const volume = meshBitByBit.signedVolume({ mesh: [] });

            // Assert
            expect(volume).toBe(0);
        });
    });

    describe("surfaceArea", () => {
        const step: Inputs.Base.Mesh3 = [[[0, 0, 0], [2, 0, 0], [2, 3, 0]], [[2, 0, 0], [2, 0, 4], [2, 3, 0]]];

        it("should add up the triangles of an open mesh, and count one drawn twice twice", () => {
            // Act
            const areas = [step, [...step, step[0]!]].map((mesh) => meshBitByBit.surfaceArea({ mesh }));

            // Assert
            expect(areas).toEqual([9, 12]);
        });

        it("should measure an empty mesh and a triangle without an area as nothing", () => {
            // Act
            const areas = [[], [[[0, 0, 0], [1, 1, 1], [3, 3, 3]]] satisfies Inputs.Base.Mesh3].map((mesh) => meshBitByBit.surfaceArea({ mesh }));

            // Assert
            expect(areas).toEqual([0, 0]);
        });
    });

    describe("planeSection", () => {
        const across: Inputs.Base.Mesh3 = [[[0, 0, 0], [2, 0, 0], [0, 2, 0]], [[0, 0, 0], [0, 2, 0], [0, 0, 2]]];

        it("should give the outline of a mesh with the points as they lie on the plane, wherever on it the plane is given from", () => {
            // Act
            const outlines = meshBitByBit.planeSection({ mesh: across, origin: [40, 1, -7], normal: [0, 5, 0] });

            // Assert
            expect(outlines).toEqual([{ points: [[1, 1, 0], [0, 1, 0], [0, 1, 1]], isClosed: false }]);
        });

        it("should mark the outlines of a closed mesh as closed, which fill to the area the plane cuts", () => {
            // Arrange
            const ball = meshBitByBit.icosphere({ center: [1, 2, 3], radius: 5, detail: 4 });

            // Act
            const outlines = meshBitByBit.planeSection({ mesh: ball, origin: [1, 2, 6], normal: [0, 0, 1] });

            // Assert
            expect(outlines.map(({ isClosed }) => isClosed)).toEqual([true]);
            expect(meshBitByBit.surfaceArea({ mesh: meshBitByBit.triangulateLoops({ loops: outlines.map(({ points }) => points) }) }) / (16 * Math.PI)).toBeCloseTo(1, 1);
        });

        it("should give nothing for an empty mesh", () => {
            // Act
            const outlines = meshBitByBit.planeSection({ mesh: [], origin: [0, 0, 0], normal: [0, 1, 0] });

            // Assert
            expect(outlines).toEqual([]);
        });

        it.each<[string, Partial<Inputs.Mesh.MeshPlaneDto>, string]>([
            ["a normal without a length", { normal: [0, 0, 0] }, "normal"],
            ["a normal that is no vector", { normal: [1, Number.NaN, 0] }, "normal"],
            ["an origin that is no point", { origin: [0, 0, Number.NaN] }, "origin"],
        ])("should refuse %s", (_, wrong, property) => {
            // Act & Assert
            expect(() => meshBitByBit.planeSection({ mesh: across, origin: [0, 0, 0], normal: [0, 1, 0], ...wrong })).toThrow(`\`${property}\``);
        });
    });

    describe("rayHit", () => {
        const square: Inputs.Base.Mesh3 = [[[0, 0, 0], [2, 0, 0], [2, 2, 0]], [[0, 0, 0], [2, 2, 0], [0, 2, 0]]];

        it("should find the nearest of several triangles, with its number and the distance", () => {
            // Arrange
            const mesh: Inputs.Base.Mesh3 = [...square, ...square.map((triangle) => triangle.map(([x, y]): Inputs.Base.Point3 => [x, y, 3]) as Inputs.Base.Triangle3)];

            // Act
            const hits = [
                meshBitByBit.rayHit({ mesh, origin: [0.5, 1.5, 10], direction: [0, 0, -2] }),
                meshBitByBit.rayHit({ mesh, origin: [1.5, 0.5, -4], direction: [0, 0, 1] }),
            ];

            // Assert
            expect(hits).toEqual([{ point: [0.5, 1.5, 3], triangle: 3, weights: [0.25, 0.25, 0.5], distance: 7 }, { point: [1.5, 0.5, 0], triangle: 0, weights: [0.25, 0.5, 0.25], distance: 4 }]);
        });

        it("should give nothing for a ray that passes by, runs away or runs along the mesh", () => {
            // Arrange
            const rays: [Inputs.Base.Point3, Inputs.Base.Vector3][] = [[[3, 1, 5], [0, 0, -1]], [[1, 1, 5], [0, 0, 1]], [[-1, 1, 0], [1, 0, 0]]];

            // Act
            const hits = rays.map(([origin, direction]) => meshBitByBit.rayHit({ mesh: square, origin, direction }));

            // Assert
            expect(hits).toEqual([undefined, undefined, undefined]);
        });

        it("should meet the mesh at once where the ray starts on it", () => {
            // Arrange
            const [origin, direction]: [Inputs.Base.Point3, Inputs.Base.Vector3] = [[1.5, 0.5, 0], [0, 1, 2]];

            // Act
            const hit = meshBitByBit.rayHit({ mesh: square, origin, direction });

            // Assert
            expect(hit).toEqual({ point: origin, triangle: 0, weights: [0.25, 0.5, 0.25], distance: 0 });
        });

        it("should refuse a start that is no point and a direction without a length", () => {
            // Arrange
            const notPoint: unknown = [0, 0];

            // Act
            const refusals = [
                (): unknown => meshBitByBit.rayHit({ mesh: square, origin: notPoint as Inputs.Base.Point3, direction: [0, 0, 1] }),
                (): unknown => meshBitByBit.rayHit({ mesh: square, origin: [0, 0, 0], direction: [0, 0, 0] }),
            ];

            // Assert
            expect(refusals[0]).toThrow("`origin` is not a point of three finite numbers.");
            expect(refusals[1]).toThrow("`direction` is not a vector of three finite numbers with a length.");
        });
    });

    describe("meshesWithin and isPointInside", () => {
        const cubeAt = (x: number, y: number, z: number, size: number): Inputs.Base.Mesh3 => [
            [[0, 0, 0], [0, 1, 0], [1, 1, 0]], [[0, 0, 0], [1, 1, 0], [1, 0, 0]],
            [[0, 0, 1], [1, 0, 1], [1, 1, 1]], [[0, 0, 1], [1, 1, 1], [0, 1, 1]],
            [[0, 0, 0], [1, 0, 0], [1, 0, 1]], [[0, 0, 0], [1, 0, 1], [0, 0, 1]],
            [[0, 1, 0], [0, 1, 1], [1, 1, 1]], [[0, 1, 0], [1, 1, 1], [1, 1, 0]],
            [[0, 0, 0], [0, 0, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 1], [0, 1, 0]],
            [[1, 0, 0], [1, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1], [1, 0, 1]],
        ].map(triangle => triangle.map(([cx, cy, cz]): Inputs.Base.Point3 => [x + cx! * size, y + cy! * size, z + cz! * size]) as Inputs.Base.Triangle3);

        it("should tell meshes half a unit apart are within 0.6 and not within 0.4, and crossing ones within 0", () => {
            // Arrange
            const first = cubeAt(0, 0, 0, 1);
            const apart = cubeAt(1.5, 0.2, 0.3, 1);
            const crossing = cubeAt(0.5, 0.5, 0.5, 1);

            // Act
            const answers = [
                meshBitByBit.meshesWithin({ mesh1: first, mesh2: apart, distance: 0.6 }),
                meshBitByBit.meshesWithin({ mesh1: first, mesh2: apart, distance: 0.4 }),
                meshBitByBit.meshesWithin({ mesh1: first, mesh2: crossing }),
                meshBitByBit.meshesWithin({ mesh1: first, mesh2: [] }),
            ];

            // Assert
            expect(answers).toEqual([true, false, true, false]);
        });

        it("should tell a mesh wholly inside a closed one is within it, whichever is given first", () => {
            // Arrange
            const outer = cubeAt(0, 0, 0, 10);
            const inner = cubeAt(4, 4, 4, 1);

            // Act
            const answers = [
                meshBitByBit.meshesWithin({ mesh1: outer, mesh2: inner, distance: 0.1 }),
                meshBitByBit.meshesWithin({ mesh1: inner, mesh2: outer, distance: 0.1 }),
                meshBitByBit.meshesWithin({ mesh1: inner, mesh2: cubeAt(20, 0, 0, 1), distance: 0.1 }),
            ];

            // Assert
            expect(answers).toEqual([true, true, false]);
        });

        it("should tell a mesh is within a closed one when the piece inside is not the one its first corner belongs to", () => {
            // Arrange
            const outer = cubeAt(0, 0, 0, 10);
            const innerAndFar = [...cubeAt(4, 4, 4, 2), ...cubeAt(-22, -22, -22, 2)];

            // Act
            const answers = [
                meshBitByBit.meshesWithin({ mesh1: outer, mesh2: innerAndFar, distance: 0 }),
                meshBitByBit.meshesWithin({ mesh1: innerAndFar, mesh2: outer, distance: 0 }),
            ];

            // Assert
            expect(answers).toEqual([true, true]);
        });

        it("should tell a mesh is within another where two pieces of it overlap, and where every face is written for both sides", () => {
            // Arrange
            const onBothSides = (mesh: Inputs.Base.Mesh3): Inputs.Base.Mesh3 => [...mesh, ...mesh.map(([first, second, third]): Inputs.Base.Triangle3 => [third, second, first])];
            const overlapping = [...cubeAt(0, 0, 0, 2), ...cubeAt(1, 0, 0, 2)];
            const hollow = onBothSides([...cubeAt(0, 0, 0, 2), ...cubeAt(0.5, 0.5, 0.5, 1)]);
            const pin = cubeAt(1.33, 0.93, 1.07, 0.1);

            // Act
            const answers = [overlapping, onBothSides(cubeAt(0, 0, 0, 2)), hollow].map(mesh => [
                meshBitByBit.meshesWithin({ mesh1: mesh, mesh2: pin, distance: 0.01 }),
                meshBitByBit.meshesWithin({ mesh1: pin, mesh2: mesh, distance: 0.01 }),
            ]);

            // Assert
            expect(answers).toEqual([[true, true], [true, true], [false, false]]);
        });

        it("should refuse a negative distance", () => {
            // Act
            const negative = (): boolean => meshBitByBit.meshesWithin({ mesh1: cubeAt(0, 0, 0, 1), mesh2: cubeAt(2, 0, 0, 1), distance: -1 });

            // Assert
            expect(negative).toThrow("`distance` is -1; it must be a number from 0.");
        });

        it("should refuse meshes and a point that are not triangles of three finite numbers and a point of three, naming which", () => {
            // Arrange
            const notMesh: unknown = [[[0, 0, 0], [1, 0, 0]]];
            const nothing: unknown = undefined;
            const notPoint: unknown = [0, 0];

            // Act
            const refusals = [
                (): unknown => meshBitByBit.meshesWithin({ mesh1: notMesh as Inputs.Base.Mesh3, mesh2: cubeAt(0, 0, 0, 1) }),
                (): unknown => meshBitByBit.meshesWithin({ mesh1: cubeAt(0, 0, 0, 1), mesh2: nothing as Inputs.Base.Mesh3 }),
                (): unknown => meshBitByBit.isPointInside({ mesh: nothing as Inputs.Base.Mesh3, point: [0, 0, 0] }),
                (): unknown => meshBitByBit.isPointInside({ mesh: cubeAt(0, 0, 0, 1), point: notPoint as Inputs.Base.Point3 }),
            ];

            // Assert
            expect(refusals[0]).toThrow("`mesh1` is not a list of triangles of three points each, every point three finite numbers.");
            expect(refusals[1]).toThrow("`mesh2` is not a list of triangles of three points each, every point three finite numbers.");
            expect(refusals[2]).toThrow("`mesh` is not a list of triangles of three points each, every point three finite numbers.");
            expect(refusals[3]).toThrow("`point` is not a point of three finite numbers.");
            expect(refusals[3]).toThrow(InputError);
        });

        it("should tell a point inside a closed mesh from one outside it, and find nothing inside an empty mesh", () => {
            // Arrange
            const box = cubeAt(0, 0, 0, 2);

            // Act
            const answers = [
                meshBitByBit.isPointInside({ mesh: box, point: [1, 0.7, 1.3] }),
                meshBitByBit.isPointInside({ mesh: box, point: [3, 1, 1] }),
                meshBitByBit.isPointInside({ mesh: [], point: [0, 0, 0] }),
            ];

            // Assert
            expect(answers).toEqual([true, false, false]);
        });

        it("should give the nearest point on a mesh for each point in order, above a face, past a corner and from inside", () => {
            // Arrange
            const box = cubeAt(0, 0, 0, 1);
            const points: Inputs.Base.Point3[] = [[0.5, 0.5, 3], [2, -1, 1.5], [0.5, 0.9, 0.5]];

            // Act
            const nearest = meshBitByBit.closestPointsOnMesh({ mesh: box, points });

            // Assert
            expect(nearest).toHaveLength(3);
            [[0.5, 0.5, 1], [1, 0, 1], [0.5, 1, 0.5]].forEach((expected, at) =>
                expected.forEach((value, axis) => expect(nearest[at]![axis]).toBeCloseTo(value, 12)));
            expect(points).toEqual([[0.5, 0.5, 3], [2, -1, 1.5], [0.5, 0.9, 0.5]]);
        });

        it("should give no points for no points, and refuse an empty mesh and points that are not points", () => {
            // Arrange
            const box = cubeAt(0, 0, 0, 1);
            const notPoints: unknown = [[0, 0]];
            const notMesh: unknown = [[[0, 0, 0]]];

            // Act
            const none = meshBitByBit.closestPointsOnMesh({ mesh: box, points: [] });

            // Assert
            expect(none).toEqual([]);
            expect(() => meshBitByBit.closestPointsOnMesh({ mesh: [], points: [[0, 0, 0]] })).toThrow("`mesh` holds no triangles, so no point lies on it.");
            expect(() => meshBitByBit.closestPointsOnMesh({ mesh: box, points: notPoints as Inputs.Base.Point3[] })).toThrow("`points` holds something other than a point at position 0; each is three finite numbers.");
            expect(() => meshBitByBit.closestPointsOnMesh({ mesh: notMesh as Inputs.Base.Mesh3, points: [[0, 0, 0]] })).toThrow("`mesh` is not a list of triangles");
        });
    });

    describe("mappedUvs", () => {
        it("should lay texture coordinates as a right-handed system does when made without settings", () => {
            // Arrange
            const wall: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0], indices: [0, 1, 2, 0, 2, 3], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] };

            // Act
            const uvs = meshBitByBit.mappedUvs({ mesh: wall, mapping: Inputs.Base.uvMappingEnum.box, size: [2, 2] });

            // Assert
            expect(uvs.map(value => value + 0)).toStrictEqual([0, 0, 1, 0, 1, -1, 0, -1]);
        });
    });
});
