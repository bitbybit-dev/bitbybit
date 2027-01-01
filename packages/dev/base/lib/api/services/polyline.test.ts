import { describe, it, expect, beforeAll } from "vitest";
import { GeometryHelper } from "./geometry-helper";
import { MathBitByBit } from "./math";
import { Point } from "./point";
import { Polyline } from "./polyline";
import { Transforms } from "./transforms";
import { Vector } from "./vector";
import type * as Inputs from "../inputs";
import { TOLERANCE, UnitTestHelper } from "../unit-test-helper";
import { Line } from "./line";
import { Lists } from "./lists";

describe("Polyline unit tests", () => {

    const uh = new UnitTestHelper();
    const loose = <T>(value: unknown): T => value as T;

    let geometryHelper: GeometryHelper;
    let math: MathBitByBit;
    let vector: Vector;
    let point: Point;
    let polyline: Polyline;
    let line: Line;
    let lists: Lists;
    let transforms: Transforms;

    beforeAll(() => {
        geometryHelper = new GeometryHelper();
        math = new MathBitByBit();
        vector = new Vector(math, geometryHelper);
        transforms = new Transforms(vector, math);
        lists = new Lists();
        point = new Point(geometryHelper, transforms, vector, lists);
        line = new Line(vector, point, geometryHelper);
        polyline = new Polyline(vector, point, line, geometryHelper);
    });


    it("should create polyline", () => {
        const p = polyline.create({
            points: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
            isClosed: true
        });
        expect(p).toBeDefined();
        expect(p.points.length).toEqual(4);
    });


    describe("length", () => {
        it("should calculate the length of a simple open polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(7, TOLERANCE);
        });

        it("should calculate the length of a closed polyline (sum of segments)", () => {
            const p: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 0]],
                isClosed: true
            };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(4, TOLERANCE);
        });

        it("should calculate length correctly even if isClosed=true but points dont form loop", () => {
            const p: Inputs.Base.Polyline3 = {
                points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]],
                isClosed: true
            };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(7, TOLERANCE);
        });

        it("should return 0 for a polyline with a single point", () => {
            const p: Inputs.Base.Polyline3 = { points: [[1, 2, 3]] };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(0, TOLERANCE);
        });

        it("should return 0 for a polyline with two identical points", () => {
            const p: Inputs.Base.Polyline3 = { points: [[1, 2, 3], [1, 2, 3]] };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(0, TOLERANCE);
        });

        it("should return 0 for a polyline with no points", () => {
            const p: Inputs.Base.Polyline3 = { points: [] };
            const result = polyline.length({ polyline: p });
            expect(result).toBeCloseTo(0, TOLERANCE);
        });
    });

    describe("pointAtLength and tangentAtLength", () => {
        const corner: Inputs.Polyline.PolylinePropertiesDto = { points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] };

        it("should find the place at a length, and the way the polyline runs there", () => {
            // Act
            const places = [undefined, 2, 3, 5].map((length) => [polyline.pointAtLength({ polyline: corner, length }), polyline.tangentAtLength({ polyline: corner, length })]);

            // Assert
            expect(places).toEqual([
                [[0, 0, 0], [1, 0, 0]], [[2, 0, 0], [1, 0, 0]], [[3, 0, 0], [0, 1, 0]], [[3, 2, 0], [0, 1, 0]],
            ]);
        });

        it("should stay at the ends of an open polyline, and go on round a closed one over its closing segment", () => {
            // Arrange
            const closed = { ...corner, isClosed: true };

            // Act
            const ends = [-2, 9].map((length) => polyline.pointAtLength({ polyline: corner, length }));
            const round = [-5, 7 + 2.5, 12 + 1].map((length) => polyline.pointAtLength({ polyline: closed, length }));

            // Assert
            expect(ends).toEqual([[0, 0, 0], [3, 4, 0]]);
            expect(round).toEqual([[3, 4, 0], [1.5, 2, 0], [1, 0, 0]]);
        });

        it.each<[string, Partial<Inputs.Polyline.PolylineLengthDto>, string]>([
            ["no polyline", {}, "`polyline` has no length"],
            ["points in one place", { polyline: { points: [[1, 1, 1], [1, 1, 1]] } }, "`polyline` has no length"],
            ["a point that is none", { polyline: { points: [[1, 1, 1], [1, NaN, 1]] } }, "`polyline` has no length"],
            ["a length that is no number", { polyline: corner, length: NaN }, "`length` is not a finite number"],
        ])("should refuse %s", (_, inputs, message) => {
            // Act
            const find = (): Inputs.Base.Point3 => polyline.pointAtLength(loose(inputs));

            // Assert
            expect(find).toThrow(message);
        });
    });

    describe("countPoints", () => {
        it("should return the correct number of points", () => {
            const p: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] };
            expect(polyline.countPoints({ polyline: p })).toBe(3);
        });

        it("should return 1 for a single-point polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [[1, 2, 3]] };
            expect(polyline.countPoints({ polyline: p })).toBe(1);
        });

        it("should return 0 for an empty polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [] };
            expect(polyline.countPoints({ polyline: p })).toBe(0);
        });
    });

    describe("getPoints", () => {
        it("should return the points array", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 1]];
            const p: Inputs.Base.Polyline3 = { points: points };
            const result = polyline.getPoints({ polyline: p });
            expect(result).toEqual(points);
            expect(result).toBe(points);
        });

        it("should return an empty array for an empty polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [] };
            const result = polyline.getPoints({ polyline: p });
            expect(result).toEqual([]);
        });
    });

    describe("reverse", () => {
        it("should reverse the order of points in the polyline", () => {
            const initialPoints: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 1], [2, 2, 2]];
            const p: Inputs.Base.Polyline3 = { points: [...initialPoints] };
            const result = polyline.reverse({ polyline: p });
            const expectedPoints: Inputs.Base.Point3[] = [[2, 2, 2], [1, 1, 1], [0, 0, 0]];
            expect(result.points).toEqual(expectedPoints);
            expect(p.points).toEqual(expectedPoints);
        });

        it("should handle a polyline with two points", () => {
            const initialPoints: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 1]];
            const p: Inputs.Base.Polyline3 = { points: [...initialPoints] };
            const result = polyline.reverse({ polyline: p });
            expect(result.points).toEqual([[1, 1, 1], [0, 0, 0]]);
        });

        it("should handle a polyline with a single point", () => {
            const initialPoints: Inputs.Base.Point3[] = [[1, 2, 3]];
            const p: Inputs.Base.Polyline3 = { points: [...initialPoints] };
            const result = polyline.reverse({ polyline: p });
            expect(result.points).toEqual([[1, 2, 3]]);
        });

        it("should handle an empty polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [] };
            const result = polyline.reverse({ polyline: p });
            expect(result.points).toEqual([]);
        });
    });

    describe("transformPolyline", () => {
        it("should translate all points in the polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 0]] };
            const translationVec: Inputs.Base.Vector3 = [10, -5, 2];
            const transformation = transforms.translationXYZ({ translation: translationVec });
            const result = polyline.transformPolyline({ polyline: p, transformation });
            const expectedPoints: Inputs.Base.Point3[] = [[10, -5, 2], [11, -4, 2]];
            uh.expectPointsCloseTo(result.points, expectedPoints);
        });

        it("should rotate all points in the polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [[1, 0, 0], [2, 0, 5]] };
            const transformation = transforms.rotationCenterAxis({
                center: [0, 0, 0], axis: [0, 0, 1], angle: 90
            });
            const result = polyline.transformPolyline({ polyline: p, transformation });
            const expectedPoints: Inputs.Base.Point3[] = [[0, 1, 0], [0, 2, 5]];
            uh.expectPointsCloseTo(result.points, expectedPoints);
        });

        it("should handle an empty polyline", () => {
            const p: Inputs.Base.Polyline3 = { points: [] };
            const transformation = transforms.translationXYZ({ translation: [1, 1, 1] });
            const result = polyline.transformPolyline({ polyline: p, transformation });
            expect(result.points).toEqual([]);
        });

        it("should return a new object for the polyline properties", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0]];
            const p: Inputs.Base.Polyline3 = { points };
            const transformation = [transforms.identity()];
            const result = polyline.transformPolyline({ polyline: p, transformation });
            expect(result).toBeDefined();
            expect(result.points).toBeDefined();
            expect(result).not.toBe(p);
        });
    });


    describe("sort segments into polylines", () => {

        it("should return an empty array for empty input", () => {
            const result = polyline.sortSegmentsIntoPolylines({ segments: [] });
            expect(result).toEqual([]);
        });

        it("should return an empty array for undefined input", () => {
            const result = polyline.sortSegmentsIntoPolylines({ segments: loose<Inputs.Base.Segment3[]>(undefined) });
            expect(result).toEqual([]);
        });

        it("should handle a single segment", () => {
            const segments: Inputs.Base.Segment3[] = [[[0, 0, 0], [1, 1, 1]]];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 1, 1]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should handle two unconnected segments", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[2, 2, 0], [3, 2, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            const sortedResult = uh.sortPolylinesForComparison(result);

            expect(sortedResult).toHaveLength(2);
            expect(sortedResult[0]!.points).toEqual([[0, 0, 0], [1, 0, 0]]);
            expect(sortedResult[0]!.isClosed).toBe(false);
            expect(sortedResult[1]!.points).toEqual([[2, 2, 0], [3, 2, 0]]);
            expect(sortedResult[1]!.isClosed).toBe(false);
        });

        it("should connect two segments in order", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should connect multiple segments in order", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[1, 1, 0], [0, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should connect multiple segments in scrambled order", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 0, 0], [1, 1, 0]],
                [[1, 1, 0], [0, 1, 0]],
                [[0, 0, 0], [1, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should connect multiple segments in scrambled order starting from the middle", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[2, 2, 0], [3, 2, 0]],
                [[0, 2, 0], [1, 2, 0]],
                [[1, 2, 0], [2, 2, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 2, 0], [1, 2, 0], [2, 2, 0], [3, 2, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });


        it("should create a closed polyline from ordered segments", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[1, 1, 0], [0, 1, 0]],
                [[0, 1, 0], [0, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
            expect(result[0]!.isClosed).toBe(true);
        });

        it("should create a closed polyline from scrambled segments", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 1, 0], [0, 1, 0]],
                [[0, 1, 0], [0, 0, 0]],
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]]);
            expect(result[0]!.isClosed).toBe(true);
        });

        it("should create a closed polyline detected during backward pass", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 0, 0], [0, 0, 0]],
                [[0, 1, 0], [1, 1, 0]],
                [[1, 1, 0], [1, 0, 0]],
                [[0, 0, 0], [0, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(true);
        });


        it("should handle segments connecting within tolerance", () => {
            const tolerance = 0.1;
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1.05, 0, 0], [1, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments, tolerance });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should NOT connect segments outside tolerance", () => {
            const tolerance = 0.01;
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1.05, 0, 0], [1, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments, tolerance });
            const sortedResult = uh.sortPolylinesForComparison(result);

            expect(sortedResult).toHaveLength(2);
            expect(sortedResult[0]!.points).toEqual([[0, 0, 0], [1, 0, 0]]);
            expect(sortedResult[0]!.isClosed).toBe(false);
            expect(sortedResult[1]!.points).toEqual([[1.05, 0, 0], [1, 1, 0]]);
            expect(sortedResult[1]!.isClosed).toBe(false);
        });

        it("should ignore degenerate segments", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[2, 2, 2], [2, 2, 2 + 1e-9]]
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should ignore degenerate segments with custom tolerance", () => {
            const tolerance = 0.1;
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1.05, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments, tolerance });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should handle multiple distinct polylines", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[5, 5, 5], [6, 5, 5]],
                [[6, 6, 5], [5, 6, 5]],
                [[6, 5, 5], [6, 6, 5]],
                [[5, 6, 5], [5, 5, 5]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            const sortedResult = uh.sortPolylinesForComparison(result);

            expect(sortedResult).toHaveLength(2);

            expect(sortedResult[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(sortedResult[0]!.isClosed).toBe(false);

            expect(sortedResult[1]!.points).toEqual([[5, 5, 5], [6, 5, 5], [6, 6, 5], [5, 6, 5]]);
            expect(sortedResult[1]!.isClosed).toBe(true);
        });

        it("should chain through junctions using greedy approach", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 1, 1]],
                [[2, 2, 2], [1, 1, 1]],
                [[1, 1, 1], [0, 0, 2]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            const sortedResult = uh.sortPolylinesForComparison(result);

            expect(sortedResult).toHaveLength(2);
            expect(sortedResult).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    points: expect.arrayContaining([[0, 0, 0], [1, 1, 1], [2, 2, 2]]),
                    isClosed: false
                }),
                expect.objectContaining({ points: [[1, 1, 1], [0, 0, 2]], isClosed: false })
            ]));
        });

        it("should handle reversed segment forming a 2-point closed loop", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 1, 1]],
                [[1, 1, 1], [0, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 1, 1]]);
            expect(result[0]!.isClosed).toBe(true);
        });

        it("should handle duplicate segments correctly", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[0, 0, 0], [1, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[1, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should handle segments forming a minimal closed triangle", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [0, 1, 0]],
                [[0, 1, 0], [0, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
            expect(result[0]!.isClosed).toBe(true);
        });

        it("should handle points close to grid boundaries correctly", () => {
            const tolerance = 0.1;

            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [0.99, 0, 0]],
                [[1.08, 0, 0], [2, 0, 0]],
                [[1.21, 0, 0], [3, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments, tolerance });
            const sortedResult = uh.sortPolylinesForComparison(result);
            expect(sortedResult).toHaveLength(2);
            expect(sortedResult[0]!.points).toEqual([[0, 0, 0], [0.99, 0, 0], [2, 0, 0]]);
            expect(sortedResult[0]!.isClosed).toBe(false);
            expect(sortedResult[1]!.points).toEqual([[1.21, 0, 0], [3, 0, 0]]);
            expect(sortedResult[1]!.isClosed).toBe(false);
        });

        it("should connect two segments meeting end-to-end (reversed second segment)", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 0, 0]],
                [[2, 0, 0], [1, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should connect multiple segments with mixed directions", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 0, 0], [2, 0, 0]],
                [[0, 0, 0], [1, 0, 0]],
                [[3, 0, 0], [2, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });

        it("should form a closed loop with mixed directions", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 1, 0], [0, 1, 0]],
                [[0, 0, 0], [1, 0, 0]],
                [[1, 0, 0], [1, 1, 0]],
                [[0, 1, 0], [0, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]]);
            expect(result[0]!.isClosed).toBe(true);
        });

        it("should connect segments meeting start-to-start", () => {
            const segments: Inputs.Base.Segment3[] = [
                [[1, 0, 0], [0, 0, 0]],
                [[1, 0, 0], [2, 0, 0]],
            ];
            const result = polyline.sortSegmentsIntoPolylines({ segments });
            expect(result).toHaveLength(1);
            expect(result[0]!.points).toEqual([[2, 0, 0], [1, 0, 0], [0, 0, 0]]);
            expect(result[0]!.isClosed).toBe(false);
        });
    });

    describe("polylineSelfIntersection", () => {
        it("should return empty array for polylines with less than 3 segments", () => {
            const polyline1: Inputs.Base.Polyline3 = { points: [[0, 0, 0]], isClosed: false };
            const polyline2: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 1]], isClosed: false };
            const polyline3: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 1]], isClosed: true };
            const polyline4: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 1], [2, 0, 0]], isClosed: false };

            expect(polyline.polylineSelfIntersection({ polyline: polyline1 })).toEqual([]);
            expect(polyline.polylineSelfIntersection({ polyline: polyline2 })).toEqual([]);
            expect(polyline.polylineSelfIntersection({ polyline: polyline3 })).toEqual([]);
            expect(polyline.polylineSelfIntersection({ polyline: polyline4 })).toEqual([]);
        });

        it("should return empty array for non-intersecting simple open polyline", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], isClosed: false };
            expect(polyline.polylineSelfIntersection({ polyline: pln })).toEqual([]);
        });

        it("should return empty array for non-intersecting simple closed polyline (triangle)", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [5, 0, 0], [2.5, 5, 0]], isClosed: true };
            expect(polyline.polylineSelfIntersection({ polyline: pln })).toEqual([]);
        });

        it("should return empty array for non-intersecting simple closed polyline (square)", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [5, 0, 0], [5, 5, 0], [0, 5, 0]], isClosed: true };
            expect(polyline.polylineSelfIntersection({ polyline: pln })).toEqual([]);
        });

        it("should handle intersection occurring at a non-adjacent vertex", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [3, -1, 0], [1, 1, 0]], isClosed: false };
            const expected: Inputs.Base.Point3[] = [[2, 0, 0]];
            const result = polyline.polylineSelfIntersection({ polyline: pln });
            uh.expectPointArraysCloseTo(result, expected);
        });

        it("should return empty array for collinear overlapping segments", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [5, 0, 0], [2, 0, 0], [8, 0, 0]], isClosed: false };
            expect(polyline.polylineSelfIntersection({ polyline: pln })).toEqual([]);
        });

        it("should find intersection for the complex user-provided polyline (open)", () => {
            const pln: Inputs.Base.Polyline3 = {
                points: [
                    [0, 0, 0], [1, 0, 0], [1, 0, 1], [-3, 0, 0],
                    [-3, 0, -3], [-5, 0, 7], [-1, 0, -6]
                ],
                isClosed: false
            };
            const expectedPoint: Inputs.Base.Point3 = [-20 / 7, 0, 1 / 28];
            const expected: Inputs.Base.Point3[] = [expectedPoint];
            const result = polyline.polylineSelfIntersection({ polyline: pln });
            uh.expectPointArraysCloseTo(result, expected);
        });

        it("should handle wrap-around adjacency check for closed polylines (no intersection)", () => {
            const pln: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [5, 0, 0], [5, 5, 0], [0, 5, 0]], isClosed: true };
            expect(polyline.polylineSelfIntersection({ polyline: pln })).toEqual([]);
        });

        it("should find single intersection for an open figure-eight that intersects ON segments", () => {
            const pln: Inputs.Base.Polyline3 = {
                points: [
                    [0, 0, 0], [4, 2, 0],
                    [0, 4, 0], [4, -2, 0]
                ],
                isClosed: false
            };
            const expected: Inputs.Base.Point3[] = [[2, 1, 0]];
            const result = polyline.polylineSelfIntersection({ polyline: pln });
            uh.expectPointArraysCloseTo(result, expected);
        });

        it("should find two intersection points for a closed bowtie/figure-eight", () => {
            const polylineStar: Inputs.Base.Polyline3 = {
                points: [
                    [0, 0, 0], [5, 5, 0], [10, 0, 0], [0, 4, 0], [10, 4, 0]
                ],
                isClosed: true
            };
            const expectedStar: Inputs.Base.Point3[] = [
                [2.8571428571428568, 2.8571428571428568, 0],
                [4, 4, 0],
                [6, 4, 0],
                [7.142857142857142, 2.857142857142857, 0],
                [5, 2, 0]
            ];
            const resultStar = polyline.polylineSelfIntersection({ polyline: polylineStar });
            uh.expectPointArraysCloseTo(resultStar, expectedStar);
        });

    });

    describe("twoPolylineIntersection", () => {

        const ORIGIN: Inputs.Base.Point3 = [0, 0, 0];
        const plnLineH: Inputs.Base.Polyline3 = { points: [[-5, 0, 0], [5, 0, 0]], isClosed: false };
        const plnLineV: Inputs.Base.Polyline3 = { points: [[0, -5, 0], [0, 5, 0]], isClosed: false };
        const plnLineH_offset: Inputs.Base.Polyline3 = { points: [[-5, 2, 0], [5, 2, 0]], isClosed: false };
        const plnLineV_offset: Inputs.Base.Polyline3 = { points: [[2, -5, 0], [2, 5, 0]], isClosed: false };

        const plnSquareClosed: Inputs.Base.Polyline3 = {
            points: [[0, 0, 0], [5, 0, 0], [5, 5, 0], [0, 5, 0]],
            isClosed: true
        };
        const plnSquareOpen: Inputs.Base.Polyline3 = {
            points: [[0, 0, 0], [5, 0, 0], [5, 5, 0], [0, 5, 0]],
            isClosed: false
        };

        const plnLineAcrossSquareH: Inputs.Base.Polyline3 = { points: [[-1, 2.5, 0], [6, 2.5, 0]], isClosed: false };
        const plnLineAcrossSquareV: Inputs.Base.Polyline3 = { points: [[2.5, -1, 0], [2.5, 6, 0]], isClosed: false };

        const plnZigzag: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 1, 0], [2, 0, 0], [3, 1, 0], [4, 0, 0]], isClosed: false };
        const plnLineAcrossZigzag: Inputs.Base.Polyline3 = { points: [[0, 0.5, 0], [4, 0.5, 0]], isClosed: false };

        const plnLineTouchingCorner: Inputs.Base.Polyline3 = { points: [[5, 5, 0], [10, 10, 0]], isClosed: false };

        const plnShort1: Inputs.Base.Polyline3 = { points: [[100, 100, 100]], isClosed: false };
        const plnEmpty: Inputs.Base.Polyline3 = { points: [], isClosed: false };

        describe("No Intersection", () => {
            it("should return empty array when polylines are far apart", () => {
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineH_offset });
                expect(result).toEqual([]);
            });

            it("should return empty array when polylines are parallel and close", () => {
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineV, polyline2: plnLineV_offset });
                expect(result).toEqual([]);
            });

            it("should return empty array when one polyline is empty or has one point", () => {
                const result1 = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnEmpty });
                const result2 = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnShort1 });
                const result3 = polyline.twoPolylineIntersection({ polyline1: plnEmpty, polyline2: plnLineH });
                expect(result1).toEqual([]);
                expect(result2).toEqual([]);
                expect(result3).toEqual([]);
            });

            it("should return empty array for nested squares", () => {
                const plnInnerSquare: Inputs.Base.Polyline3 = { points: [[1, 1, 0], [4, 1, 0], [4, 4, 0], [1, 4, 0]], isClosed: true };
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareClosed, polyline2: plnInnerSquare });
                expect(result).toEqual([]);
            });

            it("should return empty array for identical polylines (collinear overlap)", () => {
                const plnLineH_copy: Inputs.Base.Polyline3 = { points: [[-5, 0, 0], [5, 0, 0]], isClosed: false };
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineH_copy });
                expect(result).toEqual([]);
            });

            it("should return empty array for partially overlapping collinear polylines", () => {
                const plnLineH_partial: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [10, 0, 0]], isClosed: false };
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineH_partial });
                expect(result).toEqual([]);
            });
        });

        describe("Single Intersection", () => {
            it("should find one intersection point for simple crossing lines", () => {
                const expected: Inputs.Base.Point3[] = [ORIGIN];
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineV });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find one intersection point when one line crosses another offset", () => {
                const expected: Inputs.Base.Point3[] = [[2, 0, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineV_offset });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find intersection when segment endpoint lies on another segment", () => {
                const plnLineV_startOnH: Inputs.Base.Polyline3 = { points: [[3, 0, 0], [3, 5, 0]], isClosed: false };
                const expected: Inputs.Base.Point3[] = [[3, 0, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineV_startOnH });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find intersection when polylines touch at a common vertex", () => {
                const expected: Inputs.Base.Point3[] = [[5, 5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareClosed, polyline2: plnLineTouchingCorner });
                uh.expectPointArraysCloseTo(result, expected);
            });
        });

        describe("Multiple Intersections", () => {
            it("should find two intersection points for line crossing closed square horizontally", () => {
                const expected: Inputs.Base.Point3[] = [[0, 2.5, 0], [5, 2.5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareClosed, polyline2: plnLineAcrossSquareH });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find two intersection points for line crossing closed square vertically", () => {
                const expected: Inputs.Base.Point3[] = [[2.5, 0, 0], [2.5, 5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareClosed, polyline2: plnLineAcrossSquareV });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find only one intersection point for line crossing OPEN square horizontally", () => {
                const expected: Inputs.Base.Point3[] = [[5, 2.5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareOpen, polyline2: plnLineAcrossSquareH });
                uh.expectPointArraysCloseTo(result, expected);
            });


            it("should find four intersections for line crossing zigzag polyline", () => {
                const expected: Inputs.Base.Point3[] = [[0.5, 0.5, 0], [1.5, 0.5, 0], [2.5, 0.5, 0], [3.5, 0.5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnZigzag, polyline2: plnLineAcrossZigzag });
                uh.expectPointArraysCloseTo(result, expected);
            });

            it("should find two intersections for two overlapping closed squares", () => {
                const plnSquareOffset: Inputs.Base.Polyline3 = {
                    points: [[2.5, 2.5, 0], [7.5, 2.5, 0], [7.5, 7.5, 0], [2.5, 7.5, 0]],
                    isClosed: true
                };
                const expected: Inputs.Base.Point3[] = [[5, 2.5, 0], [2.5, 5, 0]];
                const result = polyline.twoPolylineIntersection({ polyline1: plnSquareClosed, polyline2: plnSquareOffset });
                uh.expectPointArraysCloseTo(result, expected);
            });

        });

        describe("Edge Cases", () => {
            it("should use custom tolerance for intersection checks", () => {
                const plnLineV_Zoffset: Inputs.Base.Polyline3 = { points: [[0, -5, 1e-11], [0, 5, 1e-11]], isClosed: false };
                const resultDefault = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineV_Zoffset });
                expect(resultDefault).toEqual([]);
                const resultLoose = polyline.twoPolylineIntersection({ polyline1: plnLineH, polyline2: plnLineV_Zoffset, tolerance: 1e-3 });
                uh.expectPointArraysCloseTo(resultLoose, [ORIGIN], 1e-3);
            });
        });
    });

    describe("calculatePolylineMaxFillets", () => {
        const precision = 6;
        it("should return an empty array for fewer than 3 points", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points } };
            expect(polyline.maxFilletsHalfLine(input)).toEqual([]);
        });

        it("should calculate fillet for the single corner of a 3-point open polyline", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [5, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false } };
            const expectedRadii = [1.5];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

        it("should calculate fillets for the two corners of a 4-point open polyline", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [5, 3, 0], [2, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false } };
            const expectedRadii = [1.5, 1.5];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

        it("should calculate fillets for all 3 corners of a 3-point closed polyline (triangle)", () => {
            const points: Inputs.Base.Point3[] = [[0,0,0], [4,0,0], [0,3,0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: true } };
            const expectedRadii = [2/3, 1.5, 0.75];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

        it("should calculate fillets for all 4 corners of a 4-point closed polyline (rectangle)", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [5, 3, 0], [0, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: true } };
            const expectedRadii = [1.5, 1.5, 1.5, 1.5];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

        it("should return 0 for corners where segments are collinear", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [10, 0, 0], [10, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false } };
            const expectedRadii = [0.0, 1.5];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

        it("should use the provided tolerance", () => {
            const customTolerance = 1e-4;
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [customTolerance / 2, 0, 0], [1, 1, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false }, tolerance: customTolerance };
            const expectedRadii = [0.0];

            const result = polyline.maxFilletsHalfLine(input);
            uh.expectFloatArraysClose(result, expectedRadii, precision);
        });

    });

    describe("calculateSafestPolylineFillet", () => {
        const precision = 6;
        it("should return 0 if calculatePolylineMaxFillets returns an empty array", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points } };
            expect(polyline.safestFilletRadius(input)).toBe(0);
        });

        it("should return the minimum of the calculated radii", () => {
            const points: Inputs.Base.Point3[] = [[0,0,0], [4,0,0], [0,3,0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: true } };
            const expectedSafest = 2/3;
            expect(polyline.safestFilletRadius(input)).toBeCloseTo(expectedSafest, precision);
        });

        it("should return 0 if any calculated radius is 0", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [10, 0, 0], [10, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false } };
            expect(polyline.safestFilletRadius(input)).toBeCloseTo(0.0, precision);
        });

        it("should return the single radius if only one corner exists", () => {
            const points: Inputs.Base.Point3[] = [[0, 0, 0], [5, 0, 0], [5, 3, 0]];
            const input: Inputs.Polyline.PolylineToleranceDto = { polyline: { points, isClosed: false } };
            expect(polyline.safestFilletRadius(input)).toBeCloseTo(1.5, precision);
        });
    });


    describe("create without saying whether the polyline closes", () => {
        it("should leave it open", () => {
            expect(polyline.create({ points: [[0, 0, 0], [1, 0, 0]] }).isClosed).toBe(false);
        });
    });

    describe("the segments of a closed polyline that already returns to its start", () => {
        it("should not add a segment of no length to close it again", () => {
            const closed = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0]] as Inputs.Base.Point3[], isClosed: true };

            // Act
            const segments = polyline.polylineToSegments({ polyline: closed });

            // Assert
            expect(segments).toHaveLength(3);
        });
    });

    describe("intersection tolerance left to the DTO", () => {
        const across = { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] };
        const twoCrossingsFiveMillionthsApart = { points: [[0.5, 1, 0], [0.5, -1, 0], [0.500005, -1, 0], [0.500005, 1, 0]] as Inputs.Base.Point3[] };
        const threeSelfCrossingsFiveMillionthsApart = { points: [[0.5, 1, 0], [0.5, -1, 0], [-0.499995, -1, 0], [1.500005, 1, 0], [2, 0, 0], [-1, 0, 0]] as Inputs.Base.Point3[] };

        it("should merge two polylines' crossings closer than the documented 1e-5 when the call leaves the tolerance out", () => {
            // Act
            const leftOut = polyline.twoPolylineIntersection({ polyline1: across, polyline2: twoCrossingsFiveMillionthsApart });
            const documented = polyline.twoPolylineIntersection({ polyline1: across, polyline2: twoCrossingsFiveMillionthsApart, tolerance: 1e-5 });
            const finer = polyline.twoPolylineIntersection({ polyline1: across, polyline2: twoCrossingsFiveMillionthsApart, tolerance: 1e-6 });

            // Assert
            expect(leftOut).toEqual(documented);
            expect(leftOut).toHaveLength(1);
            expect(finer).toHaveLength(2);
        });

        it("should merge two polylines' crossings at the documented tolerance when the call hands it as undefined", () => {
            // Act
            const handedUndefined = polyline.twoPolylineIntersection({ polyline1: across, polyline2: twoCrossingsFiveMillionthsApart, tolerance: undefined });

            // Assert
            expect(handedUndefined).toHaveLength(1);
        });

        it("should merge a polyline's own crossings closer than the documented 1e-5 when the call leaves the tolerance out", () => {
            // Act
            const leftOut = polyline.polylineSelfIntersection({ polyline: threeSelfCrossingsFiveMillionthsApart });
            const documented = polyline.polylineSelfIntersection({ polyline: threeSelfCrossingsFiveMillionthsApart, tolerance: 1e-5 });
            const finer = polyline.polylineSelfIntersection({ polyline: threeSelfCrossingsFiveMillionthsApart, tolerance: 1e-6 });

            // Assert
            expect(leftOut).toEqual(documented);
            expect(leftOut).toEqual([[0.5, 0, 0]]);
            expect(finer).toHaveLength(3);
        });
    });

    describe("polygonNormal and polygonArea", () => {
        const notched: Inputs.Base.Point3[] = [[0, 0, 0], [6, 0, 0], [6, 4, 0], [4, 4, 0], [4, 2, 0], [2, 2, 0], [2, 4, 0], [0, 4, 0]];

        it("should find the normal of an outline that is not convex, by the right-hand rule", () => {
            // Act
            const up = polyline.polygonNormal({ polyline: { points: notched } });
            const down = polyline.polygonNormal({ polyline: { points: [...notched].reverse() } });

            // Assert
            expect(up).toEqual([0, 0, 1]);
            expect(down).toEqual([0, 0, -1]);
        });

        it("should measure the area an outline encloses in a tilted plane, closing point or not", () => {
            // Arrange
            const tilted: Inputs.Base.Point3[] = [[0, 0, 0], [4, 0, 0], [4, 3, 4], [0, 3, 4]];

            // Act
            const area = polyline.polygonArea({ polyline: { points: tilted } });
            const closed = polyline.polygonArea({ polyline: { points: [...tilted, tilted[0]!], isClosed: true } });
            const normal = polyline.polygonNormal({ polyline: { points: tilted } });

            // Assert
            expect(area).toBeCloseTo(20, 12);
            expect(closed).toBeCloseTo(20, 12);
            expect(normal!.map((value) => Number(value.toFixed(12)) + 0)).toEqual([0, -0.8, 0.6]);
        });

        it("should give no normal and no area for points on one line", () => {
            // Act
            const normal = polyline.polygonNormal({ polyline: { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] } });
            const area = polyline.polygonArea({ polyline: { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] } });

            // Assert
            expect(normal).toBeUndefined();
            expect(area).toBe(0);
        });
    });
});
