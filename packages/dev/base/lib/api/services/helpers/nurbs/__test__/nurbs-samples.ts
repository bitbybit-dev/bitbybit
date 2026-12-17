import fc from "fast-check";
import { expect } from "vitest";
import type * as Inputs from "../../../../inputs";

type Curve = Inputs.Base.NurbsCurve;
type Surface = Inputs.Base.NurbsSurface;
type Point3 = Inputs.Base.Point3;

export const SEED = 20261215;
export const RUNS = 120;
export const RELATIVE = 1e-12;
export const SAMPLES = 24;

export interface KnotLayout {
    readonly degree: number;
    readonly knots: number[];
    readonly multiplicities: number[];
    readonly periodic: boolean;
    readonly poleCount: number;
}

export interface CurveShape {
    readonly periodic?: boolean;
    readonly rational?: boolean;
    readonly clamped?: boolean;
    readonly maxDegree?: number;
}

const coordinate = fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true });
const point: fc.Arbitrary<Point3> = fc.tuple(coordinate, coordinate, coordinate);
const weight = fc.double({ min: 0.25, max: 4, noNaN: true, noDefaultInfinity: true });

const fullOf = (knots: readonly number[], multiplicities: readonly number[]): number[] => knots.flatMap((knot, at) => new Array<number>(multiplicities[at]!).fill(knot));

const distinctValues = (count: number): fc.Arbitrary<number[]> => fc.tuple(
    fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
    fc.array(fc.double({ min: 0.2, max: 3, noNaN: true, noDefaultInfinity: true }), { minLength: count - 1, maxLength: count - 1 }),
).map(([start, gaps]) => gaps.reduce((values, gap) => [...values, values[values.length - 1]! + gap], [start]));

export const layoutArbitrary = (degree: number, periodic: boolean, clamped: boolean): fc.Arbitrary<KnotLayout> => fc.integer({ min: 2, max: 6 }).chain((count) => fc.tuple(
    distinctValues(count),
    fc.array(fc.integer({ min: 1, max: degree }), { minLength: count, maxLength: count }),
    fc.integer({ min: 1, max: degree + 1 }),
    fc.integer({ min: 1, max: degree + 1 }),
)).map(([knots, inner, first, last]): KnotLayout => {
    if (periodic) {
        const multiplicities = [...inner.slice(0, -1), inner[0]!];
        return { degree, knots, multiplicities, periodic, poleCount: multiplicities.slice(0, -1).reduce((sum, value) => sum + value, 0) };
    }
    const multiplicities = inner.map((value, at) => {
        if (at === 0) {
            return clamped ? degree + 1 : first;
        }
        return at === inner.length - 1 ? (clamped ? degree + 1 : last) : value;
    });
    return { degree, knots, multiplicities, periodic, poleCount: multiplicities.reduce((sum, value) => sum + value, 0) - degree - 1 };
}).filter((layout) => {
    if (layout.poleCount < degree + 1) {
        return false;
    }
    if (layout.periodic) {
        return true;
    }
    const full = fullOf(layout.knots, layout.multiplicities);
    return full[degree]! < full[full.length - degree - 1]!;
});

export const curveArbitrary = (shape: CurveShape = {}): fc.Arbitrary<Curve> => fc.tuple(
    fc.integer({ min: 1, max: shape.maxDegree ?? 4 }),
    shape.periodic === undefined ? fc.boolean() : fc.constant(shape.periodic),
    shape.rational === undefined ? fc.boolean() : fc.constant(shape.rational),
).chain(([degree, periodic, rational]) => layoutArbitrary(degree, periodic, shape.clamped ?? !periodic).chain((layout) => fc.tuple(
    fc.array(point, { minLength: layout.poleCount, maxLength: layout.poleCount }),
    fc.array(weight, { minLength: layout.poleCount, maxLength: layout.poleCount }),
).map(([poles, weights]): Curve => ({
    degree,
    poles,
    ...(rational ? { weights } : {}),
    knots: layout.knots,
    multiplicities: layout.multiplicities,
    periodic,
}))));

export const surfaceArbitrary = (shape: { readonly periodicU?: boolean; readonly periodicV?: boolean; readonly rational?: boolean } = {}): fc.Arbitrary<Surface> => fc.tuple(
    fc.integer({ min: 1, max: 3 }),
    fc.integer({ min: 1, max: 3 }),
    shape.periodicU === undefined ? fc.boolean() : fc.constant(shape.periodicU),
    shape.periodicV === undefined ? fc.boolean() : fc.constant(shape.periodicV),
    shape.rational === undefined ? fc.boolean() : fc.constant(shape.rational),
).chain(([degreeU, degreeV, periodicU, periodicV, rational]) => fc.tuple(
    layoutArbitrary(degreeU, periodicU, !periodicU),
    layoutArbitrary(degreeV, periodicV, !periodicV),
).filter(([u, v]) => u.poleCount * v.poleCount <= 64).chain(([u, v]) => fc.tuple(
    fc.array(fc.array(point, { minLength: v.poleCount, maxLength: v.poleCount }), { minLength: u.poleCount, maxLength: u.poleCount }),
    fc.array(fc.array(weight, { minLength: v.poleCount, maxLength: v.poleCount }), { minLength: u.poleCount, maxLength: u.poleCount }),
).map(([poles, weights]): Surface => ({
    degreeU,
    degreeV,
    poles,
    ...(rational ? { weights } : {}),
    knotsU: u.knots,
    multiplicitiesU: u.multiplicities,
    knotsV: v.knots,
    multiplicitiesV: v.multiplicities,
    periodicU,
    periodicV,
}))));

export const rangeOf = (degree: number, knots: readonly number[], multiplicities: readonly number[], periodic: boolean | undefined): [number, number] => {
    if (periodic === true) {
        return [knots[0]!, knots[knots.length - 1]!];
    }
    const full = fullOf(knots, multiplicities);
    return [full[degree]!, full[full.length - degree - 1]!];
};

export const curveRange = (curve: Curve): [number, number] => rangeOf(curve.degree, curve.knots, curve.multiplicities, curve.periodic);

export const surfaceRanges = (surface: Surface): [[number, number], [number, number]] => [
    rangeOf(surface.degreeU, surface.knotsU, surface.multiplicitiesU, surface.periodicU),
    rangeOf(surface.degreeV, surface.knotsV, surface.multiplicitiesV, surface.periodicV),
];

export const spread = (range: readonly [number, number], count = SAMPLES): number[] => Array.from({ length: count + 1 }, (_, at) => (at === count ? range[1] : range[0] + ((range[1] - range[0]) * at) / count));

export const sizeOf = (points: readonly Point3[]): number => Math.max(1, ...points.flatMap((value) => value.map(Math.abs)));

export const expectNear = (actual: readonly number[], expected: readonly number[], tolerance: number): void => {
    expect(actual.length).toBe(expected.length);
    const worst = Math.max(0, ...actual.map((value, at) => Math.abs(value - expected[at]!)));
    expect(worst).toBeLessThanOrEqual(tolerance);
};

const step = (knots: readonly number[], i: number, t: number, end: number): number => {
    if (t === end) {
        return knots[i]! < knots[i + 1]! && knots[i + 1] === end ? 1 : 0;
    }
    return knots[i]! <= t && t < knots[i + 1]! ? 1 : 0;
};

export const coxDeBoor = (knots: readonly number[], i: number, degree: number, t: number, end: number): number => {
    if (degree === 0) {
        return step(knots, i, t, end);
    }
    const leftWidth = knots[i + degree]! - knots[i]!;
    const rightWidth = knots[i + degree + 1]! - knots[i + 1]!;
    const left = leftWidth > 0 ? ((t - knots[i]!) / leftWidth) * coxDeBoor(knots, i, degree - 1, t, end) : 0;
    const right = rightWidth > 0 ? ((knots[i + degree + 1]! - t) / rightWidth) * coxDeBoor(knots, i + 1, degree - 1, t, end) : 0;
    return left + right;
};

export const oracleCurvePoint = (curve: Curve, t: number): Point3 => {
    const full = fullOf(curve.knots, curve.multiplicities);
    const end = full[full.length - curve.degree - 1]!;
    let x = 0;
    let y = 0;
    let z = 0;
    let w = 0;
    curve.poles.forEach((pole, i) => {
        const share = coxDeBoor(full, i, curve.degree, t, end) * (curve.weights?.[i] ?? 1);
        x += share * pole[0];
        y += share * pole[1];
        z += share * pole[2];
        w += share;
    });
    return [x / w, y / w, z / w];
};

export const oracleSurfacePoint = (surface: Surface, u: number, v: number): Point3 => {
    const fullU = fullOf(surface.knotsU, surface.multiplicitiesU);
    const fullV = fullOf(surface.knotsV, surface.multiplicitiesV);
    const endU = fullU[fullU.length - surface.degreeU - 1]!;
    const endV = fullV[fullV.length - surface.degreeV - 1]!;
    let x = 0;
    let y = 0;
    let z = 0;
    let w = 0;
    surface.poles.forEach((row, i) => row.forEach((pole, j) => {
        const share = coxDeBoor(fullU, i, surface.degreeU, u, endU) * coxDeBoor(fullV, j, surface.degreeV, v, endV) * (surface.weights?.[i]?.[j] ?? 1);
        x += share * pole[0];
        y += share * pole[1];
        z += share * pole[2];
        w += share;
    }));
    return [x / w, y / w, z / w];
};

export const QUARTER_CIRCLE: Curve = {
    degree: 2,
    poles: [[1, 0, 0], [1, 1, 0], [0, 1, 0]],
    weights: [1, Math.SQRT1_2, 1],
    knots: [0, 1],
    multiplicities: [3, 3],
};

export const PERIODIC_CIRCLE: Curve = {
    degree: 2,
    poles: [[1, 0, 0], [1, 1, 0], [0, 1, 0], [-1, 1, 0], [-1, 0, 0], [-1, -1, 0], [0, -1, 0], [1, -1, 0]],
    weights: [1, Math.SQRT1_2, 1, Math.SQRT1_2, 1, Math.SQRT1_2, 1, Math.SQRT1_2],
    knots: [0, 1, 2, 3, 4],
    multiplicities: [2, 2, 2, 2, 2],
    periodic: true,
};

export const PERIODIC_CYLINDER: Surface = {
    degreeU: 2,
    degreeV: 1,
    poles: PERIODIC_CIRCLE.poles.map(([x, y]) => [[x, y, 0], [x, y, 3]]),
    weights: PERIODIC_CIRCLE.weights!.map((value) => [value, value]),
    knotsU: [0, 1, 2, 3, 4],
    multiplicitiesU: [2, 2, 2, 2, 2],
    knotsV: [0, 1],
    multiplicitiesV: [2, 2],
    periodicU: true,
    periodicV: false,
};
