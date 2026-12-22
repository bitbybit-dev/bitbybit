import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { refinedSurfaceMesh } from "../curves/surface-triangulation";
import { checkedMapBuffer, checkedNumber, checkedNumberList, checkedVector, checkedWhole } from "../geometry/input-checks";
import { transposed } from "../geometry/matrices";
import { add3, vectorAt } from "../geometry/vectors";
import { basisScratch, heldRows } from "./basis";
import { refinedAlong, reversedNurbsCurve } from "./curve-operations";
import { bezierSegments } from "./decompose";
import { elevatedCurve } from "./elevate";
import { homogeneousDerivativesInto, surfaceDerivativesInto, surfaceScratch } from "./evaluate";
import {
    alongU,
    appliedAlongU,
    appliedAlongV,
    checkedDegree,
    checkedPoleCount,
    checkedSurface,
    checkedSurfacePoles,
    copiedSurface,
    fromAlongU,
    givenOrUniformKnots,
    parameterOn,
    poleParameters,
    projectedPoles,
    spanKnots,
    surfaceFormOf,
    surfaceOf,
    transposedSurface,
    weightsOf,
} from "./forms";
import { surfaceAxes } from "./frames";
import { fullKnots, knotDomain, knotScale, spanSteps } from "./knots";
import { compiledSurfaceMap, evaluatedSurfaceMap } from "./maps";
import { COORDINATES_3D, KNOT_TOLERANCE, MAX_DERIVATIVE_ORDER, MAX_MAP_SAMPLES, MAX_NURBS_POLES, MAX_NURBS_SAMPLES, MAX_SEGMENTS_PER_SPAN } from "./nurbs.constants";
import { reversedKnots } from "./refine";
import type { PoleMoves, SurfaceForm, SurfaceParts, SurfaceSides } from "./nurbs-types";

type Surface = Inputs.Base.NurbsSurface;
type Curve = Inputs.Base.NurbsCurve;
type Point2 = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;
type Vec3 = Inputs.Base.Vector3;

const PARAMETER_PAIR = 2;
const CONTINUITY_ORDERS: Readonly<Record<string, number>> = { position: 0, tangent: 1, curvature: 2 };

export const nurbsSurface = (parts: SurfaceParts): Surface => {
    checkedSurfacePoles([parts.degreeU, parts.degreeV], parts.poles, "");
    const spacedU = givenOrUniformKnots(parts.knotsU, parts.multiplicitiesU, [parts.poles.length, parts.degreeU, parts.periodicU], ["knotsU", "multiplicitiesU"]);
    const spacedV = givenOrUniformKnots(parts.knotsV, parts.multiplicitiesV, [parts.poles[0]!.length, parts.degreeV, parts.periodicV], ["knotsV", "multiplicitiesV"]);
    const surface: Surface = {
        degreeU: parts.degreeU,
        degreeV: parts.degreeV,
        poles: parts.poles,
        weights: parts.weights,
        knotsU: spacedU.knots,
        multiplicitiesU: spacedU.multiplicities,
        knotsV: spacedV.knots,
        multiplicitiesV: spacedV.multiplicities,
        periodicU: parts.periodicU,
        periodicV: parts.periodicV,
    };
    checkedSurface(surface, "");
    return copiedSurface(surface);
};

const parametersOn = (surface: Surface, u: number, v: number): [number, number] => {
    checkedNumber(u, "u");
    checkedNumber(v, "v");
    return [parameterOn(u, surface.knotsU, surface.periodicU), parameterOn(v, surface.knotsV, surface.periodicV)];
};

export const surfaceDerivativesAt = (surface: Surface, u: number, v: number, order: number): Vec3[][] => {
    checkedSurface(surface, "surface.");
    const [atU, atV] = parametersOn(surface, u, v);
    checkedWhole(order, "order", 0, MAX_DERIVATIVE_ORDER);
    const form = surfaceFormOf(surface);
    const side = order + 1;
    const out = new Float64Array(side * side * COORDINATES_3D);
    surfaceDerivativesInto(form, atU, atV, surfaceScratch(form.degreeU, form.degreeV, form.stride, order), out);
    return Array.from({ length: side }, (_, k) => Array.from({ length: side - k }, (__, l) => vectorAt(out, k * side + l)));
};

export const surfacePointAt = (surface: Surface, u: number, v: number): Point3 => surfaceDerivativesAt(surface, u, v, 0)[0]![0]!;

export const surfacePointsInto = (surface: Surface, parameters: ArrayLike<number>, out: Float64Array): Float64Array => {
    checkedSurface(surface, "surface.");
    const form = surfaceFormOf(surface);
    const scratch = surfaceScratch(form.degreeU, form.degreeV, form.stride, 0);
    const point = new Float64Array(COORDINATES_3D);
    for (let at = 0; at < out.length / COORDINATES_3D; at++) {
        const u = parameterOn(parameters[at * PARAMETER_PAIR]!, surface.knotsU, surface.periodicU);
        const v = parameterOn(parameters[at * PARAMETER_PAIR + 1]!, surface.knotsV, surface.periodicV);
        out.set(surfaceDerivativesInto(form, u, v, scratch, point), at * COORDINATES_3D);
    }
    return out;
};

const axesAt = (surface: Surface, u: number, v: number): [Vec3, Vec3] => {
    checkedSurface(surface, "surface.");
    const [atU, atV] = parametersOn(surface, u, v);
    const axes = surfaceAxes(surfaceFormOf(surface), atU, atV);
    if (axes === undefined) {
        throw new InputError(`The surface has no normal at u ${u} and v ${v}: around there it collapses to a line or a point.`, "surface");
    }
    return axes;
};

export const surfaceNormalAt = (surface: Surface, u: number, v: number): Vec3 => axesAt(surface, u, v)[0];

export const surfaceFrameAt = (surface: Surface, u: number, v: number): Inputs.Base.Frame => {
    const [normal, direction] = axesAt(surface, u, v);
    return { origin: surfacePointAt(surface, u, v), normal, direction };
};

const isoAlong = (surface: Surface, form: SurfaceForm, parameter: number, isoU: boolean): Curve => {
    const oriented = isoU ? form : transposedSurface(form);
    const held = isoU ? parameterOn(parameter, surface.knotsU, surface.periodicU) : parameterOn(parameter, surface.knotsV, surface.periodicV);
    const row = homogeneousDerivativesInto(alongU(oriented), held, basisScratch(oriented.degreeU, 0), new Float64Array(oriented.countV * oriented.stride));
    const count = isoU ? surface.poles[0]!.length : surface.poles.length;
    const points = row.subarray(0, count * oriented.stride);
    const periodic = isoU ? surface.periodicV : surface.periodicU;
    return {
        degree: oriented.degreeV,
        poles: projectedPoles(points, oriented.stride),
        ...(surface.weights === undefined ? {} : { weights: weightsOf(points, oriented.stride) }),
        knots: [...(isoU ? surface.knotsV : surface.knotsU)],
        multiplicities: [...(isoU ? surface.multiplicitiesV : surface.multiplicitiesU)],
        ...(periodic === undefined ? {} : { periodic }),
    };
};

export const surfaceIsoCurve = (surface: Surface, parameter: number, isoU: boolean): Curve => {
    checkedSurface(surface, "surface.");
    checkedNumber(parameter, "parameter");
    return isoAlong(surface, surfaceFormOf(surface), parameter, isoU);
};

export const surfaceBoundaryCurves = (surface: Surface): Curve[] => {
    checkedSurface(surface, "surface.");
    const form = surfaceFormOf(surface);
    const [u0, u1] = knotDomain(form.degreeU, form.knotsU);
    const [v0, v1] = knotDomain(form.degreeV, form.knotsV);
    return [
        isoAlong(surface, form, v0, false),
        isoAlong(surface, form, u1, true),
        reversedNurbsCurve(isoAlong(surface, form, v1, false)),
        reversedNurbsCurve(isoAlong(surface, form, u0, true)),
    ];
};

const stepsAlong = (knots: readonly number[], segmentsPerSpan: number): number[] => [...spanSteps(knots, () => segmentsPerSpan), knots[knots.length - 1]!];

const outlineOf = (stepsU: readonly number[], stepsV: readonly number[]): Point2[] => {
    const [u0, u1] = [stepsU[0]!, stepsU[stepsU.length - 1]!];
    const [v0, v1] = [stepsV[0]!, stepsV[stepsV.length - 1]!];
    return [
        ...stepsU.slice(0, -1).map((u): Point2 => [u, v0]),
        ...stepsV.slice(0, -1).map((v): Point2 => [u1, v]),
        ...stepsU.slice(1).reverse().map((u): Point2 => [u, v1]),
        ...stepsV.slice(1).reverse().map((v): Point2 => [u0, v]),
    ];
};

export const surfaceToMesh = (surface: Surface, segmentsPerSpan: number): Inputs.Base.IndexedMesh => {
    checkedSurface(surface, "surface.");
    checkedWhole(segmentsPerSpan, "segmentsPerSpan", 1, MAX_SEGMENTS_PER_SPAN);
    const stepsU = stepsAlong(spanKnots(surface.degreeU, surface.knotsU, surface.multiplicitiesU, surface.periodicU), segmentsPerSpan);
    const stepsV = stepsAlong(spanKnots(surface.degreeV, surface.knotsV, surface.multiplicitiesV, surface.periodicV), segmentsPerSpan);
    if (2 * (stepsU.length + stepsV.length) > MAX_NURBS_SAMPLES) {
        throw new InputError(`\`segmentsPerSpan\` of ${segmentsPerSpan} asks for more than ${MAX_NURBS_SAMPLES} points around the sides.`, "segmentsPerSpan");
    }
    const form = surfaceFormOf(surface);
    const scratch = surfaceScratch(form.degreeU, form.degreeV, form.stride, 0);
    const out = new Float64Array(COORDINATES_3D);
    const pointAt = (u: number, v: number): Point3 => {
        return vectorAt(surfaceDerivativesInto(form, parameterOn(u, surface.knotsU, surface.periodicU), parameterOn(v, surface.knotsV, surface.periodicV), scratch, out), 0);
    };
    const outline = outlineOf(stepsU, stepsV);
    const mesh = refinedSurfaceMesh(outline, outline.map(([u, v]) => pointAt(u, v)), [outline.map((_, at) => at)], pointAt);
    return { positions: mesh.positions.flat(), indices: mesh.triangles };
};

export const surfaceControlNet = (surface: Surface): Inputs.Base.Polyline3[] => {
    checkedSurface(surface, "surface.");
    const rows = copiedSurface(surface).poles.map((points) => ({ points, isClosed: surface.periodicV === true }));
    const columns = transposed(copiedSurface(surface).poles).map((points) => ({ points, isClosed: surface.periodicU === true }));
    return [...rows, ...columns];
};

export const surfacePoleParameters = (surface: Surface): Point2[][] => {
    checkedSurface(surface, "surface.");
    const alongU = poleParameters(surface.degreeU, surface.knotsU, surface.multiplicitiesU, surface.poles.length, surface.periodicU);
    const alongV = poleParameters(surface.degreeV, surface.knotsV, surface.multiplicitiesV, surface.poles[0]!.length, surface.periodicV);
    return alongU.map((u) => alongV.map((v): Point2 => [u, v]));
};

export const surfaceRefined = (surface: Surface, poleCountU: number | undefined, poleCountV: number | undefined): Surface => {
    checkedSurface(surface, "surface.");
    const addedU = checkedPoleCount(poleCountU, "poleCountU") - surface.poles.length;
    const addedV = checkedPoleCount(poleCountV, "poleCountV") - surface.poles[0]!.length;
    const rows = Math.max(surface.poles.length, poleCountU ?? 0);
    const columns = Math.max(surface.poles[0]!.length, poleCountV ?? 0);
    if (rows * columns > MAX_NURBS_POLES) {
        throw new InputError(`\`poleCountU\` and \`poleCountV\` ask for ${rows * columns} control points; a surface holds at most ${MAX_NURBS_POLES}.`, "poleCountU");
    }
    let form = surfaceFormOf(surface, [0, 0]);
    if (addedU > 0) {
        const knots = spanKnots(surface.degreeU, surface.knotsU, surface.multiplicitiesU, surface.periodicU);
        form = appliedAlongU(form, (curve) => refinedAlong(curve, knots, surface.periodicU, addedU));
    }
    if (addedV > 0) {
        const knots = spanKnots(surface.degreeV, surface.knotsV, surface.multiplicitiesV, surface.periodicV);
        form = appliedAlongV(form, (curve) => refinedAlong(curve, knots, surface.periodicV, addedV));
    }
    return surfaceOf(form, surface);
};

export const surfaceElevated = (surface: Surface, degreeU: number, degreeV: number): Surface => {
    checkedSurface(surface, "surface.");
    checkedDegree(degreeU, "degreeU", "degreeU");
    checkedDegree(degreeV, "degreeV", "degreeV");
    const timesU = Math.max(0, degreeU - surface.degreeU);
    const timesV = Math.max(0, degreeV - surface.degreeV);
    let form = surfaceFormOf(surface, [timesU, timesV]);
    if (timesU > 0) {
        form = appliedAlongU(form, (curve) => elevatedCurve(curve, timesU));
    }
    if (timesV > 0) {
        form = appliedAlongV(form, (curve) => elevatedCurve(curve, timesV));
    }
    return surfaceOf(form, surface);
};

export const surfaceBezierPatches = (surface: Surface): Surface[] => {
    checkedSurface(surface, "surface.");
    const form = surfaceFormOf(surface);
    const like: Surface = { ...surface, periodicU: undefined, periodicV: undefined };
    return bezierSegments(alongU(form)).flatMap((strip) => {
        const transposed = transposedSurface(fromAlongU(strip.form, form));
        return bezierSegments(alongU(transposed)).map((piece) => surfaceOf(transposedSurface(fromAlongU(piece.form, transposed)), like));
    });
};

const continuityOrder = (continuity: Inputs.Base.surfaceContinuityEnum | undefined, name: string, periodic: boolean | undefined, direction: string): number => {
    if (continuity === undefined) {
        return -1;
    }
    const order = CONTINUITY_ORDERS[continuity];
    if (order === undefined) {
        throw new InputError(`\`${name}\` is ${String(continuity)}; it must be position, tangent or curvature.`, name);
    }
    if (periodic === true) {
        throw new InputError(`\`${name}\` is set, but the surface closes on itself along ${direction} and has no side there.`, name);
    }
    return order;
};

const heldFromBothEnds = (degree: number, knots: Float64Array, start: number, end: number): [number, number] => [
    start < 0 ? 0 : heldRows(degree, knots, start),
    end < 0 ? 0 : heldRows(degree, reversedKnots(degree, knots), end),
];

export const surfaceLockedPoles = (surface: Surface, sides: SurfaceSides): boolean[][] => {
    checkedSurface(surface, "surface.");
    const uStart = continuityOrder(sides.uStart, "uStart", surface.periodicU, "U");
    const uEnd = continuityOrder(sides.uEnd, "uEnd", surface.periodicU, "U");
    const vStart = continuityOrder(sides.vStart, "vStart", surface.periodicV, "V");
    const vEnd = continuityOrder(sides.vEnd, "vEnd", surface.periodicV, "V");
    const rows = surface.poles.length;
    const columns = surface.poles[0]!.length;
    const [fromUStart, fromUEnd] = heldFromBothEnds(surface.degreeU, fullKnots(surface.knotsU, surface.multiplicitiesU), uStart, uEnd);
    const [fromVStart, fromVEnd] = heldFromBothEnds(surface.degreeV, fullKnots(surface.knotsV, surface.multiplicitiesV), vStart, vEnd);
    return Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (__, j) => i < fromUStart || i >= rows - fromUEnd || j < fromVStart || j >= columns - fromVEnd));
};

const checkedMoves = (surface: Surface, moves: PoleMoves): void => {
    const { poleIndexes, translations, locked } = moves;
    if (!Array.isArray(poleIndexes) || !Array.isArray(translations) || poleIndexes.length !== translations.length) {
        throw new InputError("`poleIndexes` and `translations` must be lists of the same length, one translation per control point.", "poleIndexes");
    }
    const rows = surface.poles.length;
    const columns = surface.poles[0]!.length;
    poleIndexes.forEach((index, at) => {
        if (!Array.isArray(index) || index.length !== 2 || !Number.isInteger(index[0]) || !Number.isInteger(index[1]) || index[0] < 0 || index[0] >= rows || index[1] < 0 || index[1] >= columns) {
            throw new InputError(`\`poleIndexes[${at}]\` is not a row from 0 to ${rows - 1} and a column from 0 to ${columns - 1}.`, "poleIndexes");
        }
    });
    translations.forEach((translation, at) => checkedVector(translation, "translations", `translations[${at}]`));
    if (locked !== undefined && (!Array.isArray(locked) || locked.length !== rows || locked.some((row) => !Array.isArray(row) || row.length !== columns))) {
        throw new InputError(`\`locked\` must hold ${rows} rows of ${columns} values, one per control point.`, "locked");
    }
};

export const surfaceWithMovedPoles = (surface: Surface, moves: PoleMoves): Surface => {
    checkedSurface(surface, "surface.");
    checkedMoves(surface, moves);
    const moved = copiedSurface(surface);
    moves.poleIndexes.forEach(([row, column], at) => {
        if (moves.locked?.[row]?.[column] === true) {
            if (moves.refuseLocked) {
                throw new InputError(`\`poleIndexes[${at}]\` names the control point at row ${row}, column ${column}, which \`locked\` holds in place.`, "poleIndexes");
            }
            return;
        }
        moved.poles[row]![column] = add3(moved.poles[row]![column]!, moves.translations[at]!);
    });
    return moved;
};

const extraParameters = (value: unknown, property: string, degree: number, knots: Float64Array): number[] => {
    if (value === undefined) {
        return [];
    }
    const [first, last] = knotDomain(degree, knots);
    const slack = KNOT_TOLERANCE * knotScale(knots);
    return checkedNumberList(value, property, { atLeast: first - slack, atMost: last + slack }).map((t) => Math.min(last, Math.max(first, t)));
};

export const surfaceMap = (surface: Surface, samplesU: number, samplesV: number, parametersU?: readonly number[], parametersV?: readonly number[]): Inputs.Base.NurbsSurfaceMap => {
    checkedSurface(surface, "surface.");
    checkedWhole(samplesU, "samplesU", 2, MAX_MAP_SAMPLES);
    checkedWhole(samplesV, "samplesV", 2, MAX_MAP_SAMPLES);
    const form = surfaceFormOf(surface);
    const extraU = extraParameters(parametersU, "parametersU", surface.degreeU, form.knotsU);
    const extraV = extraParameters(parametersV, "parametersV", surface.degreeV, form.knotsV);
    const entries = (samplesU + extraU.length) * (samplesV + extraV.length) * (surface.degreeU + 1) * (surface.degreeV + 1);
    if (entries > MAX_NURBS_SAMPLES) {
        const askers = extraU.length + extraV.length === 0 ? "`samplesU` and `samplesV`" : "`samplesU`, `samplesV` and the parameters given";
        throw new InputError(`${askers} ask for a map of ${entries} entries; at most ${MAX_NURBS_SAMPLES} are made.`, "samplesU");
    }
    return compiledSurfaceMap(form, [surface.poles.length, surface.poles[0]!.length], samplesU, samplesV, extraU, extraV);
};

export const surfaceMapEvaluated = (map: Inputs.Base.NurbsSurfaceMap, poles: ArrayLike<number>, output: Float32Array | Float64Array | undefined): Float32Array | Float64Array => {
    if (map === null || typeof map !== "object" || !Array.isArray(map.indices)) {
        throw new InputError("`map` is not a map that nurbs.surface.compile gives.", "map");
    }
    const buffer = checkedMapBuffer(poles, "poles", "control points", map.poleCountU * map.poleCountV, map.samplesU * map.samplesV, output);
    return evaluatedSurfaceMap(map, poles, buffer);
};
