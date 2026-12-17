import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type * as Inputs from "../../../inputs";
import { curveElevated, curvePointAt, curvePoleParameters, curveWithKnots, reversedNurbsCurve, curveDerivativesAt } from "./curve-operations";
import { bezierSegments } from "./decompose";
import { curveDerivativesInto, curveScratch } from "./evaluate";
import { curveFormOf, curveOf, surfaceFormOf, surfaceOf, transposedSurface } from "./forms";
import { surfaceBezierPatches, surfaceDerivativesAt, surfaceElevated, surfacePointAt, surfaceRefined } from "./surface-operations";
import { curveArbitrary, curveRange, expectNear, RELATIVE, RUNS, SEED, sizeOf, spread, surfaceArbitrary, surfaceRanges } from "./__test__/nurbs-samples";

type Curve = Inputs.Base.NurbsCurve;
type Surface = Inputs.Base.NurbsSurface;
type Point3 = Inputs.Base.Point3;
type CurveSampler = (t: number) => Point3;
type SurfaceSampler = (u: number, v: number) => Point3;

const interiorShares = fc.uniqueArray(fc.integer({ min: 1, max: 99 }), { minLength: 1, maxLength: 4 }).map((hundredths) => hundredths.map((value) => value / 100));

const insideRange = (curve: Curve, shares: readonly number[]): number[] => {
    const [first, last] = curveRange(curve);
    return shares.map((share) => first + (last - first) * share);
};

const bezierSampler = (curve: Curve): CurveSampler => {
    const segments = bezierSegments(curveFormOf(curve));
    return (t) => {
        const segment = segments.find((candidate) => t <= candidate.end) ?? segments[segments.length - 1]!;
        const out = curveDerivativesInto(segment.form, t, curveScratch(segment.form.degree, segment.form.stride, 0), new Float64Array(3));
        return [out[0]!, out[1]!, out[2]!];
    };
};

const sampled = (curve: Curve): CurveSampler => (t) => curvePointAt(curve, t);

const CURVE_OPERATIONS: readonly { readonly name: string; readonly apply: (curve: Curve, shares: number[]) => CurveSampler }[] = [
    { name: "inserting knots", apply: (curve, shares) => sampled(curveWithKnots(curve, insideRange(curve, shares))) },
    { name: "inserting one knot as often as the degree allows", apply: (curve, shares) => sampled(curveWithKnots(curve, insideRange(curve, shares.slice(0, 1)).flatMap((value) => new Array<number>(curve.degree).fill(value)))) },
    { name: "elevating the degree by one", apply: (curve) => sampled(curveElevated(curve, curve.degree + 1)) },
    { name: "elevating the degree by two", apply: (curve) => sampled(curveElevated(curve, curve.degree + 2)) },
    { name: "splitting into Bezier pieces", apply: (curve) => bezierSampler(curve) },
    { name: "unwrapping and wrapping again", apply: (curve) => sampled(curveOf(curveFormOf(curve, 0), curve)) },
    { name: "reversing twice", apply: (curve) => sampled(reversedNurbsCurve(reversedNurbsCurve(curve))) },
];

const patchSampler = (surface: Surface): SurfaceSampler => {
    const patches = surfaceBezierPatches(surface);
    return (u, v) => {
        const patch = patches.find((candidate) => u <= candidate.knotsU[1]! && v <= candidate.knotsV[1]!) ?? patches[patches.length - 1]!;
        return surfacePointAt(patch, u, v);
    };
};

const surfaceSampled = (surface: Surface): SurfaceSampler => (u, v) => surfacePointAt(surface, u, v);

const SURFACE_OPERATIONS: readonly { readonly name: string; readonly apply: (surface: Surface) => SurfaceSampler }[] = [
    { name: "refining along U and V", apply: (surface) => surfaceSampled(surfaceRefined(surface, surface.poles.length + 3, surface.poles[0]!.length + 2)) },
    { name: "elevating the degrees", apply: (surface) => surfaceSampled(surfaceElevated(surface, surface.degreeU + 1, surface.degreeV + 2)) },
    { name: "splitting into Bezier patches", apply: (surface) => patchSampler(surface) },
    { name: "unwrapping and wrapping again", apply: (surface) => surfaceSampled(surfaceOf(surfaceFormOf(surface, [0, 0]), surface)) },
    { name: "transposing twice", apply: (surface) => surfaceSampled(surfaceOf(transposedSurface(transposedSurface(surfaceFormOf(surface))), surface)) },
];

const centralDifference = (at: (t: number) => readonly number[], t: number, h: number, order: number): number[] => {
    const ahead = at(t + h);
    const behind = at(t - h);
    if (order === 1) {
        return ahead.map((value, axis) => (value - behind[axis]!) / (2 * h));
    }
    const here = at(t);
    return ahead.map((value, axis) => (value - 2 * here[axis]! + behind[axis]!) / (h * h));
};

const insideSpan = (knots: readonly number[], share: number, spanShare: number): number => {
    const span = Math.min(knots.length - 2, Math.floor(spanShare * (knots.length - 1)));
    return knots[span]! + (knots[span + 1]! - knots[span]!) * (0.25 + 0.5 * share);
};

const distinctInRange = (degree: number, knots: readonly number[], multiplicities: readonly number[], periodic: boolean | undefined): number[] => {
    const full = knots.flatMap((knot, at) => new Array<number>(multiplicities[at]!).fill(knot));
    const [first, last] = periodic === true ? [knots[0]!, knots[knots.length - 1]!] : [full[degree]!, full[full.length - degree - 1]!];
    return knots.filter((knot) => knot >= first && knot <= last);
};

describe("NURBS operations that keep the shape", () => {
    CURVE_OPERATIONS.forEach(({ name, apply }) => {
        it(`should keep every point of a curve, rational or not, clamped, unclamped or periodic, when ${name}`, () => {
            // Act & Assert
            fc.assert(fc.property(fc.oneof(curveArbitrary(), curveArbitrary({ clamped: false, periodic: false })), interiorShares, (curve, shares) => {
                const after = apply(curve, shares);
                const tolerance = RELATIVE * sizeOf(curve.poles);
                spread(curveRange(curve)).forEach((t) => expectNear(after(t), curvePointAt(curve, t), tolerance));
            }), { seed: SEED, numRuns: RUNS });
        });
    });

    SURFACE_OPERATIONS.forEach(({ name, apply }) => {
        it(`should keep every point of a surface, rational or not, periodic or not in each direction, when ${name}`, () => {
            // Act & Assert
            fc.assert(fc.property(surfaceArbitrary(), (surface) => {
                const after = apply(surface);
                const tolerance = RELATIVE * sizeOf(surface.poles.flat());
                const [rangeU, rangeV] = surfaceRanges(surface);
                spread(rangeU, 8).forEach((u) => spread(rangeV, 8).forEach((v) => expectNear(after(u, v), surfacePointAt(surface, u, v), tolerance)));
            }), { seed: SEED, numRuns: RUNS / 2 });
        });
    });
});

describe("NURBS derivatives", () => {
    it("should give curve derivatives up to the second that central finite differences agree with inside every span", () => {
        // Act & Assert
        fc.assert(fc.property(curveArbitrary({ maxDegree: 3 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 0.999, noNaN: true }), (curve, share, spanShare) => {
            const t = insideSpan(distinctInRange(curve.degree, curve.knots, curve.multiplicities, curve.periodic), share, spanShare);
            const [, first, second] = curveDerivativesAt(curve, t, 2);
            const at = (value: number): Point3 => curvePointAt(curve, value);
            const scale = sizeOf([first!, second!]);
            expectNear(first!, centralDifference(at, t, 1e-5, 1), 1e-6 * scale);
            expectNear(second!, centralDifference(at, t, 1e-4, 2), 1e-4 * scale);
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should give surface derivatives up to the second, mixed ones included, that central finite differences agree with", () => {
        // Act & Assert
        fc.assert(fc.property(surfaceArbitrary(), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 0.999, noNaN: true }), (surface, shareU, shareV, spanShare) => {
            const u = insideSpan(distinctInRange(surface.degreeU, surface.knotsU, surface.multiplicitiesU, surface.periodicU), shareU, spanShare);
            const v = insideSpan(distinctInRange(surface.degreeV, surface.knotsV, surface.multiplicitiesV, surface.periodicV), shareV, spanShare);
            const derivatives = surfaceDerivativesAt(surface, u, v, 2);
            const alongU = (value: number): Point3 => surfacePointAt(surface, value, v);
            const alongV = (value: number): Point3 => surfacePointAt(surface, u, value);
            const crossed = (value: number): Point3 => surfaceDerivativesAt(surface, value, v, 1)[0]![1]!;
            const scale = sizeOf(derivatives.flat());
            expectNear(derivatives[1]![0]!, centralDifference(alongU, u, 1e-5, 1), 1e-6 * scale);
            expectNear(derivatives[0]![1]!, centralDifference(alongV, v, 1e-5, 1), 1e-6 * scale);
            expectNear(derivatives[2]![0]!, centralDifference(alongU, u, 1e-4, 2), 1e-4 * scale);
            expectNear(derivatives[0]![2]!, centralDifference(alongV, v, 1e-4, 2), 1e-4 * scale);
            expectNear(derivatives[1]![1]!, centralDifference(crossed, u, 1e-5, 1), 1e-5 * scale);
        }), { seed: SEED, numRuns: RUNS / 2 });
    });

    it("should trace a straight line at its own parameter when each control point sits at its pole parameter", () => {
        // Act & Assert
        fc.assert(fc.property(curveArbitrary({ periodic: false, rational: false }), interiorShares, (curve, shares) => {
            const line: Curve = { ...curve, poles: curvePoleParameters(curve).map((t): Point3 => [t, 2 * t, 0]) };
            const [first, last] = curveRange(curve);
            const tolerance = 1e-12 * Math.max(1, Math.abs(first), Math.abs(last));
            insideRange(curve, shares).forEach((t) => expectNear(curvePointAt(line, t), [t, 2 * t, 0], tolerance * 2));
        }), { seed: SEED, numRuns: RUNS });
    });

    it("should keep a periodic curve as smooth across its seam as its knot there allows", () => {
        // Act & Assert
        fc.assert(fc.property(curveArbitrary({ periodic: true }), (curve) => {
            const [first, last] = curveRange(curve);
            const smoothness = curve.degree - curve.multiplicities[0]!;
            const start = curveDerivativesAt(curve, first, Math.min(3, smoothness));
            const tolerance = 1e-9 * sizeOf(start);
            const end = curveDerivativesAt(curve, last - 1e-13 * (last - first), Math.min(3, smoothness));
            expect(start.length).toBe(Math.min(3, smoothness) + 1);
            start.forEach((value, order) => expectNear(end[order]!, value, tolerance * 10 ** (order * 2)));
        }), { seed: SEED, numRuns: RUNS });
    });
});
