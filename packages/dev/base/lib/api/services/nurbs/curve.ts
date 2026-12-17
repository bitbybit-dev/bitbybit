import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import {
    curveBezierSegments,
    curveClamped,
    curveControlPolyline,
    curveDerivativesAt,
    curveElevated,
    curvePointAt,
    curvePoleParameters,
    curveRefined,
    curveReversed,
    curveTangentAt,
    curveToPolyline,
    curveWithKnots,
    nurbsCurve,
} from "../helpers/nurbs/curve-operations";

/**
 * NURBS curves as plain data, with no CAD kernel needed: make one from control points, weights and
 * knots, find points, tangents and derivatives along it, sample it as a polyline, add knots, refine
 * it, raise its degree, clamp it, reverse it or split it into Bezier segments without changing its
 * shape. The curves are the same values STEP and IFC files carry. Experimental: the methods and the
 * shape of the data may still change.
 * @beta
 */
export class NurbsCurves {

    /**
     * Makes a NURBS curve from its degree, control points and, when given, weights and knots, and
     * checks that they fit together. Knots left out are spaced evenly, clamped at both ends unless the
     * curve is periodic.
     * @param inputs - The degree, control points, weights and knots, and whether the curve is periodic
     * @returns The curve as plain data
     * @group create
     * @shortname curve
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]] });
     * const middle = bitbybit.nurbs.curve.pointAt({ curve, parameter: 0.5 });
     * ```
     */
    create(inputs: Inputs.Nurbs.NurbsCurveCreateDto): Inputs.Base.NurbsCurve {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveCreateDto, inputs) as Resolved.Nurbs.NurbsCurveCreateDto;
        return nurbsCurve(resolved);
    }

    /**
     * Finds the point on a NURBS curve at a parameter, in the units of its knots. A parameter outside
     * the curve's range gives the nearer end, or wraps around a periodic curve.
     * @param inputs - The curve and the parameter
     * @returns The point on the curve
     * @group evaluate
     * @shortname point at
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const point = bitbybit.nurbs.curve.pointAt({ curve, parameter: 0.5 });
     * ```
     */
    pointAt(inputs: Inputs.Nurbs.NurbsCurveParameterDto): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveParameterDto, inputs) as Resolved.Nurbs.NurbsCurveParameterDto;
        return curvePointAt(resolved.curve, resolved.parameter);
    }

    /**
     * Finds the unit direction a NURBS curve runs in at a parameter. Where the first derivative
     * vanishes, the first higher derivative that does not gives the direction; a curve collapsed to
     * one point gives the zero vector.
     * @param inputs - The curve and the parameter
     * @returns The unit tangent
     * @group evaluate
     * @shortname tangent at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const tangent = bitbybit.nurbs.curve.tangentAt({ curve, parameter: 0 });
     * ```
     */
    tangentAt(inputs: Inputs.Nurbs.NurbsCurveParameterDto): Inputs.Base.Vector3 {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveParameterDto, inputs) as Resolved.Nurbs.NurbsCurveParameterDto;
        return curveTangentAt(resolved.curve, resolved.parameter);
    }

    /**
     * Finds the point on a NURBS curve at a parameter and its derivatives with respect to the
     * parameter, from the first up to the order asked for, weights included.
     * @param inputs - The curve, the parameter and the highest order
     * @returns The point first, then one vector per derivative
     * @group evaluate
     * @shortname derivatives at
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]] });
     * const [point, velocity, acceleration] = bitbybit.nurbs.curve.derivativesAt({ curve, parameter: 0.25, order: 2 });
     * ```
     */
    derivativesAt(inputs: Inputs.Nurbs.NurbsCurveDerivativesDto): Inputs.Base.Vector3[] {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveDerivativesDto, inputs) as Resolved.Nurbs.NurbsCurveDerivativesDto;
        return curveDerivativesAt(resolved.curve, resolved.parameter, resolved.order);
    }

    /**
     * Samples a NURBS curve as a polyline, cutting each span between two distinct knots into the same
     * number of segments evenly by parameter. A periodic curve gives a closed polyline.
     * @param inputs - The curve and the number of segments per span
     * @returns The polyline through the samples
     * @group sample
     * @shortname to polyline
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]] });
     * const polyline = bitbybit.nurbs.curve.toPolyline({ curve, segmentsPerSpan: 32 });
     * ```
     */
    toPolyline(inputs: Inputs.Nurbs.NurbsCurveSegmentsDto): Inputs.Base.Polyline3 {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveSegmentsDto, inputs) as Resolved.Nurbs.NurbsCurveSegmentsDto;
        return curveToPolyline(resolved.curve, resolved.segmentsPerSpan);
    }

    /**
     * Gives the control polygon of a NURBS curve: its control points in order, closed when the curve
     * is periodic. It shows where each control point pulls the curve.
     * @param inputs - The curve
     * @returns The polyline through the control points
     * @group sample
     * @shortname control polyline
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const polygon = bitbybit.nurbs.curve.controlPolyline({ curve });
     * ```
     */
    controlPolyline(inputs: Inputs.Nurbs.NurbsCurveDto): Inputs.Base.Polyline3 {
        return curveControlPolyline(inputs.curve);
    }

    /**
     * Gives the parameter that stands for each control point of a NURBS curve.
     *
     * Each is the control point's knot average, known as its Greville abscissa, held inside the
     * curve's range; a periodic curve's are wrapped into it. A point or a frame taken there marks
     * that control point on the curve.
     * @param inputs - The curve
     * @returns One parameter per control point, in their order
     * @group sample
     * @shortname pole parameters
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const parameters = bitbybit.nurbs.curve.poleParameters({ curve });
     * ```
     */
    poleParameters(inputs: Inputs.Nurbs.NurbsCurveDto): number[] {
        return curvePoleParameters(inputs.curve);
    }

    /**
     * Adds knots to a NURBS curve without changing its shape: each knot added gives one more control
     * point, so the curve can be edited more locally there. A periodic curve stays periodic.
     * @param inputs - The curve and the knot values to add
     * @returns The same curve with the knots added
     * @group refine
     * @shortname insert knots
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]] });
     * const finer = bitbybit.nurbs.curve.insertKnots({ curve, knots: [0.25, 0.5, 0.75] });
     * ```
     */
    insertKnots(inputs: Inputs.Nurbs.NurbsCurveKnotsDto): Inputs.Base.NurbsCurve {
        return curveWithKnots(inputs.curve, inputs.knots);
    }

    /**
     * Raises the degree of a NURBS curve without changing its shape, so it can join curves of a
     * higher degree or bend more freely when edited. A curve already at that degree comes back as it
     * was.
     * @param inputs - The curve and the degree to reach
     * @returns The same curve at the higher degree
     * @group refine
     * @shortname elevate degree
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const cubic = bitbybit.nurbs.curve.elevateDegree({ curve, degree: 3 });
     * ```
     */
    elevateDegree(inputs: Inputs.Nurbs.NurbsCurveDegreeDto): Inputs.Base.NurbsCurve {
        const resolved = resolveDto(Inputs.Nurbs.NurbsCurveDegreeDto, inputs) as Resolved.Nurbs.NurbsCurveDegreeDto;
        return curveElevated(resolved.curve, resolved.degree);
    }

    /**
     * Adds knots to a NURBS curve until it has the number of control points asked for, without
     * changing its shape. New knots split the widest knot spans evenly. A periodic curve stays
     * periodic.
     * @param inputs - The curve and the number of control points to reach
     * @returns The same curve with more control points
     * @group refine
     * @shortname refine
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0]] });
     * const finer = bitbybit.nurbs.curve.refine({ curve, poleCount: 10 });
     * ```
     */
    refine(inputs: Inputs.Nurbs.NurbsCurveRefineDto): Inputs.Base.NurbsCurve {
        return curveRefined(inputs.curve, inputs.poleCount);
    }

    /**
     * Reverses the direction a NURBS curve runs in without changing its shape: the start becomes
     * the end, and the parameter runs over the same range the other way.
     * @param inputs - The curve
     * @returns The same curve running the other way
     * @group refine
     * @shortname reverse
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 2, poles: [[0, 0, 0], [1, 1, 0], [2, 0, 0]] });
     * const reversed = bitbybit.nurbs.curve.reverse({ curve });
     * ```
     */
    reverse(inputs: Inputs.Nurbs.NurbsCurveDto): Inputs.Base.NurbsCurve {
        return curveReversed(inputs.curve);
    }

    /**
     * Clamps a NURBS curve without changing its shape: its end knots repeat once more than the
     * degree, so it starts on its first control point and ends on its last. A periodic curve is
     * opened where its knots start and comes back no longer periodic.
     * @param inputs - The curve
     * @returns The same curve, clamped
     * @group refine
     * @shortname clamp
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const loop = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], periodic: true });
     * const opened = bitbybit.nurbs.curve.clamp({ curve: loop });
     * ```
     */
    clamp(inputs: Inputs.Nurbs.NurbsCurveDto): Inputs.Base.NurbsCurve {
        return curveClamped(inputs.curve);
    }

    /**
     * Splits a NURBS curve into Bezier segments, one per span between two distinct knots, which
     * together make up the same curve. Each segment runs over its span's parameter range.
     * @param inputs - The curve
     * @returns The segments, in order along the curve
     * @group refine
     * @shortname bezier segments
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const curve = bitbybit.nurbs.curve.create({ degree: 3, poles: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0], [5, 1, 0]] });
     * const segments = bitbybit.nurbs.curve.bezierSegments({ curve });
     * ```
     */
    bezierSegments(inputs: Inputs.Nurbs.NurbsCurveDto): Inputs.Base.NurbsCurve[] {
        return curveBezierSegments(inputs.curve);
    }
}
