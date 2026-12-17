import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import {
    nurbsSurface,
    surfaceBezierPatches,
    surfaceBoundaryCurves,
    surfaceControlNet,
    surfaceDerivativesAt,
    surfaceElevated,
    surfaceFrameAt,
    surfaceIsoCurve,
    surfaceLockedPoles,
    surfaceMap,
    surfaceMapEvaluated,
    surfaceNormalAt,
    surfacePointAt,
    surfacePoleParameters,
    surfaceRefined,
    surfaceToMesh,
    surfaceWithMovedPoles,
} from "../helpers/nurbs/surface-operations";

/**
 * NURBS surfaces as plain data, with no CAD kernel needed: make one from a net of control points,
 * find points, normals, frames and derivatives on it, take iso curves and its four sides, mesh it,
 * refine it or raise its degrees without changing its shape, split it into Bezier patches, and move
 * control points while the sides that must keep meeting their neighbors stay. A compiled map
 * redraws an edited surface fast. Experimental: the methods and the shape of the data may still
 * change.
 * @beta
 */
export class NurbsSurfaces {

    /**
     * Makes a NURBS surface from its degrees, its net of control points and, when given, weights and
     * knots, and checks that they fit together. Knots left out are spaced evenly.
     * @param inputs - The degrees, control net, weights and knots, and whether each direction is periodic
     * @returns The surface as plain data
     * @group create
     * @shortname surface
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, (i - 1.5) * (j - 1.5) / 2] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles });
     * ```
     */
    create(inputs: Inputs.Nurbs.NurbsSurfaceCreateDto): Inputs.Base.NurbsSurface {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceCreateDto, inputs) as Resolved.Nurbs.NurbsSurfaceCreateDto;
        return nurbsSurface(resolved);
    }

    /**
     * Finds the point on a NURBS surface at a pair of parameters. Parameters outside the surface's
     * range are held at the nearer side, or wrapped along a periodic direction.
     * @param inputs - The surface and the parameters u and v
     * @returns The point on the surface
     * @group evaluate
     * @shortname point at
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const point = bitbybit.nurbs.surface.pointAt({ surface, u: 0.5, v: 0.5 });
     * ```
     */
    pointAt(inputs: Inputs.Nurbs.NurbsSurfaceParameterDto): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceParameterDto, inputs) as Resolved.Nurbs.NurbsSurfaceParameterDto;
        return surfacePointAt(resolved.surface, resolved.u, resolved.v);
    }

    /**
     * Finds the unit normal of a NURBS surface at a pair of parameters, pointing to the side the
     * directions U and V turn around anticlockwise. At a point where the surface pinches, the normal
     * of the surface just beside it is given.
     * @param inputs - The surface and the parameters u and v
     * @returns The unit normal
     * @group evaluate
     * @shortname normal at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const normal = bitbybit.nurbs.surface.normalAt({ surface, u: 0.5, v: 0.5 });
     * ```
     */
    normalAt(inputs: Inputs.Nurbs.NurbsSurfaceParameterDto): Inputs.Base.Vector3 {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceParameterDto, inputs) as Resolved.Nurbs.NurbsSurfaceParameterDto;
        return surfaceNormalAt(resolved.surface, resolved.u, resolved.v);
    }

    /**
     * Finds a frame on a NURBS surface at a pair of parameters: the point as its origin, the unit
     * normal, and a unit direction in the tangent plane along U.
     * @param inputs - The surface and the parameters u and v
     * @returns The frame at the point
     * @group evaluate
     * @shortname frame at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const frame = bitbybit.nurbs.surface.frameAt({ surface, u: 0.25, v: 0.75 });
     * ```
     */
    frameAt(inputs: Inputs.Nurbs.NurbsSurfaceParameterDto): Inputs.Base.Frame {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceParameterDto, inputs) as Resolved.Nurbs.NurbsSurfaceParameterDto;
        return surfaceFrameAt(resolved.surface, resolved.u, resolved.v);
    }

    /**
     * Finds the point on a NURBS surface and its partial derivatives up to a total order. The entry at
     * row k and column l is the derivative taken k times along U and l times along V.
     * @param inputs - The surface, the parameters u and v, and the highest total order
     * @returns The derivatives in rows by their order along U, the point first in the first row
     * @group evaluate
     * @shortname derivatives at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const derivatives = bitbybit.nurbs.surface.derivativesAt({ surface, u: 0.5, v: 0.5, order: 2 });
     * const alongU = derivatives[1][0];
     * ```
     */
    derivativesAt(inputs: Inputs.Nurbs.NurbsSurfaceDerivativesDto): Inputs.Base.Vector3[][] {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceDerivativesDto, inputs) as Resolved.Nurbs.NurbsSurfaceDerivativesDto;
        return surfaceDerivativesAt(resolved.surface, resolved.u, resolved.v, resolved.order);
    }

    /**
     * Gives the curve on a NURBS surface where one parameter is held, as an exact NURBS curve: holding
     * u gives the curve that runs along V, holding v the one along U.
     * @param inputs - The surface, the value held and which parameter it is
     * @returns The iso curve
     * @group curves
     * @shortname iso curve
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const curve = bitbybit.nurbs.surface.isoCurve({ surface, parameter: 0.5, isoU: true });
     * ```
     */
    isoCurve(inputs: Inputs.Nurbs.NurbsSurfaceIsoCurveDto): Inputs.Base.NurbsCurve {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceIsoCurveDto, inputs) as Resolved.Nurbs.NurbsSurfaceIsoCurveDto;
        return surfaceIsoCurve(resolved.surface, resolved.parameter, resolved.isoU);
    }

    /**
     * Gives the four sides of a NURBS surface as exact curves in one loop around it: v at its start,
     * u at its end, v at its end and u at its start, each running on from where the last ended.
     * @param inputs - The surface
     * @returns The four side curves
     * @group curves
     * @shortname boundary curves
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const sides = bitbybit.nurbs.surface.boundaryCurves({ surface });
     * ```
     */
    boundaryCurves(inputs: Inputs.Nurbs.NurbsSurfaceDto): Inputs.Base.NurbsCurve[] {
        return surfaceBoundaryCurves(inputs.surface);
    }

    /**
     * Meshes a NURBS surface into triangles: its sides are cut evenly per knot span, and the inside is
     * refined until the triangles follow the surface's bends. The triangles face along the normal.
     * @param inputs - The surface and the number of segments per span along its sides
     * @returns The triangle mesh
     * @group sample
     * @shortname to mesh
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, (i - 1.5) * (j - 1.5) / 2] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const mesh = bitbybit.nurbs.surface.toMesh({ surface, segmentsPerSpan: 16 });
     * ```
     */
    toMesh(inputs: Inputs.Nurbs.NurbsSurfaceSegmentsDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceSegmentsDto, inputs) as Resolved.Nurbs.NurbsSurfaceSegmentsDto;
        return surfaceToMesh(resolved.surface, resolved.segmentsPerSpan);
    }

    /**
     * Gives the control net of a NURBS surface as polylines: first each row along V, then each column
     * along U, closed along a periodic direction.
     * @param inputs - The surface
     * @returns The rows, then the columns
     * @group sample
     * @shortname control net
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const net = bitbybit.nurbs.surface.controlNet({ surface });
     * ```
     */
    controlNet(inputs: Inputs.Nurbs.NurbsSurfaceDto): Inputs.Base.Polyline3[] {
        return surfaceControlNet(inputs.surface);
    }

    /**
     * Gives the parameters u and v that stand for each control point of a NURBS surface.
     *
     * Each pair is the control point's knot averages, known as its Greville abscissae, held inside
     * the surface's range; periodic directions wrap into it. A frame taken there shows which way the
     * surface faces under that control point.
     * @param inputs - The surface
     * @returns The parameters u and v of each control point, in rows along U like the poles
     * @group sample
     * @shortname pole parameters
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const parameters = bitbybit.nurbs.surface.poleParameters({ surface });
     * const frame = bitbybit.nurbs.surface.frameAt({ surface, u: parameters[1][2][0], v: parameters[1][2][1] });
     * ```
     */
    poleParameters(inputs: Inputs.Nurbs.NurbsSurfaceDto): Inputs.Base.Point2[][] {
        return surfacePoleParameters(inputs.surface);
    }

    /**
     * Adds knots to a NURBS surface until it has the number of control points asked for in each
     * direction, without changing its shape. New knots split the widest knot spans evenly.
     * @param inputs - The surface and the pole counts to reach along U and along V
     * @returns The same surface with more control points
     * @group refine
     * @shortname refine
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const finer = bitbybit.nurbs.surface.refine({ surface, poleCountU: 8, poleCountV: 8 });
     * ```
     */
    refine(inputs: Inputs.Nurbs.NurbsSurfaceRefineDto): Inputs.Base.NurbsSurface {
        return surfaceRefined(inputs.surface, inputs.poleCountU, inputs.poleCountV);
    }

    /**
     * Raises the degrees of a NURBS surface without changing its shape, so it can join surfaces of a
     * higher degree. A direction already at its degree stays as it was.
     * @param inputs - The surface and the degrees to reach along U and along V
     * @returns The same surface at the higher degrees
     * @group refine
     * @shortname elevate degree
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2].map(i => [0, 1, 2].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ degreeU: 2, degreeV: 2, poles });
     * const bicubic = bitbybit.nurbs.surface.elevateDegree({ surface, degreeU: 3, degreeV: 3 });
     * ```
     */
    elevateDegree(inputs: Inputs.Nurbs.NurbsSurfaceDegreeDto): Inputs.Base.NurbsSurface {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceDegreeDto, inputs) as Resolved.Nurbs.NurbsSurfaceDegreeDto;
        return surfaceElevated(resolved.surface, resolved.degreeU, resolved.degreeV);
    }

    /**
     * Splits a NURBS surface into Bezier patches, one per pair of knot spans, which together make up
     * the same surface. The patches come row by row along U.
     * @param inputs - The surface
     * @returns The patches
     * @group refine
     * @shortname bezier patches
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3, 4].map(i => [0, 1, 2, 3].map(j => [i, j, i * j / 4] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const patches = bitbybit.nurbs.surface.bezierPatches({ surface });
     * ```
     */
    bezierPatches(inputs: Inputs.Nurbs.NurbsSurfaceDto): Inputs.Base.NurbsSurface[] {
        return surfaceBezierPatches(inputs.surface);
    }

    /**
     * Says which control points of a NURBS surface must stay for each side to keep meeting its
     * neighbor: one row keeps the position, two keep the tangent plane, three keep the curvature.
     * @param inputs - The surface and what each side keeps
     * @returns One flag per control point, in the rows and columns of the poles, true where it must stay
     * @group edit
     * @shortname locked poles
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3, 4].map(i => [0, 1, 2, 3, 4].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const locked = bitbybit.nurbs.surface.lockedPoles({ surface, uStart: Bit.Inputs.Base.surfaceContinuityEnum.tangent });
     * ```
     */
    lockedPoles(inputs: Inputs.Nurbs.NurbsSurfaceContinuityDto): boolean[][] {
        return surfaceLockedPoles(inputs.surface, inputs);
    }

    /**
     * Moves control points of a NURBS surface by the vectors given and leaves the rest, weights and
     * knots as they were. Points marked in `locked` stay where they are, or make the call fail when
     * `refuseLocked` is set.
     * @param inputs - The surface, the points to move and by how much, and the points that must stay
     * @returns The surface with the points moved
     * @group edit
     * @shortname move poles
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const raised = bitbybit.nurbs.surface.movePoles({ surface, poleIndexes: [[1, 1], [1, 2]], translations: [[0, 0, 1], [0, 0, 1]] });
     * ```
     */
    movePoles(inputs: Inputs.Nurbs.NurbsSurfaceMovePolesDto): Inputs.Base.NurbsSurface {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceMovePolesDto, inputs) as Resolved.Nurbs.NurbsSurfaceMovePolesDto;
        return surfaceWithMovedPoles(resolved.surface, resolved);
    }

    /**
     * Compiles a NURBS surface into a map from its control points to a grid of samples and their
     * normals.
     *
     * With the map, `evaluate` redraws a surface whose control points move fast. The grid also
     * samples any parameters given along U and V, such as where the control points sit, and the map
     * lists the parameter of every row and column of samples.
     * @param inputs - The surface, the number of samples along U and along V, and parameters to sample as well
     * @returns The compiled map, with the triangles of its grid
     * @group preview
     * @shortname compile
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const map = bitbybit.nurbs.surface.compile({ surface, samplesU: 32, samplesV: 32 });
     * ```
     */
    compile(inputs: Inputs.Nurbs.NurbsSurfaceCompileDto): Inputs.Base.NurbsSurfaceMap {
        const resolved = resolveDto(Inputs.Nurbs.NurbsSurfaceCompileDto, inputs) as Resolved.Nurbs.NurbsSurfaceCompileDto;
        return surfaceMap(resolved.surface, resolved.samplesU, resolved.samplesV, resolved.parametersU, resolved.parametersV);
    }

    /**
     * Applies a compiled map to control points given as one flat list, writing the sample positions
     * and then their unit normals into the output array, which is filled in place when given.
     * @param inputs - The map, the control points as x, y and z in turn, and the array to fill
     * @returns The filled array, positions first and normals after
     * @group preview
     * @shortname evaluate
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i, j, 0] as [number, number, number]));
     * const surface = bitbybit.nurbs.surface.create({ poles });
     * const map = bitbybit.nurbs.surface.compile({ surface, samplesU: 32, samplesV: 32 });
     * const output = new Float32Array(32 * 32 * 6);
     * bitbybit.nurbs.surface.evaluate({ map, poles: poles.flat(2), output });
     * ```
     */
    evaluate(inputs: Inputs.Nurbs.NurbsSurfaceEvaluateDto): Float32Array | Float64Array {
        return surfaceMapEvaluated(inputs.map, inputs.poles, inputs.output);
    }
}
