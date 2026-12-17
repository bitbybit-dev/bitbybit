import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { checkedPoints, checkedWhole } from "../geometry/input-checks";
import { wrapped } from "../geometry/scalars";
import { counted } from "../text/wording";
import { knotVectorIssue, weightsIssue } from "./checks";
import { distinctKnots, fullKnots, heldInDomain, knotAverages, knotScale, sameKnot } from "./knots";
import { HOMOGENEOUS_STRIDE_3D, MAX_NURBS_DEGREE, MAX_NURBS_POLES, PERIODIC_MARGIN_PERIODS } from "./nurbs.constants";
import { periodicMarginFor, periodicWindow, periodicWindowKnots, periodOf, rewrapped } from "./periodic";
import { copyPoint } from "./refine";
import type { CurveForm, DistinctKnots, RewrappedSurface, SurfaceForm } from "./nurbs-types";

type Point3 = Inputs.Base.Point3;

const propertyOf = (prefix: string, field: string): string => (prefix === "" ? field : prefix.slice(0, -1));

export const checkedDegree = (degree: number, name: string, property: string): void => {
    checkedWhole(degree, property, 1, MAX_NURBS_DEGREE, name);
};

export const checkedPoleCount = (count: number | undefined, name: string): number => {
    if (count === undefined) {
        return 0;
    }
    checkedWhole(count, name, 2, MAX_NURBS_POLES);
    return count;
};

const checkedControlPoints = (points: unknown, least: number, name: string, property: string): void => {
    if (!Array.isArray(points) || points.length < least) {
        const held = Array.isArray(points) ? points.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "control point")}; it needs at least ${least}, the degree plus one.`, property);
    }
    checkedPoints(points, property, name);
};

const checkedWeights = (weights: unknown, count: number, name: string, property: string): void => {
    const given: readonly number[] = Array.isArray(weights) ? weights : [];
    const issue = weightsIssue(given, count);
    if (issue !== undefined) {
        throw new InputError(`\`${name}\` ${issue}.`, property);
    }
    const infinite = given.findIndex((weight) => !Number.isFinite(weight));
    if (infinite >= 0) {
        throw new InputError(`\`${name}[${infinite}]\` is ${String(given[infinite])}; a weight is a finite number above 0.`, property);
    }
};

const checkedNet = (poles: unknown, degrees: readonly [number, number], name: string, property: string): void => {
    if (!Array.isArray(poles) || poles.length < degrees[0] + 1) {
        const held = Array.isArray(poles) ? poles.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "row")} along U; it needs at least ${degrees[0] + 1}, the degree along U plus one.`, property);
    }
    const columns = Array.isArray(poles[0]) ? (poles[0] as unknown[]).length : 0;
    poles.forEach((row, at) => {
        if (Array.isArray(row) && row.length !== columns) {
            throw new InputError(`\`${name}[${at}]\` holds ${counted(row.length, "point")} where the first row holds ${columns}; every row holds the same number.`, property);
        }
        checkedControlPoints(row, degrees[1] + 1, `${name}[${at}]`, property);
    });
};

const checkedWeightNet = (weights: unknown, poles: readonly Point3[][], name: string, property: string): void => {
    if (!Array.isArray(weights) || weights.length !== poles.length) {
        throw new InputError(`\`${name}\` holds ${counted(Array.isArray(weights) ? weights.length : 0, "row")} for ${counted(poles.length, "row")} of control points; it needs one per row.`, property);
    }
    weights.forEach((row, at) => checkedWeights(row, poles[at]!.length, `${name}[${at}]`, property));
};

const checkedKnotValues = (knots: unknown, name: string, property: string): readonly number[] => {
    if (!Array.isArray(knots) || knots.length < 2) {
        const held = Array.isArray(knots) ? knots.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, "knot")}; it needs at least two.`, property);
    }
    knots.forEach((knot: unknown, at) => {
        if (typeof knot !== "number" || !Number.isFinite(knot)) {
            throw new InputError(`\`${name}[${at}]\` is not a finite number.`, property);
        }
    });
    return knots as readonly number[];
};

const checkedDistinctKnots = (knots: readonly number[], name: string, property: string): void => {
    const scale = knotScale(knots);
    knots.forEach((knot, at) => {
        const before = knots[at - 1];
        if (before !== undefined && sameKnot(knot, before, scale)) {
            throw new InputError(`\`${name}[${at}]\` is ${knot}, too close to the knot before it, ${before}, to tell them apart; give one knot that repeats instead.`, property);
        }
    });
};

export const checkedKnots = (degree: number, poleCount: number, knots: readonly number[], multiplicities: readonly number[], periodic: boolean, names: readonly [string, string, string]): void => {
    const [knotsName, multiplicitiesName, root] = names;
    const values = checkedKnotValues(knots, knotsName, root);
    const issue = knotVectorIssue({ degree, poleCount, knots: values, multiplicities, periodic });
    if (issue !== undefined) {
        throw new InputError(`\`${issue.property === "knots" ? knotsName : multiplicitiesName}\` ${issue.message}.`, root);
    }
    checkedDistinctKnots(values, knotsName, root);
};

export const uniformKnots = (poleCount: number, degree: number, periodic: boolean): DistinctKnots => {
    if (periodic) {
        return { knots: Array.from({ length: poleCount + 1 }, (_, at) => at), multiplicities: new Array<number>(poleCount + 1).fill(1) };
    }
    const spans = poleCount - degree;
    return { knots: Array.from({ length: spans + 1 }, (_, at) => at), multiplicities: Array.from({ length: spans + 1 }, (_, at) => (at === 0 || at === spans ? degree + 1 : 1)) };
};

export const givenOrUniformKnots = (knots: number[] | undefined, multiplicities: number[] | undefined, spacing: readonly [number, number, boolean], names: readonly [string, string]): DistinctKnots => {
    if ((knots === undefined) !== (multiplicities === undefined)) {
        throw new InputError(`\`${names[0]}\` and \`${names[1]}\` come together: give both, or leave both out for knots spaced evenly.`, knots === undefined ? names[0] : names[1]);
    }
    const [poleCount, degree, periodic] = spacing;
    return knots === undefined || multiplicities === undefined ? uniformKnots(poleCount, degree, periodic) : { knots, multiplicities };
};

export const checkedCurvePoles = (degree: number, poles: unknown, prefix: string): void => {
    checkedDegree(degree, `${prefix}degree`, propertyOf(prefix, "degree"));
    checkedControlPoints(poles, degree + 1, `${prefix}poles`, propertyOf(prefix, "poles"));
};

export const checkedCurve = (curve: Inputs.Base.NurbsCurve, prefix: string): void => {
    if (curve === null || typeof curve !== "object") {
        throw new InputError(`\`${prefix.slice(0, -1)}\` is not a NURBS curve.`, prefix.slice(0, -1));
    }
    checkedCurvePoles(curve.degree, curve.poles, prefix);
    if (curve.weights !== undefined) {
        checkedWeights(curve.weights, curve.poles.length, `${prefix}weights`, propertyOf(prefix, "weights"));
    }
    checkedKnots(curve.degree, curve.poles.length, curve.knots, curve.multiplicities, curve.periodic === true, [`${prefix}knots`, `${prefix}multiplicities`, propertyOf(prefix, "knots")]);
};

export const checkedSurfacePoles = (degrees: readonly [number, number], poles: unknown, prefix: string): void => {
    checkedDegree(degrees[0], `${prefix}degreeU`, propertyOf(prefix, "degreeU"));
    checkedDegree(degrees[1], `${prefix}degreeV`, propertyOf(prefix, "degreeV"));
    checkedNet(poles, degrees, `${prefix}poles`, propertyOf(prefix, "poles"));
};

export const checkedSurface = (surface: Inputs.Base.NurbsSurface, prefix: string): void => {
    if (surface === null || typeof surface !== "object") {
        throw new InputError(`\`${prefix.slice(0, -1)}\` is not a NURBS surface.`, prefix.slice(0, -1));
    }
    checkedSurfacePoles([surface.degreeU, surface.degreeV], surface.poles, prefix);
    if (surface.weights !== undefined) {
        checkedWeightNet(surface.weights, surface.poles, `${prefix}weights`, propertyOf(prefix, "weights"));
    }
    checkedKnots(surface.degreeU, surface.poles.length, surface.knotsU, surface.multiplicitiesU, surface.periodicU === true, [`${prefix}knotsU`, `${prefix}multiplicitiesU`, propertyOf(prefix, "knotsU")]);
    checkedKnots(surface.degreeV, surface.poles[0]!.length, surface.knotsV, surface.multiplicitiesV, surface.periodicV === true, [`${prefix}knotsV`, `${prefix}multiplicitiesV`, propertyOf(prefix, "knotsV")]);
};

export const homogeneousPoints = (poles: readonly Point3[], weights: readonly number[] | undefined): Float64Array => {
    const points = new Float64Array(poles.length * HOMOGENEOUS_STRIDE_3D);
    poles.forEach((pole, at) => {
        const weight = weights?.[at] ?? 1;
        points.set([pole[0] * weight, pole[1] * weight, pole[2] * weight, weight], at * HOMOGENEOUS_STRIDE_3D);
    });
    return points;
};

export const projectedPoles = (points: Float64Array, stride: number): Point3[] => Array.from({ length: points.length / stride }, (_, at) => {
    const weight = points[at * stride + stride - 1]!;
    return [points[at * stride]! / weight, points[at * stride + 1]! / weight, points[at * stride + 2]! / weight];
});

export const weightsOf = (points: Float64Array, stride: number): number[] => Array.from({ length: points.length / stride }, (_, at) => points[at * stride + stride - 1]!);

export const curveFormOf = (curve: Inputs.Base.NurbsCurve, extraDegree = -1): CurveForm => {
    const points = homogeneousPoints(curve.poles, curve.weights);
    if (curve.periodic === true) {
        const margin = extraDegree < 0 ? 0 : periodicMarginFor(curve.degree + extraDegree, curve.poles.length, PERIODIC_MARGIN_PERIODS);
        return periodicWindow(curve.degree, curve.knots, curve.multiplicities, points, HOMOGENEOUS_STRIDE_3D, margin);
    }
    return { degree: curve.degree, knots: fullKnots(curve.knots, curve.multiplicities), points, stride: HOMOGENEOUS_STRIDE_3D };
};

export const curveOf = (form: CurveForm, like: Inputs.Base.NurbsCurve): Inputs.Base.NurbsCurve => {
    const periodic = like.periodic === true;
    const written = periodic ? rewrapped(form, periodOf(like.knots)) : { ...distinctKnots(form.knots), points: form.points };
    return {
        degree: form.degree,
        poles: projectedPoles(written.points, form.stride),
        ...(like.weights === undefined ? {} : { weights: weightsOf(written.points, form.stride) }),
        knots: written.knots,
        multiplicities: written.multiplicities,
        ...(like.periodic === undefined ? {} : { periodic: like.periodic }),
    };
};

export const transposedPoints = (points: Float64Array, countU: number, countV: number, stride: number): Float64Array => {
    const transposed = new Float64Array(points.length);
    for (let i = 0; i < countU; i++) {
        for (let j = 0; j < countV; j++) {
            copyPoint(points, i * countV + j, transposed, j * countU + i, stride);
        }
    }
    return transposed;
};

export const transposedSurface = (form: SurfaceForm): SurfaceForm => ({
    degreeU: form.degreeV,
    degreeV: form.degreeU,
    knotsU: form.knotsV,
    knotsV: form.knotsU,
    points: transposedPoints(form.points, form.countU, form.countV, form.stride),
    countU: form.countV,
    countV: form.countU,
    stride: form.stride,
});

export const alongU = (form: SurfaceForm): CurveForm => ({ degree: form.degreeU, knots: form.knotsU, points: form.points, stride: form.countV * form.stride });

export const fromAlongU = (curve: CurveForm, like: SurfaceForm): SurfaceForm => ({
    ...like,
    degreeU: curve.degree,
    knotsU: curve.knots,
    points: curve.points,
    countU: curve.points.length / curve.stride,
});

export const appliedAlongU = (form: SurfaceForm, operation: (curve: CurveForm) => CurveForm): SurfaceForm => fromAlongU(operation(alongU(form)), form);

export const appliedAlongV = (form: SurfaceForm, operation: (curve: CurveForm) => CurveForm): SurfaceForm => transposedSurface(appliedAlongU(transposedSurface(form), operation));

export const homogeneousNet = (poles: readonly Point3[][], weights: readonly number[][] | undefined): Float64Array => {
    const columns = poles[0]!.length;
    const points = new Float64Array(poles.length * columns * HOMOGENEOUS_STRIDE_3D);
    poles.forEach((row, at) => points.set(homogeneousPoints(row, weights?.[at]), at * columns * HOMOGENEOUS_STRIDE_3D));
    return points;
};

export const surfaceFormOf = (surface: Inputs.Base.NurbsSurface, extraDegrees: readonly [number, number] = [-1, -1]): SurfaceForm => {
    const countV = surface.poles[0]!.length;
    const flat: SurfaceForm = {
        degreeU: surface.degreeU,
        degreeV: surface.degreeV,
        knotsU: fullKnots(surface.knotsU, surface.multiplicitiesU),
        knotsV: fullKnots(surface.knotsV, surface.multiplicitiesV),
        points: homogeneousNet(surface.poles, surface.weights),
        countU: surface.poles.length,
        countV,
        stride: HOMOGENEOUS_STRIDE_3D,
    };
    const marginOf = (degree: number, count: number, extra: number): number => (extra < 0 ? 0 : periodicMarginFor(degree + extra, count, PERIODIC_MARGIN_PERIODS));
    const windowedU = surface.periodicU === true
        ? appliedAlongU(flat, (curve) => periodicWindow(curve.degree, surface.knotsU, surface.multiplicitiesU, curve.points, curve.stride, marginOf(surface.degreeU, surface.poles.length, extraDegrees[0])))
        : flat;
    return surface.periodicV === true
        ? appliedAlongV(windowedU, (curve) => periodicWindow(curve.degree, surface.knotsV, surface.multiplicitiesV, curve.points, curve.stride, marginOf(surface.degreeV, countV, extraDegrees[1])))
        : windowedU;
};

const rewrappedAlongU = (form: SurfaceForm, knots: readonly number[]): RewrappedSurface => {
    const written = rewrapped(alongU(form), periodOf(knots));
    return {
        form: { ...form, knotsU: fullKnots(written.knots, written.multiplicities), points: written.points, countU: written.points.length / (form.countV * form.stride) },
        knots: { knots: written.knots, multiplicities: written.multiplicities },
    };
};

export const surfaceOf = (form: SurfaceForm, like: Inputs.Base.NurbsSurface): Inputs.Base.NurbsSurface => {
    const alongUWrapped = like.periodicU === true ? rewrappedAlongU(form, like.knotsU) : { form, knots: distinctKnots(form.knotsU) };
    const transposed = transposedSurface(alongUWrapped.form);
    const alongVWrapped = like.periodicV === true ? rewrappedAlongU(transposed, like.knotsV) : { form: transposed, knots: distinctKnots(transposed.knotsU) };
    const result = transposedSurface(alongVWrapped.form);
    const rows = Array.from({ length: result.countU }, (_, at) => result.points.subarray(at * result.countV * result.stride, (at + 1) * result.countV * result.stride));
    return {
        degreeU: result.degreeU,
        degreeV: result.degreeV,
        poles: rows.map((row) => projectedPoles(row, result.stride)),
        ...(like.weights === undefined ? {} : { weights: rows.map((row) => weightsOf(row, result.stride)) }),
        knotsU: alongUWrapped.knots.knots,
        multiplicitiesU: alongUWrapped.knots.multiplicities,
        knotsV: alongVWrapped.knots.knots,
        multiplicitiesV: alongVWrapped.knots.multiplicities,
        ...(like.periodicU === undefined ? {} : { periodicU: like.periodicU }),
        ...(like.periodicV === undefined ? {} : { periodicV: like.periodicV }),
    };
};

export const spanKnots = (degree: number, knots: readonly number[], multiplicities: readonly number[], periodic: boolean | undefined): number[] => {
    if (periodic === true) {
        return [...knots];
    }
    const full = fullKnots(knots, multiplicities);
    return distinctKnots(full, degree, full.length - degree).knots;
};

export const parameterOn = (t: number, knots: readonly number[], periodic: boolean | undefined): number => {
    if (periodic !== true) {
        return t;
    }
    const { first, last } = periodOf(knots);
    return wrapped(t, first, last);
};

export const poleParameters = (degree: number, knots: readonly number[], multiplicities: readonly number[], count: number, periodic: boolean | undefined): number[] => {
    if (periodic !== true) {
        const full = fullKnots(knots, multiplicities);
        return knotAverages(degree, full, count).map((t) => heldInDomain(t, degree, full));
    }
    return knotAverages(degree, periodicWindowKnots(degree, knots, multiplicities, count, 0), count).map((t) => parameterOn(t, knots, true));
};

export const copiedCurve = (curve: Inputs.Base.NurbsCurve): Inputs.Base.NurbsCurve => ({
    degree: curve.degree,
    poles: curve.poles.map((pole) => [pole[0], pole[1], pole[2]]),
    ...(curve.weights === undefined ? {} : { weights: [...curve.weights] }),
    knots: [...curve.knots],
    multiplicities: [...curve.multiplicities],
    ...(curve.periodic === undefined ? {} : { periodic: curve.periodic }),
});

export const copiedSurface = (surface: Inputs.Base.NurbsSurface, poles: Point3[][] = surface.poles): Inputs.Base.NurbsSurface => ({
    degreeU: surface.degreeU,
    degreeV: surface.degreeV,
    poles: poles.map((row) => row.map((pole) => [pole[0], pole[1], pole[2]])),
    ...(surface.weights === undefined ? {} : { weights: surface.weights.map((row) => [...row]) }),
    knotsU: [...surface.knotsU],
    multiplicitiesU: [...surface.multiplicitiesU],
    knotsV: [...surface.knotsV],
    multiplicitiesV: [...surface.multiplicitiesV],
    ...(surface.periodicU === undefined ? {} : { periodicU: surface.periodicU }),
    ...(surface.periodicV === undefined ? {} : { periodicV: surface.periodicV }),
});
