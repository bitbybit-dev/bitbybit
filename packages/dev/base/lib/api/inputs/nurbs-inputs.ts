/* eslint-disable @typescript-eslint/no-namespace */
import type { Base } from "./base-inputs";

/**
 * Inputs for NURBS curves and surfaces as plain data: making them, evaluating points, derivatives
 * and frames, sampling them as polylines and meshes, and changing how they are written without
 * changing their shape. Experimental: the shapes may still change.
 * @beta
 */
export namespace Nurbs {
    /**
     * The degree, control points, weights and knots `nurbs.curve.create` checks and completes into a
     * curve; knots left out are spaced evenly.
     * @beta
     */
    export class NurbsCurveCreateDto {
        constructor(poles?: Base.Point3[], degree?: number, weights?: number[], knots?: number[], multiplicities?: number[], periodic?: boolean) {
            if (poles !== undefined) { this.poles = poles; }
            if (degree !== undefined) { this.degree = degree; }
            if (weights !== undefined) { this.weights = weights; }
            if (knots !== undefined) { this.knots = knots; }
            if (multiplicities !== undefined) { this.multiplicities = multiplicities; }
            if (periodic !== undefined) { this.periodic = periodic; }
        }
        /**
         * The control points the curve is pulled towards, at least the degree plus one.
         * @default undefined
         */
        poles!: Base.Point3[];
        /**
         * The degree: 1 makes a polyline, 2 a quadratic, 3 a cubic.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degree?: number | undefined = 3;
        /**
         * One weight above zero per control point, the largest at most 1e12 times the smallest. Left out,
         * every weight is 1.
         * @default undefined
         * @optional true
         */
        weights?: number[] | undefined;
        /**
         * The distinct knots, rising. Left out together with `multiplicities`, the knots run 0, 1, 2
         * and so on, one span per step.
         * @default undefined
         * @optional true
         */
        knots?: number[] | undefined;
        /**
         * How many times each of `knots` repeats. Left out together with `knots`, the ends repeat the
         * degree plus one times and the rest once.
         * @default undefined
         * @optional true
         */
        multiplicities?: number[] | undefined;
        /**
         * Whether the curve closes on itself as smoothly as it runs elsewhere, its control points
         * wrapping around.
         * @default false
         */
        periodic?: boolean | undefined = false;
    }
    /**
     * A NURBS curve, for `nurbs.curve.controlPolyline` and the other methods that read one curve
     * and nothing else.
     * @beta
     */
    export class NurbsCurveDto {
        constructor(curve?: Base.NurbsCurve) {
            if (curve !== undefined) { this.curve = curve; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
    }
    /**
     * A NURBS curve and a parameter on it, for `nurbs.curve.pointAt` and `nurbs.curve.tangentAt`.
     * @beta
     */
    export class NurbsCurveParameterDto {
        constructor(curve?: Base.NurbsCurve, parameter?: number) {
            if (curve !== undefined) { this.curve = curve; }
            if (parameter !== undefined) { this.parameter = parameter; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * Where on the curve, in the units of its knots. Outside the curve's range it is held at
         * the nearer end, or wrapped around a periodic curve.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        parameter?: number | undefined = 0;
    }
    /**
     * A NURBS curve, a parameter on it and how many derivatives to give, for
     * `nurbs.curve.derivativesAt`.
     * @beta
     */
    export class NurbsCurveDerivativesDto {
        constructor(curve?: Base.NurbsCurve, parameter?: number, order?: number) {
            if (curve !== undefined) { this.curve = curve; }
            if (parameter !== undefined) { this.parameter = parameter; }
            if (order !== undefined) { this.order = order; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * Where on the curve, in the units of its knots. Outside the curve's range it is held at
         * the nearer end, or wrapped around a periodic curve.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        parameter?: number | undefined = 0;
        /**
         * The highest derivative to give: 1 gives the point and the first derivative, 2 adds the
         * second.
         * @default 2
         * @minimum 0
         * @maximum 3
         * @step 1
         */
        order?: number | undefined = 2;
    }
    /**
     * A NURBS curve and how finely to sample it, for `nurbs.curve.toPolyline`.
     * @beta
     */
    export class NurbsCurveSegmentsDto {
        constructor(curve?: Base.NurbsCurve, segmentsPerSpan?: number) {
            if (curve !== undefined) { this.curve = curve; }
            if (segmentsPerSpan !== undefined) { this.segmentsPerSpan = segmentsPerSpan; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * How many straight segments stand for each span between two distinct knots.
         * @default 8
         * @minimum 1
         * @maximum 1000
         * @step 1
         */
        segmentsPerSpan?: number | undefined = 8;
    }
    /**
     * A NURBS curve and the knots to add to it, for `nurbs.curve.insertKnots`.
     * @beta
     */
    export class NurbsCurveKnotsDto {
        constructor(curve?: Base.NurbsCurve, knots?: number[]) {
            if (curve !== undefined) { this.curve = curve; }
            if (knots !== undefined) { this.knots = knots; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * The knot values to add, each inside the curve's range; a value listed twice is added
         * twice.
         * @default undefined
         */
        knots!: number[];
    }
    /**
     * A NURBS curve and the degree to raise it to, for `nurbs.curve.elevateDegree`.
     * @beta
     */
    export class NurbsCurveDegreeDto {
        constructor(curve?: Base.NurbsCurve, degree?: number) {
            if (curve !== undefined) { this.curve = curve; }
            if (degree !== undefined) { this.degree = degree; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * The degree the curve reaches at least; a curve already at it or above comes back as it
         * was.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degree?: number | undefined = 3;
    }
    /**
     * A NURBS curve and the number of control points to reach, for `nurbs.curve.refine`.
     * @beta
     */
    export class NurbsCurveRefineDto {
        constructor(curve?: Base.NurbsCurve, poleCount?: number) {
            if (curve !== undefined) { this.curve = curve; }
            if (poleCount !== undefined) { this.poleCount = poleCount; }
        }
        /**
         * The curve, as `nurbs.curve.create` makes it.
         * @default undefined
         */
        curve!: Base.NurbsCurve;
        /**
         * The number of control points to reach. Left out, or no more than the curve has, the
         * curve stays as it is.
         * @default undefined
         * @optional true
         * @minimum 2
         * @maximum 4096
         * @step 1
         */
        poleCount?: number | undefined;
    }
    /**
     * The degrees, control net, weights and knots `nurbs.surface.create` checks and completes into a
     * surface; knots left out are spaced evenly.
     * @beta
     */
    export class NurbsSurfaceCreateDto {
        constructor(poles?: Base.Point3[][], degreeU?: number, degreeV?: number, weights?: number[][], knotsU?: number[], multiplicitiesU?: number[], knotsV?: number[], multiplicitiesV?: number[], periodicU?: boolean, periodicV?: boolean) {
            if (poles !== undefined) { this.poles = poles; }
            if (degreeU !== undefined) { this.degreeU = degreeU; }
            if (degreeV !== undefined) { this.degreeV = degreeV; }
            if (weights !== undefined) { this.weights = weights; }
            if (knotsU !== undefined) { this.knotsU = knotsU; }
            if (multiplicitiesU !== undefined) { this.multiplicitiesU = multiplicitiesU; }
            if (knotsV !== undefined) { this.knotsV = knotsV; }
            if (multiplicitiesV !== undefined) { this.multiplicitiesV = multiplicitiesV; }
            if (periodicU !== undefined) { this.periodicU = periodicU; }
            if (periodicV !== undefined) { this.periodicV = periodicV; }
        }
        /**
         * The control net in rows along U, each row running along V and holding the same number of
         * points.
         * @default undefined
         */
        poles!: Base.Point3[][];
        /**
         * The degree along U, across the rows.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degreeU?: number | undefined = 3;
        /**
         * The degree along V, along each row.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degreeV?: number | undefined = 3;
        /**
         * One weight above zero per control point, in the rows and columns of `poles`, the largest at most
         * 1e12 times the smallest. Left out, every weight is 1.
         * @default undefined
         * @optional true
         */
        weights?: number[][] | undefined;
        /**
         * The distinct knots along U, rising. Left out together with `multiplicitiesU`, they run 0,
         * 1, 2 and so on.
         * @default undefined
         * @optional true
         */
        knotsU?: number[] | undefined;
        /**
         * How many times each of `knotsU` repeats. Left out together with `knotsU`, the ends repeat
         * the degree plus one times and the rest once.
         * @default undefined
         * @optional true
         */
        multiplicitiesU?: number[] | undefined;
        /**
         * The distinct knots along V, rising. Left out together with `multiplicitiesV`, they run 0,
         * 1, 2 and so on.
         * @default undefined
         * @optional true
         */
        knotsV?: number[] | undefined;
        /**
         * How many times each of `knotsV` repeats. Left out together with `knotsV`, the ends repeat
         * the degree plus one times and the rest once.
         * @default undefined
         * @optional true
         */
        multiplicitiesV?: number[] | undefined;
        /**
         * Whether the surface closes on itself along U as smoothly as it runs elsewhere.
         * @default false
         */
        periodicU?: boolean | undefined = false;
        /**
         * Whether the surface closes on itself along V as smoothly as it runs elsewhere.
         * @default false
         */
        periodicV?: boolean | undefined = false;
    }
    /**
     * A NURBS surface, for `nurbs.surface.controlNet`, `nurbs.surface.boundaryCurves` and
     * `nurbs.surface.bezierPatches`.
     * @beta
     */
    export class NurbsSurfaceDto {
        constructor(surface?: Base.NurbsSurface) {
            if (surface !== undefined) { this.surface = surface; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
    }
    /**
     * A NURBS surface and a point on it by its parameters, for `nurbs.surface.pointAt`,
     * `nurbs.surface.normalAt` and `nurbs.surface.frameAt`.
     * @beta
     */
    export class NurbsSurfaceParameterDto {
        constructor(surface?: Base.NurbsSurface, u?: number, v?: number) {
            if (surface !== undefined) { this.surface = surface; }
            if (u !== undefined) { this.u = u; }
            if (v !== undefined) { this.v = v; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The parameter along U, in the units of the knots along U; outside the range it is held
         * at the nearer side, or wrapped when periodic.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        u?: number | undefined = 0;
        /**
         * The parameter along V, in the units of the knots along V; outside the range it is held
         * at the nearer side, or wrapped when periodic.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        v?: number | undefined = 0;
    }
    /**
     * A NURBS surface, a point on it by its parameters and how many derivatives to give, for
     * `nurbs.surface.derivativesAt`.
     * @beta
     */
    export class NurbsSurfaceDerivativesDto {
        constructor(surface?: Base.NurbsSurface, u?: number, v?: number, order?: number) {
            if (surface !== undefined) { this.surface = surface; }
            if (u !== undefined) { this.u = u; }
            if (v !== undefined) { this.v = v; }
            if (order !== undefined) { this.order = order; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The parameter along U, in the units of the knots along U; outside the range it is held
         * at the nearer side, or wrapped when periodic.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        u?: number | undefined = 0;
        /**
         * The parameter along V, in the units of the knots along V; outside the range it is held
         * at the nearer side, or wrapped when periodic.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        v?: number | undefined = 0;
        /**
         * The highest total order of derivative to give, counting both directions: 2 gives the
         * point, both first derivatives and the three second ones.
         * @default 2
         * @minimum 0
         * @maximum 3
         * @step 1
         */
        order?: number | undefined = 2;
    }
    /**
     * A NURBS surface, a parameter and which direction it holds, for `nurbs.surface.isoCurve`.
     * @beta
     */
    export class NurbsSurfaceIsoCurveDto {
        constructor(surface?: Base.NurbsSurface, parameter?: number, isoU?: boolean) {
            if (surface !== undefined) { this.surface = surface; }
            if (parameter !== undefined) { this.parameter = parameter; }
            if (isoU !== undefined) { this.isoU = isoU; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The value held, in the units of the knots of the direction `isoU` names.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        parameter?: number | undefined = 0;
        /**
         * Whether `parameter` is a value of u, giving the curve that runs along V; false makes it a
         * value of v, giving the curve along U.
         * @default true
         */
        isoU?: boolean | undefined = true;
    }
    /**
     * A NURBS surface and how finely to cut its sides, for `nurbs.surface.toMesh`.
     * @beta
     */
    export class NurbsSurfaceSegmentsDto {
        constructor(surface?: Base.NurbsSurface, segmentsPerSpan?: number) {
            if (surface !== undefined) { this.surface = surface; }
            if (segmentsPerSpan !== undefined) { this.segmentsPerSpan = segmentsPerSpan; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * How many straight segments stand for each span of the surface's sides between two
         * distinct knots.
         * @default 8
         * @minimum 1
         * @maximum 1000
         * @step 1
         */
        segmentsPerSpan?: number | undefined = 8;
    }
    /**
     * A NURBS surface and the number of control points to reach in each direction, for
     * `nurbs.surface.refine`.
     * @beta
     */
    export class NurbsSurfaceRefineDto {
        constructor(surface?: Base.NurbsSurface, poleCountU?: number, poleCountV?: number) {
            if (surface !== undefined) { this.surface = surface; }
            if (poleCountU !== undefined) { this.poleCountU = poleCountU; }
            if (poleCountV !== undefined) { this.poleCountV = poleCountV; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The number of rows along U to reach. Left out, or no more than the surface has, U stays
         * as it is.
         * @default undefined
         * @optional true
         * @minimum 2
         * @maximum 4096
         * @step 1
         */
        poleCountU?: number | undefined;
        /**
         * The number of control points per row along V to reach. Left out, or no more than the
         * surface has, V stays as it is.
         * @default undefined
         * @optional true
         * @minimum 2
         * @maximum 4096
         * @step 1
         */
        poleCountV?: number | undefined;
    }
    /**
     * A NURBS surface and the degrees to raise it to, for `nurbs.surface.elevateDegree`.
     * @beta
     */
    export class NurbsSurfaceDegreeDto {
        constructor(surface?: Base.NurbsSurface, degreeU?: number, degreeV?: number) {
            if (surface !== undefined) { this.surface = surface; }
            if (degreeU !== undefined) { this.degreeU = degreeU; }
            if (degreeV !== undefined) { this.degreeV = degreeV; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The degree along U the surface reaches at least; a degree already at it or above stays.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degreeU?: number | undefined = 3;
        /**
         * The degree along V the surface reaches at least; a degree already at it or above stays.
         * @default 3
         * @minimum 1
         * @maximum 25
         * @step 1
         */
        degreeV?: number | undefined = 3;
    }
    /**
     * A NURBS surface and how smoothly each of its four sides must keep meeting its neighbour, for
     * `nurbs.surface.lockedPoles`.
     * @beta
     */
    export class NurbsSurfaceContinuityDto {
        constructor(surface?: Base.NurbsSurface, uStart?: Base.surfaceContinuityEnum, uEnd?: Base.surfaceContinuityEnum, vStart?: Base.surfaceContinuityEnum, vEnd?: Base.surfaceContinuityEnum) {
            if (surface !== undefined) { this.surface = surface; }
            if (uStart !== undefined) { this.uStart = uStart; }
            if (uEnd !== undefined) { this.uEnd = uEnd; }
            if (vStart !== undefined) { this.vStart = vStart; }
            if (vEnd !== undefined) { this.vEnd = vEnd; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * What the side where u is at its start keeps. Left out, that side is free.
         * @default undefined
         * @optional true
         */
        uStart?: Base.surfaceContinuityEnum | undefined;
        /**
         * What the side where u is at its end keeps. Left out, that side is free.
         * @default undefined
         * @optional true
         */
        uEnd?: Base.surfaceContinuityEnum | undefined;
        /**
         * What the side where v is at its start keeps. Left out, that side is free.
         * @default undefined
         * @optional true
         */
        vStart?: Base.surfaceContinuityEnum | undefined;
        /**
         * What the side where v is at its end keeps. Left out, that side is free.
         * @default undefined
         * @optional true
         */
        vEnd?: Base.surfaceContinuityEnum | undefined;
    }
    /**
     * A NURBS surface, the control points to move and by how much, and the points that must stay,
     * for `nurbs.surface.movePoles`.
     * @beta
     */
    export class NurbsSurfaceMovePolesDto {
        constructor(surface?: Base.NurbsSurface, poleIndexes?: [number, number][], translations?: Base.Vector3[], locked?: boolean[][], refuseLocked?: boolean) {
            if (surface !== undefined) { this.surface = surface; }
            if (poleIndexes !== undefined) { this.poleIndexes = poleIndexes; }
            if (translations !== undefined) { this.translations = translations; }
            if (locked !== undefined) { this.locked = locked; }
            if (refuseLocked !== undefined) { this.refuseLocked = refuseLocked; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The control points to move, each as its row along U and its column along V, counted
         * from 0.
         * @default undefined
         */
        poleIndexes!: [number, number][];
        /**
         * How far to move each of `poleIndexes`, one vector per point, in model units; a point
         * listed twice moves by both.
         * @default undefined
         */
        translations!: Base.Vector3[];
        /**
         * Which control points must stay, in the rows and columns of the surface's poles, as
         * `nurbs.surface.lockedPoles` gives. Left out, every point may move.
         * @default undefined
         * @optional true
         */
        locked?: boolean[][] | undefined;
        /**
         * Whether moving a locked point throws; false leaves it where it is and moves the rest.
         * @default false
         */
        refuseLocked?: boolean | undefined = false;
    }
    /**
     * A NURBS surface, the size of the preview grid to compile and any parameters it samples as well,
     * for `nurbs.surface.compile`.
     * @beta
     */
    export class NurbsSurfaceCompileDto {
        constructor(surface?: Base.NurbsSurface, samplesU?: number, samplesV?: number, parametersU?: number[], parametersV?: number[]) {
            if (surface !== undefined) { this.surface = surface; }
            if (samplesU !== undefined) { this.samplesU = samplesU; }
            if (samplesV !== undefined) { this.samplesV = samplesV; }
            if (parametersU !== undefined) { this.parametersU = parametersU; }
            if (parametersV !== undefined) { this.parametersV = parametersV; }
        }
        /**
         * The surface, as `nurbs.surface.create` makes it.
         * @default undefined
         */
        surface!: Base.NurbsSurface;
        /**
         * The number of samples along U, spaced evenly from start to end.
         * @default 16
         * @minimum 2
         * @maximum 4096
         * @step 1
         */
        samplesU?: number | undefined = 16;
        /**
         * The number of samples along V, spaced evenly from start to end.
         * @default 16
         * @minimum 2
         * @maximum 4096
         * @step 1
         */
        samplesV?: number | undefined = 16;
        /**
         * Parameters along U to sample besides the even samples, such as where the control points'
         * rows sit on the surface. Each lies within the surface's span along U.
         * @default undefined
         * @optional true
         */
        parametersU?: number[] | undefined;
        /**
         * Parameters along V to sample besides the even samples, such as where the control points'
         * columns sit on the surface. Each lies within the surface's span along V.
         * @default undefined
         * @optional true
         */
        parametersV?: number[] | undefined;
    }
    /**
     * A compiled preview map, the control points to apply it to, and where to write the result, for
     * `nurbs.surface.evaluate`.
     * @beta
     */
    export class NurbsSurfaceEvaluateDto {
        constructor(map?: Base.NurbsSurfaceMap, poles?: ArrayLike<number>, output?: Float32Array | Float64Array) {
            if (map !== undefined) { this.map = map; }
            if (poles !== undefined) { this.poles = poles; }
            if (output !== undefined) { this.output = output; }
        }
        /**
         * The map `nurbs.surface.compile` gives.
         * @default undefined
         */
        map!: Base.NurbsSurfaceMap;
        /**
         * The control points as one flat list, x, y and z of each in turn, row after row along U.
         * @default undefined
         */
        poles!: ArrayLike<number>;
        /**
         * The array to fill: positions first, then normals, three numbers per sample each. Left
         * out, a new one is made.
         * @default undefined
         * @optional true
         */
        output?: Float32Array | Float64Array | undefined;
    }
}
