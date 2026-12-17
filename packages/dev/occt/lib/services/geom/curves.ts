import type { Geom2d_Curve, BitbybitOcctModule, TopoDS_Wire, Handle_Geom2d_Curve, gp_Ax22d } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type * as Resolved from "../../api/resolved-inputs";
import { checkedDirection, checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { released } from "../base/release";
import { withKernelErrorsRead } from "../base/kernel-refusals";

/**
 * Construction curves of OpenCascade: 2D curves in a plane or in the UV space of a surface
 * (circles, ellipses, segments, trimmed pieces), which feed
 * `shapes.edge.makeEdgeFromGeom2dCurveAndSurface`, and circle and ellipse wires. The 2D curves have
 * no topology and cannot be drawn; a point on them is read with `get2dPointFrom2dCurveOnParam`.
 */
export class OCCTCurves {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Creates a 2D ellipse curve in a plane, for constructions in the UV space of a surface.
     *
     * `direction` is the direction of the major axis; `radiusMajor` must be at least `radiusMinor`,
     * and `sense` flips the curve's direction. The curve cannot be drawn; wrap it with
     * `shapes.edge.makeEdgeFromGeom2dCurveAndSurface`.
     * @param inputs - The center, the major axis direction, the two radii and the direction sense
     * @returns The 2D ellipse curve
     * @group primitives
     * @shortname ellipse 2d
     * @example
     * ```typescript
     * const ellipse = await bitbybit.occt.geom.curves.geom2dEllipse({ center: [0, 0], direction: [1, 0], radiusMinor: 1, radiusMajor: 2, sense: false });
     * ```
     */
    geom2dEllipse(inputs: Inputs.OCCT.Geom2dEllipseDto): Handle_Geom2d_Curve {
        const resolved = resolveDto(Inputs.OCCT.Geom2dEllipseDto, inputs) as Resolved.OCCT.Geom2dEllipseDto;
        const radiusMinor = checkedWithin(resolved.radiusMinor, "radiusMinor", { above: 0 });
        const radiusMajor = checkedWithin(resolved.radiusMajor, "radiusMajor", { above: 0 });
        if (radiusMinor > radiusMajor) {
            throw new InputError(`\`radiusMinor\` must not exceed \`radiusMajor\`; it is ${radiusMinor} and \`radiusMajor\` is ${radiusMajor}.`, "radiusMinor");
        }
        return this.onAxis(resolved.center, resolved.direction, axis2d => this.occ.CreateGeom2d_Ellipse(axis2d, radiusMajor, radiusMinor));
    }

    /**
     * Creates a 2D circle curve in a plane, for constructions in the UV space of a surface.
     *
     * `direction` sets where the curve's parameter starts, and `sense` flips its direction. The
     * curve cannot be drawn; wrap it with `shapes.edge.makeEdgeFromGeom2dCurveAndSurface`.
     * @param inputs - The center, the start direction, the radius and the direction sense
     * @returns The 2D circle curve
     */
    geom2dCircle(inputs: Inputs.OCCT.Geom2dCircleDto): Handle_Geom2d_Curve {
        const resolved = resolveDto(Inputs.OCCT.Geom2dCircleDto, inputs) as Resolved.OCCT.Geom2dCircleDto;
        const radius = checkedWithin(resolved.radius, "radius", { above: 0 });
        return this.onAxis(resolved.center, resolved.direction, axis2d => this.occ.CreateGeom2d_Circle(axis2d, radius));
    }

    /**
     * Cuts a piece out of a 2D curve between the parameters `u1` and `u2`.
     *
     * On a closed curve such as a circle the parameters run around it, so a trimmed circle is an
     * arc. The result cannot be drawn on its own.
     * @param inputs - The 2D curve, the two parameters and the trimming options
     * @returns The trimmed 2D curve
     * @group create
     * @shortname trimmed 2d
     * @example
     * ```typescript
     * const arc = await bitbybit.occt.geom.curves.geom2dTrimmedCurve({ shape: circle2d, u1: 0, u2: 1.57, sense: true, adjustPeriodic: true });
     * ```
     */
    geom2dTrimmedCurve(inputs: Inputs.OCCT.Geom2dTrimmedCurveDto<Handle_Geom2d_Curve>): Handle_Geom2d_Curve {
        const resolved = resolveDto(Inputs.OCCT.Geom2dTrimmedCurveDto, inputs) as Resolved.OCCT.Geom2dTrimmedCurveDto<Handle_Geom2d_Curve>;
        return this.occ.CreateGeom2d_TrimmedCurve(resolved.shape, resolved.u1, resolved.u2);
    }

    /**
     * Creates a straight 2D curve segment between two 2D points, for constructions in the UV space
     * of a surface.
     *
     * The segment cannot be drawn on its own.
     * @param inputs - The start and end points
     * @returns The 2D segment curve
     * @group primitives
     * @shortname segment 2d
     * @example
     * ```typescript
     * const segment = await bitbybit.occt.geom.curves.geom2dSegment({ start: [0, 0], end: [1, 0] });
     * ```
     */
    geom2dSegment(inputs: Inputs.OCCT.Geom2dSegmentDto): Handle_Geom2d_Curve {
        const resolved = resolveDto(Inputs.OCCT.Geom2dSegmentDto, inputs) as Resolved.OCCT.Geom2dSegmentDto;
        if (distance2(resolved.start, resolved.end) === 0) {
            throw new InputError("`start` and `end` are the same point, so there is no segment between them.", "end");
        }
        const start = this.och.entitiesService.gpPnt2d(resolved.start);
        const end = this.och.entitiesService.gpPnt2d(resolved.end);
        return released([start, end], () => withKernelErrorsRead(this.occ, () => this.occ.CreateGeom2d_Segment(start, end)));
    }

    /**
     * Evaluates a 2D curve at a parameter and returns the 2D point there.
     *
     * The parameter is in the curve's own range, not a fraction: a circle runs from 0 to two pi, a
     * segment from 0 to its length.
     * @param inputs - The 2D curve and the parameter
     * @returns The point as two numbers
     * @group get
     * @shortname 2d point on curve
     * @example
     * ```typescript
     * const point = await bitbybit.occt.geom.curves.get2dPointFrom2dCurveOnParam({ shape: circle2d, param: 1.57 });
     * ```
     */
    get2dPointFrom2dCurveOnParam(inputs: Inputs.OCCT.DataOnGeometryAtParamDto<Geom2d_Curve>): Inputs.Base.Point2 {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtParamDto, inputs) as Resolved.OCCT.DataOnGeometryAtParamDto<Geom2d_Curve>;
        const pt2d = resolved.shape.Value(resolved.param);
        const pt: Inputs.Base.Point2 = [pt2d.X(), pt2d.Y()];
        pt2d.delete();
        return pt;
    }

    /**
     * Creates a full circle as a closed single-edge wire, lying in the plane whose normal is
     * `direction`.
     *
     * The same as `shapes.wire.createCircleWire`, kept here beside the 2D curves.
     * @param inputs - The radius, the center and the plane normal
     * @returns The circle wire
     * @group primitives
     * @shortname circle
     * @drawable false
     * @example
     * ```typescript
     * const circle = await bitbybit.occt.geom.curves.geomCircleCurve({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    geomCircleCurve(inputs: Inputs.OCCT.CircleDto): TopoDS_Wire {
        const resolved = resolveDto(Inputs.OCCT.CircleDto, inputs) as Resolved.OCCT.CircleDto;
        return this.och.entitiesService.createCircle(resolved.radius, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.wire);
    }

    /**
     * Creates a full ellipse as a closed single-edge wire, lying in the plane whose normal is
     * `direction`.
     *
     * The same as `shapes.wire.createEllipseWire`, kept here beside the 2D curves; `radiusMajor`
     * must not be smaller than `radiusMinor`.
     * @param inputs - The center, the plane normal and the two radii
     * @returns The ellipse wire
     * @group primitives
     * @shortname ellipse
     * @drawable false
     * @example
     * ```typescript
     * const ellipse = await bitbybit.occt.geom.curves.geomEllipseCurve({ center: [0, 0, 0], direction: [0, 1, 0], radiusMinor: 3, radiusMajor: 6 });
     * ```
     */
    geomEllipseCurve(inputs: Inputs.OCCT.EllipseDto): TopoDS_Wire {
        const resolved = resolveDto(Inputs.OCCT.EllipseDto, inputs) as Resolved.OCCT.EllipseDto;
        return this.och.entitiesService.createEllipse(resolved.radiusMinor, resolved.radiusMajor, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.wire);
    }

    private onAxis(center: Inputs.Base.Point2, direction: Inputs.Base.Vector2, make: (axis: gp_Ax22d) => Handle_Geom2d_Curve): Handle_Geom2d_Curve {
        return withKernelErrorsRead(this.occ, () => {
            const axis = this.och.entitiesService.gpAx22d(center, direction, [-direction[1], direction[0]]);
            return released([axis], () => make(axis));
        });
    }

}