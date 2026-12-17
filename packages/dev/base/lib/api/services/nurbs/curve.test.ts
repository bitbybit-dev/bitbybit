import { describe, expect, it } from "vitest";
import type * as Inputs from "../../inputs";
import { InputError } from "../../kernel-calls";
import { NurbsCurves } from "./curve";
import { Nurbs } from "./nurbs";
import { expectNear, PERIODIC_CIRCLE, QUARTER_CIRCLE, spread } from "../helpers/nurbs/__test__/nurbs-samples";

type Point3 = Inputs.Base.Point3;

const curves = new NurbsCurves();
const ARCH: Point3[] = [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]];

describe("nurbs.curve", () => {
    it("should be reached through nurbs.curve beside nurbs.surface", () => {
        // Act
        const nurbs = new Nurbs();

        // Assert
        expect(nurbs.curve).toBeInstanceOf(NurbsCurves);
        expect(nurbs.surface.constructor.name).toBe("NurbsSurfaces");
    });

    it("should make a clamped cubic with evenly spaced knots from control points alone", () => {
        // Act
        const curve = curves.create({ poles: ARCH });

        // Assert
        expect(curve).toEqual({ degree: 3, poles: ARCH, knots: [0, 1], multiplicities: [4, 4], periodic: false });
        expect(curve.poles[0]).not.toBe(ARCH[0]);
    });

    it("should make a periodic curve with one knot per control point and keep the weights and knots given", () => {
        // Act
        const periodic = curves.create({ degree: 2, poles: ARCH, periodic: true });
        const given = curves.create({ degree: 2, poles: QUARTER_CIRCLE.poles, weights: QUARTER_CIRCLE.weights, knots: [0, 2], multiplicities: [3, 3] });

        // Assert
        expect(periodic).toEqual({ degree: 2, poles: ARCH, knots: [0, 1, 2, 3, 4], multiplicities: [1, 1, 1, 1, 1], periodic: true });
        expect(given).toEqual({ ...QUARTER_CIRCLE, knots: [0, 2], periodic: false });
    });

    it("should refuse a degree out of range, too few control points, mismatched weights, knots without multiplicities, falling knots and multiplicities that do not add up", () => {
        // Act & Assert
        expect(() => curves.create({ degree: 0, poles: ARCH })).toThrow(new InputError("`degree` must be a whole number from 1 to 25; it is 0.", "degree"));
        expect(() => curves.create({ degree: 3, poles: ARCH.slice(0, 2) })).toThrow("`poles` holds 2 control points; it needs at least 4, the degree plus one.");
        expect(() => curves.create({ poles: ARCH, weights: [1, 1] })).toThrow("`weights` must hold one weight per control point, 4.");
        expect(() => curves.create({ poles: ARCH, knots: [0, 1] })).toThrow("`knots` and `multiplicities` come together: give both, or leave both out for knots spaced evenly.");
        expect(() => curves.create({ poles: ARCH, multiplicities: [4, 4] })).toThrow(InputError);
        expect(() => curves.create({ poles: ARCH, knots: [1, 0], multiplicities: [4, 4] })).toThrow("`knots` must rise from one knot to the next.");
        expect(() => curves.create({ poles: ARCH, knots: [0, 1], multiplicities: [4, 3] })).toThrow("`multiplicities` must add up to 8, the 4 control points plus the degree plus one, not 7.");
        expect(() => curves.create({ poles: [[0, 0, 0], [1, Infinity, 0], [2, 0, 0], [3, 0, 0]] })).toThrow("`poles` holds something other than a point at position 1; each is three finite numbers.");
    });

    it("should find points, the start by default, and hold or wrap parameters outside the range", () => {
        // Arrange
        const curve = curves.create({ poles: ARCH });

        // Act
        const start = curves.pointAt({ curve });
        const middle = curves.pointAt({ curve, parameter: 0.5 });
        const beyond = curves.pointAt({ curve, parameter: 2 });
        const wrapped = curves.pointAt({ curve: PERIODIC_CIRCLE, parameter: -3 });

        // Assert
        expect(start).toEqual([0, 0, 0]);
        expectNear(middle, [2, 1.5, 0], 1e-15);
        expectNear(beyond, [4, 0, 0], 1e-15);
        expectNear(wrapped, [0, 1, 0], 1e-15);
    });

    it("should refuse a parameter that is not a finite number and a curve that does not check out", () => {
        // Act & Assert
        expect(() => curves.pointAt({ curve: QUARTER_CIRCLE, parameter: Number.NaN })).toThrow(new InputError("`parameter` must be a finite number; it is NaN.", "parameter"));
        expect(() => curves.pointAt({ curve: { ...QUARTER_CIRCLE, multiplicities: [3, 2] }, parameter: 0 })).toThrow("`curve.multiplicities` must add up to 6, the 3 control points plus the degree plus one, not 5.");
    });

    it("should give the point and the derivatives up to the second by default", () => {
        // Act
        const derivatives = curves.derivativesAt({ curve: curves.create({ poles: ARCH }), parameter: 0 });
        const third = curves.derivativesAt({ curve: curves.create({ poles: ARCH }), parameter: 0, order: 3 });

        // Assert
        expect(derivatives).toHaveLength(3);
        expectNear(derivatives[1]!, [3, 6, 0], 1e-14);
        expectNear(derivatives[2]!, [6, -12, 0], 1e-14);
        expectNear(third[3]!, [-12, 0, 0], 1e-13);
        expect(() => curves.derivativesAt({ curve: QUARTER_CIRCLE, order: 4 })).toThrow("`order` must be a whole number from 0 to 3; it is 4.");
    });

    it("should give the unit tangent", () => {
        // Act
        const tangent = curves.tangentAt({ curve: QUARTER_CIRCLE, parameter: 0.5 });

        // Assert
        expectNear(tangent, [-Math.SQRT1_2, Math.SQRT1_2, 0], 1e-15);
    });

    it("should sample each knot span evenly into a polyline, closed for a periodic curve", () => {
        // Act
        const open = curves.toPolyline({ curve: curves.create({ degree: 2, poles: ARCH }), segmentsPerSpan: 4 });
        const closed = curves.toPolyline({ curve: PERIODIC_CIRCLE });

        // Assert
        expect(open.points).toHaveLength(2 * 4 + 1);
        expect(open.isClosed).toBe(false);
        expectNear(open.points[4]!, curves.pointAt({ curve: curves.create({ degree: 2, poles: ARCH }), parameter: 1 }), 1e-15);
        expect(closed.points).toHaveLength(4 * 8);
        expect(closed.isClosed).toBe(true);
        closed.points.forEach((point) => expect(Math.hypot(point[0], point[1])).toBeCloseTo(1, 14));
        expect(() => curves.toPolyline({ curve: QUARTER_CIRCLE, segmentsPerSpan: 0 })).toThrow("`segmentsPerSpan` must be a whole number from 1 to 1000; it is 0.");
        expect(() => curves.toPolyline({ curve: { degree: 1, poles: Array.from({ length: 5000 }, (_, at): Point3 => [at, 0, 0]), knots: Array.from({ length: 5000 }, (_, at) => at), multiplicities: Array.from({ length: 5000 }, (_, at) => (at === 0 || at === 4999 ? 2 : 1)) }, segmentsPerSpan: 1000 })).toThrow("asks for 4999001 points");
    });

    it("should give the control polygon, closed for a periodic curve", () => {
        // Act
        const open = curves.controlPolyline({ curve: QUARTER_CIRCLE });
        const closed = curves.controlPolyline({ curve: PERIODIC_CIRCLE });

        // Assert
        expect(open).toEqual({ points: QUARTER_CIRCLE.poles, isClosed: false });
        expect(closed.isClosed).toBe(true);
    });

    it("should give each control point its parameter, wrapped into the range of a periodic curve, leaving the curve as it was", () => {
        // Arrange
        const clamped = curves.create({ poles: [...ARCH, [5, 1, 0]] });
        const periodic = curves.create({ degree: 3, poles: ARCH, periodic: true });
        const before = structuredClone(periodic);

        // Act
        const along = curves.poleParameters({ curve: clamped });
        const around = curves.poleParameters({ curve: periodic });

        // Assert
        expectNear(along, [0, 1 / 3, 1, 5 / 3, 2], 1e-15);
        expect(around).toEqual([3, 0, 1, 2]);
        expect(periodic).toEqual(before);
        expect(() => curves.poleParameters({ curve: { ...clamped, knots: [0] } })).toThrow(InputError);
    });

    it("should add knots without changing the curve, and refuse knots outside the range, repeated too often or not numbers", () => {
        // Arrange
        const curve = curves.create({ poles: ARCH });

        // Act
        const finer = curves.insertKnots({ curve, knots: [0.25, 0.5, 0.5] });
        const same = curves.insertKnots({ curve, knots: [] });

        // Assert
        expect(finer.knots).toEqual([0, 0.25, 0.5, 1]);
        expect(finer.multiplicities).toEqual([4, 1, 2, 4]);
        spread([0, 1]).forEach((t) => expectNear(curves.pointAt({ curve: finer, parameter: t }), curves.pointAt({ curve, parameter: t }), 1e-14));
        expect(same).toEqual(curve);
        expect(() => curves.insertKnots({ curve, knots: [1] })).toThrow("`knots[0]` is 1; a knot is added inside the curve's range, between 0 and 1.");
        expect(() => curves.insertKnots({ curve, knots: [0.5, 0.5, 0.5, 0.5] })).toThrow("`knots` would make the knot 0.5 repeat 4 times; inside a curve of degree 3 a knot repeats at most 3 times.");
        expect(() => curves.insertKnots({ curve, knots: JSON.parse("\"0.5\"") })).toThrow("`knots` is not a list of numbers.");
        expect(() => curves.insertKnots({ curve, knots: [Number.POSITIVE_INFINITY] })).toThrow("`knots[0]` must be a finite number; it is Infinity.");
    });

    it("should raise the degree without changing the curve, and give a copy when it is already there", () => {
        // Act
        const cubic = curves.elevateDegree({ curve: QUARTER_CIRCLE });
        const same = curves.elevateDegree({ curve: QUARTER_CIRCLE, degree: 2 });

        // Assert
        expect(cubic.degree).toBe(3);
        expect(cubic.weights).toHaveLength(4);
        spread([0, 1]).forEach((t) => expectNear(curves.pointAt({ curve: cubic, parameter: t }), curves.pointAt({ curve: QUARTER_CIRCLE, parameter: t }), 1e-15));
        expect(same).toEqual(QUARTER_CIRCLE);
        expect(same).not.toBe(QUARTER_CIRCLE);
        expect(() => curves.elevateDegree({ curve: QUARTER_CIRCLE, degree: 30 })).toThrow("`degree` must be a whole number from 1 to 25; it is 30.");
    });

    it("should refine to the number of control points asked for without changing the curve, periodic or not", () => {
        // Arrange
        const loop = curves.create({ degree: 3, poles: [[0, 0, 0], [2, 0, 1], [3, 2, 0], [1, 3, 1], [-1, 2, 0]], periodic: true });

        // Act
        const finer = curves.refine({ curve: QUARTER_CIRCLE, poleCount: 7 });
        const finerLoop = curves.refine({ curve: loop, poleCount: 12 });
        const same = curves.refine({ curve: QUARTER_CIRCLE });

        // Assert
        expect(finer.poles).toHaveLength(7);
        expect(finerLoop.poles).toHaveLength(12);
        expect(finerLoop.periodic).toBe(true);
        spread([0, 1]).forEach((t) => expectNear(curves.pointAt({ curve: finer, parameter: t }), curves.pointAt({ curve: QUARTER_CIRCLE, parameter: t }), 1e-15));
        spread([0, 5]).forEach((t) => expectNear(curves.pointAt({ curve: finerLoop, parameter: t }), curves.pointAt({ curve: loop, parameter: t }), 1e-14));
        expect(same).toEqual(QUARTER_CIRCLE);
        expect(same).not.toBe(QUARTER_CIRCLE);
        expect(() => curves.refine({ curve: QUARTER_CIRCLE, poleCount: 1 })).toThrow("`poleCount` must be a whole number from 2 to 1000000; it is 1.");
    });

    it("should reverse a curve, its parameter running over the same range the other way, periodic or not", () => {
        // Arrange
        const wavy = curves.create({ degree: 3, poles: [[0, 0, 0], [2, 6, 1], [5, -3, 2], [8, 4, 0], [11, 0, 1], [14, 5, 3]], weights: [1, 0.5, 2, 1, 3, 1], knots: [0, 0.5, 2, 3], multiplicities: [4, 1, 1, 4] });
        const loop = curves.create({ degree: 3, poles: [[0, 0, 0], [2, 0, 1], [3, 2, 0], [1, 3, 1], [-1, 2, 0]], periodic: true });

        // Act
        const reversed = curves.reverse({ curve: wavy });
        const reversedLoop = curves.reverse({ curve: loop });

        // Assert
        expect(reversed.knots).toEqual([0, 1, 2.5, 3]);
        expect(reversed.poles[0]).toEqual(wavy.poles[5]);
        expect(reversedLoop.periodic).toBe(true);
        spread([0, 3]).forEach((t) => expectNear(curves.pointAt({ curve: reversed, parameter: t }), curves.pointAt({ curve: wavy, parameter: 3 - t }), 1e-13));
        spread([0, 5]).forEach((t) => expectNear(curves.pointAt({ curve: reversedLoop, parameter: t }), curves.pointAt({ curve: loop, parameter: 5 - t }), 1e-13));
        expectNear(curves.reverse({ curve: reversed }).poles.flat(), wavy.poles.flat(), 1e-15);
    });

    it("should clamp a curve onto its end points without changing it, and open a periodic curve where its knots start", () => {
        // Arrange
        const unclamped = curves.create({ degree: 2, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 1], [4, 0, 0]], knots: [0, 1, 2, 3, 4, 5, 6], multiplicities: [1, 1, 1, 1, 1, 1, 1] });
        const loop = curves.create({ degree: 3, poles: [[0, 0, 0], [2, 0, 1], [3, 2, 0], [1, 3, 1], [-1, 2, 0]], periodic: true });

        // Act
        const clamped = curves.clamp({ curve: unclamped });
        const opened = curves.clamp({ curve: loop });
        const already = curves.clamp({ curve: QUARTER_CIRCLE });

        // Assert
        expect([clamped.knots, clamped.multiplicities, clamped.periodic]).toEqual([[2, 3, 4], [3, 1, 3], false]);
        expectNear(clamped.poles[0]!, curves.pointAt({ curve: unclamped, parameter: 2 }), 1e-15);
        spread([2, 4]).forEach((t) => expectNear(curves.pointAt({ curve: clamped, parameter: t }), curves.pointAt({ curve: unclamped, parameter: t }), 1e-14));
        expect([opened.knots[0], opened.knots[opened.knots.length - 1], opened.periodic]).toEqual([0, 5, false]);
        expectNear(opened.poles[0]!, opened.poles[opened.poles.length - 1]!, 1e-14);
        spread([0, 5]).forEach((t) => expectNear(curves.pointAt({ curve: opened, parameter: t }), curves.pointAt({ curve: loop, parameter: t }), 1e-14));
        expect(already).toEqual(QUARTER_CIRCLE);
    });

    it("should split a curve into one Bezier segment per knot span, each the curve over its span", () => {
        // Arrange
        const curve = curves.create({ poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0], [5, 1, 1]], weights: [1, 2, 1, 0.5, 1] });

        // Act
        const segments = curves.bezierSegments({ curve });

        // Assert
        expect(segments.map((segment) => [segment.degree, segment.poles.length, segment.knots, segment.multiplicities])).toEqual([[3, 4, [0, 1], [4, 4]], [3, 4, [1, 2], [4, 4]]]);
        expect(segments.every((segment) => !("periodic" in segment))).toBe(true);
        segments.forEach((segment, at) => spread([at, at + 1]).forEach((t) => expectNear(curves.pointAt({ curve: segment, parameter: t }), curves.pointAt({ curve, parameter: t }), 1e-14)));
    });
});
