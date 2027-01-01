import type { Geom2d_Curve, Geom_Surface, BitbybitOcctModule, TopoDS_Edge, TopoDS_Shape, TopoDS_Vertex, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../../api/resolved-inputs";
import { framesOnCurve, numbersOfFrames } from "../base/frames";
import { checkedDirection, checkedFlag, checkedFrame, checkedNumber, checkedNumberList, checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape, checkedShapes } from "../base/input-checks";
import { checkedShapeCount, tangentEdges } from "../base/curve-analysis";
import { withKernelErrorsRead } from "../base/kernel-refusals";
import { releasedOnError } from "../base/release";

const CIRCLE_TANGENCIES = 3;

const checkedEdge = (occ: BitbybitOcctModule, shape: unknown, property: string): TopoDS_Shape => {
    const edge = checkedShape(shape, property);
    if (edge.ShapeType() !== occ.TopAbs_ShapeEnum.EDGE) {
        throw new InputError(`\`${property}\` is not an edge; a wire is cut by \`shapes.wire.splitWireAtParams\` and its siblings.`, property);
    }
    return edge;
};

/**
 * Edges in OpenCascade: single curves between two vertices, straight, circular, elliptical or
 * free-form. Build them from points and lines, as arcs, circles and ellipses, or as lines and circles
 * tangent to other curves in a plane; cut, lengthen and blend them; read them back as points,
 * lengths, tangents and centers; and pick edges out of any shape. Edges join end to end into wires,
 * which `shapes.wire` handles. Parameters along an edge run from 0 at its start to 1 at its end;
 * angles are in degrees.
 */
export class OCCTEdge {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Rebuilds the curve of an edge as a B-spline of a given degree, within a tolerance.
     *
     * Lowering the degree simplifies the curve, raising it gives later operations more freedom;
     * either way the new curve stays within `tolerance` of the old.
     * @param inputs - The edge, the degree to rebuild to and the tolerance
     * @returns A new edge with the rebuilt curve
     * @group rebuild
     * @shortname rebuild edge degree
     * @drawable true
     * @example
     * ```typescript
     * const simpler = await bitbybit.occt.shapes.edge.rebuildEdgeDegree({ shape: edge, degree: 3, tolerance: 1e-3 });
     * ```
     */
    rebuildEdgeDegree(inputs: Inputs.OCCT.RebuildCurveDegreeDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.RebuildCurveDegreeDto, inputs) as Resolved.OCCT.RebuildCurveDegreeDto<TopoDS_Edge>;
        return this.occ.RebuildEdgeDegree(resolved.shape, resolved.degree, resolved.tolerance);
    }

    /**
     * Moves the seam of a closed periodic edge, the point where it starts and ends, to a given
     * parameter along the curve.
     *
     * The geometry does not change; only where the edge is considered to begin.
     * @param inputs - The periodic edge and the parameter of the new seam
     * @returns A new edge starting at the seam
     * @group seam
     * @shortname move edge seam by param
     * @drawable true
     * @example
     * ```typescript
     * const rotated = await bitbybit.occt.shapes.edge.moveEdgeSeamByParameter({ shape: circle, parameter: 1.57 });
     * ```
     */
    moveEdgeSeamByParameter(inputs: Inputs.OCCT.CurveSeamByParameterDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.CurveSeamByParameterDto, inputs) as Resolved.OCCT.CurveSeamByParameterDto<TopoDS_Edge>;
        return this.occ.MoveSeamByParameter(resolved.shape, resolved.parameter);
    }

    /**
     * Moves the seam of a closed periodic edge, the point where it starts and ends, by a distance
     * along the curve from its current start.
     *
     * The geometry does not change; only where the edge is considered to begin.
     * @param inputs - The periodic edge and the distance to move the seam
     * @returns A new edge starting at the seam
     * @group seam
     * @shortname move edge seam by length
     * @drawable true
     * @example
     * ```typescript
     * const rotated = await bitbybit.occt.shapes.edge.moveEdgeSeamByLength({ shape: circle, length: 2.5 });
     * ```
     */
    moveEdgeSeamByLength(inputs: Inputs.OCCT.CurveSeamByLengthDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.CurveSeamByLengthDto, inputs) as Resolved.OCCT.CurveSeamByLengthDto<TopoDS_Edge>;
        return this.occ.MoveSeamByLength(resolved.shape, resolved.length);
    }

    /**
     * Collects diagnostic facts about the curve of an edge: its type and degree, control point and
     * knot counts, whether it is rational, periodic or closed, its parameter range and period, its
     * length and its end points.
     * @param inputs - The edge to inspect
     * @returns The report about the edge's curve
     * @group debug
     * @shortname edge debug info
     * @drawable false
     * @example
     * ```typescript
     * const info = await bitbybit.occt.shapes.edge.debugInfo({ shape: edge });
     * ```
     */
    debugInfo(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Models.OCCT.EdgeDebugInfo {
        return JSON.parse(this.occ.EdgeDebugInfoJson(inputs.shape)) as Models.OCCT.EdgeDebugInfo;
    }

    /**
     * Makes a straight edge from a line object of the form `{ start, end }`.
     * @param inputs - The line
     * @returns The straight edge
     * @group from base
     * @shortname edge from base line
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.shapes.edge.fromBaseLine({ line: { start: [0, 0, 0], end: [10, 0, 0] } });
     * ```
     */
    fromBaseLine(inputs: Inputs.OCCT.LineBaseDto): TopoDS_Edge {
        return this.line(inputs.line);
    }

    /**
     * Makes one straight edge per line object of the form `{ start, end }`.
     * @param inputs - The lines
     * @returns One edge per line, in the same order
     * @group from base
     * @shortname edges from base lines
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromBaseLines({ lines: [{ start: [0, 0, 0], end: [10, 0, 0] }, { start: [10, 0, 0], end: [10, 10, 0] }] });
     * ```
     */
    fromBaseLines(inputs: Inputs.OCCT.LinesBaseDto): TopoDS_Edge[] {
        return this.linesBetween(inputs.lines);
    }

    /**
     * Makes a straight edge from a segment, a pair of points `[start, end]`.
     * @param inputs - The segment
     * @returns The straight edge
     * @group from base
     * @shortname edge from base segment
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.shapes.edge.fromBaseSegment({ segment: [[0, 0, 0], [10, 0, 0]] });
     * ```
     */
    fromBaseSegment(inputs: Inputs.OCCT.SegmentBaseDto): TopoDS_Edge {
        return this.line({ start: inputs.segment[0], end: inputs.segment[1] });
    }

    /**
     * Makes one straight edge per segment, each a pair of points `[start, end]`.
     * @param inputs - The segments
     * @returns One edge per segment, in the same order
     * @group from base
     * @shortname edges from base segments
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromBaseSegments({ segments: [[[0, 0, 0], [10, 0, 0]], [[10, 0, 0], [10, 10, 0]]] });
     * ```
     */
    fromBaseSegments(inputs: Inputs.OCCT.SegmentsBaseDto): TopoDS_Edge[] {
        return this.linesBetween(inputs.segments.map(segment => ({ start: segment[0], end: segment[1] })));
    }

    /**
     * Joins each point to the next with a straight edge, so a list of points becomes a chain of
     * edges.
     *
     * The edges are returned loose; `shapes.wire.createPolylineWire` makes the joined wire
     * directly.
     * @param inputs - The points, in order
     * @returns One edge per pair of neighboring points
     * @group from base
     * @shortname edges from points
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromPoints({ points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] });
     * ```
     */
    fromPoints(inputs: Inputs.OCCT.PointsDto): TopoDS_Edge[] {
        return this.linesBetween(inputs.points.slice(1).map((end, i) => ({ start: inputs.points[i]!, end })));
    }

    private linesBetween(lines: readonly Inputs.Base.Line3[]): TopoDS_Edge[] {
        const edges: TopoDS_Edge[] = [];
        return withKernelErrorsRead(this.occ, () => releasedOnError(edges, () => {
            lines.forEach(line => edges.push(this.line(line)));
            return edges;
        }));
    }

    /**
     * Makes one straight edge per segment of a polyline object; a closed polyline also gets the
     * edge from its last point back to its first.
     * @param inputs - The polyline
     * @returns One edge per segment, in order
     * @group from base
     * @shortname edges from polyline
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromBasePolyline({ polyline: { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]], isClosed: true } });
     * ```
     */
    fromBasePolyline(inputs: Inputs.OCCT.PolylineBaseDto): TopoDS_Edge[] {
        const given = inputs.polyline.points;
        const points = inputs.polyline.isClosed && given.length > 0 ? [...given, given[0]!] : given;
        return this.fromPoints({ points });
    }

    /**
     * Makes the three straight edges of a triangle given as three points.
     * @param inputs - The triangle
     * @returns Its three edges
     * @group from base
     * @shortname edges from triangle
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromBaseTriangle({ triangle: [[0, 0, 0], [10, 0, 0], [0, 10, 0]] });
     * ```
     */
    fromBaseTriangle(inputs: Inputs.OCCT.TriangleBaseDto): TopoDS_Edge[] {
        const points = inputs.triangle;
        return this.fromBasePolyline({ polyline: { points, isClosed: true }});
    }

    /**
     * Makes the three straight edges of every triangle of a mesh, all in one flat list.
     *
     * A triangle whose edges cannot be built is skipped with a warning rather than stopping the
     * rest.
     * @param inputs - The mesh as a list of triangles
     * @returns The edges of all the triangles
     * @group from base
     * @shortname edges from mesh
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromBaseMesh({ mesh: triangles });
     * ```
     */
    fromBaseMesh(inputs: Inputs.OCCT.MeshBaseDto): TopoDS_Edge[] {
        const edges: TopoDS_Edge[][] = [];
        inputs.mesh.forEach((triangle) => {
            try {
                edges.push(this.fromBaseTriangle({ triangle }));
            } catch {
                console.warn("Failed to make edges for triangle", triangle);
            }
        });
        return edges.flat();
    }

    /**
     * Makes a straight edge between two points, the simplest edge there is.
     * @param inputs - The start and end points
     * @returns The straight edge
     * @group primitives
     * @shortname line
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.shapes.edge.line({ start: [0, 0, 0], end: [10, 0, 0] });
     * ```
     */
    line(inputs: Inputs.OCCT.LineDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.LineDto, inputs) as Resolved.OCCT.LineDto;
        return this.och.edgesService.lineEdge(resolved);
    }

    /**
     * Makes a circular arc that starts at the first point, passes through the middle one and ends
     * at the last.
     *
     * No arc passes through three points on one line or two at the same place, so those are refused.
     * @param inputs - The three points
     * @returns The arc edge
     * @group primitives
     * @shortname arc 3 points
     * @drawable true
     * @example
     * ```typescript
     * const arc = await bitbybit.occt.shapes.edge.arcThroughThreePoints({ start: [0, 0, 0], middle: [5, 5, 0], end: [10, 0, 0] });
     * ```
     */
    arcThroughThreePoints(inputs: Inputs.OCCT.ArcEdgeThreePointsDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ArcEdgeThreePointsDto, inputs) as Resolved.OCCT.ArcEdgeThreePointsDto;
        return this.och.edgesService.arcThroughThreePoints(resolved);
    }

    /**
     * Makes a circular arc from one point to another that leaves the first point in a given
     * direction.
     *
     * The tangent fixes the plane and the radius of the arc, so it must not run along the line from
     * the start to the end, and the two points must differ.
     * @param inputs - The start point, the tangent direction there and the end point
     * @returns The arc edge
     * @group primitives
     * @shortname arc 2 points tangent
     * @drawable true
     * @example
     * ```typescript
     * const arc = await bitbybit.occt.shapes.edge.arcThroughTwoPointsAndTangent({ start: [0, 0, 0], tangentVec: [0, 1, 0], end: [10, 0, 0] });
     * ```
     */
    arcThroughTwoPointsAndTangent(inputs: Inputs.OCCT.ArcEdgeTwoPointsTangentDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ArcEdgeTwoPointsTangentDto, inputs) as Resolved.OCCT.ArcEdgeTwoPointsTangentDto;
        return this.och.edgesService.arcThroughTwoPointsAndTangent(resolved);
    }

    /**
     * Cuts an arc out of a circle edge between two points on it.
     *
     * `sense` picks which way round the circle the arc runs from the first point to the second.
     * @param inputs - The circle edge, the two points and the direction of travel
     * @returns The arc edge
     * @group primitives
     * @shortname arc from circle and points
     * @drawable true
     * @example
     * ```typescript
     * const arc = await bitbybit.occt.shapes.edge.arcFromCircleAndTwoPoints({ circle, start: [10, 0, 0], end: [0, 0, 10], sense: true });
     * ```
     */
    arcFromCircleAndTwoPoints(inputs: Inputs.OCCT.ArcEdgeCircleTwoPointsDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ArcEdgeCircleTwoPointsDto, inputs) as Resolved.OCCT.ArcEdgeCircleTwoPointsDto<TopoDS_Edge>;
        return this.och.edgesService.arcFromCircleAndTwoPoints(resolved);
    }

    /**
     * Cuts an arc out of a circle edge between two angles, in degrees, measured around the circle
     * from its own start.
     *
     * `sense` picks which way round the circle the arc runs from the first angle to the second.
     * @param inputs - The circle edge, the two angles in degrees and the direction of travel
     * @returns The arc edge
     * @group primitives
     * @shortname arc from circle and angles
     * @drawable true
     * @example
     * ```typescript
     * const quarter = await bitbybit.occt.shapes.edge.arcFromCircleAndTwoAngles({ circle, alphaAngle1: 0, alphaAngle2: 90, sense: true });
     * ```
     */
    arcFromCircleAndTwoAngles(inputs: Inputs.OCCT.ArcEdgeCircleTwoAnglesDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ArcEdgeCircleTwoAnglesDto, inputs) as Resolved.OCCT.ArcEdgeCircleTwoAnglesDto<TopoDS_Edge>;
        return this.och.edgesService.arcFromCircleAndTwoAngles(resolved);
    }

    /**
     * Cuts an arc out of a circle edge from a point on the circle to an angle on it, in degrees,
     * measured from the circle's own start rather than from the point.
     *
     * `sense` picks which way round the circle the arc runs.
     * @param inputs - The circle edge, the start point, the angle in degrees and the direction of travel
     * @returns The arc edge
     * @group primitives
     * @shortname arc from circle point and angle
     * @drawable true
     * @example
     * ```typescript
     * const arc = await bitbybit.occt.shapes.edge.arcFromCirclePointAndAngle({ circle, point: [10, 0, 0], alphaAngle: 45, sense: true });
     * ```
     */
    arcFromCirclePointAndAngle(inputs: Inputs.OCCT.ArcEdgeCirclePointAngleDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ArcEdgeCirclePointAngleDto, inputs) as Resolved.OCCT.ArcEdgeCirclePointAngleDto<TopoDS_Edge>;
        return this.och.edgesService.arcFromCirclePointAndAngle(resolved);
    }

    /**
     * Makes a full circle as one closed edge, lying in the plane whose normal is `direction`.
     * @param inputs - The radius, the center and the plane normal
     * @returns The circle edge
     * @group primitives
     * @shortname circle
     * @drawable true
     * @example
     * ```typescript
     * const circle = await bitbybit.occt.shapes.edge.createCircleEdge({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createCircleEdge(inputs: Inputs.OCCT.CircleDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.CircleDto, inputs) as Resolved.OCCT.CircleDto;
        return this.och.entitiesService.createCircle(resolved.radius, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.edge);
    }

    /**
     * Makes a full ellipse as one closed edge, lying in the plane whose normal is `direction`.
     *
     * Both radii must be above 0, and `radiusMajor` must not be smaller than `radiusMinor`.
     * @param inputs - The center, the plane normal and the two radii
     * @returns The ellipse edge
     * @group primitives
     * @shortname ellipse
     * @drawable true
     * @example
     * ```typescript
     * const ellipse = await bitbybit.occt.shapes.edge.createEllipseEdge({ center: [0, 0, 0], direction: [0, 1, 0], radiusMinor: 3, radiusMajor: 6 });
     * ```
     */
    createEllipseEdge(inputs: Inputs.OCCT.EllipseDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.EllipseDto, inputs) as Resolved.OCCT.EllipseDto;
        return this.och.entitiesService.createEllipse(resolved.radiusMinor, resolved.radiusMajor, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.edge);
    }

    /**
     * Merges faces that lie on the same surface and edges on the same curve, which removes the
     * internal seams a boolean or a fuse leaves behind.
     *
     * It is `shapes.shape.unifySameDomain` with edges and faces both unified and B-splines left as
     * they are.
     * @param inputs - The shape
     * @returns The shape without internal seams
     * @group shapes
     * @shortname remove internal
     * @drawable true
     * @example
     * ```typescript
     * const clean = await bitbybit.occt.shapes.edge.removeInternalEdges({ shape: fused });
     * ```
     */
    removeInternalEdges(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): TopoDS_Shape {
        return this.occ.ShapeUpgrade_UnifySameDomain_Perform(inputs.shape, true, true, false);
    }

    /**
     * Makes an edge from a 2D curve laid onto a surface: the curve lives in the surface's UV space
     * and the edge follows it across the surface.
     * @param inputs - The 2D curve and the surface to lay it on
     * @returns The edge on the surface
     * @group from
     * @shortname 2d curve and surface
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.shapes.edge.makeEdgeFromGeom2dCurveAndSurface({ curve: curve2d, surface });
     * ```
     */
    makeEdgeFromGeom2dCurveAndSurface(inputs: Inputs.OCCT.CurveAndSurfaceDto<Geom2d_Curve, Geom_Surface>): TopoDS_Edge {
        return this.och.edgesService.makeEdgeFromGeom2dCurveAndSurface(inputs);
    }

    /**
     * Picks one edge out of a shape by its position, counting from 0, in the order the kernel walks
     * the shape.
     *
     * The shape must be an edge, a wire or something built from them; an index beyond the last edge
     * throws an error.
     * @param inputs - The shape and the 0-based index
     * @returns The edge at that index
     * @group get
     * @shortname get edge
     * @drawable true
     * @example
     * ```typescript
     * const first = await bitbybit.occt.shapes.edge.getEdge({ shape: wire, index: 0 });
     * ```
     */
    getEdge(inputs: Inputs.OCCT.EdgeIndexDto<TopoDS_Shape>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.EdgeIndexDto, inputs) as Resolved.OCCT.EdgeIndexDto<TopoDS_Shape>;
        return this.och.shapeGettersService.getEdge(resolved);
    }

    /**
     * Lists every edge of a shape in the order the kernel walks it, which is not the order along a
     * wire; use `getEdgesAlongWire` for that.
     * @param inputs - The shape
     * @returns The edges found in the shape
     * @group get
     * @shortname get edges
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.getEdges({ shape: box });
     * ```
     */
    getEdges(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): TopoDS_Edge[] {
        return this.och.shapeGettersService.getEdges(inputs);
    }

    /**
     * Lists the edges of a wire in the order they follow each other along it, each oriented to run
     * in the wire's direction.
     *
     * A single edge is returned as a one-element list.
     * @param inputs - The wire
     * @returns Its edges in order along the wire
     * @group get
     * @shortname get edges along wire
     * @drawable true
     * @example
     * ```typescript
     * const ordered = await bitbybit.occt.shapes.edge.getEdgesAlongWire({ shape: wire });
     * ```
     */
    getEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        return this.och.edgesService.getEdgesAlongWire(inputs);
    }

    /**
     * Lists only the circular edges of a wire, in the order they follow each other along it.
     * @param inputs - The wire
     * @returns Its circular edges in order
     * @group get
     * @shortname get circular edges along wire
     * @drawable true
     * @example
     * ```typescript
     * const arcs = await bitbybit.occt.shapes.edge.getCircularEdgesAlongWire({ shape: roundedRectangle });
     * ```
     */
    getCircularEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        return this.och.edgesService.getCircularEdgesAlongWire(inputs);
    }

    /**
     * Lists only the straight edges of a wire, in the order they follow each other along it.
     * @param inputs - The wire
     * @returns Its straight edges in order
     * @group get
     * @shortname get linear edges along wire
     * @drawable true
     * @example
     * ```typescript
     * const straights = await bitbybit.occt.shapes.edge.getLinearEdgesAlongWire({ shape: roundedRectangle });
     * ```
     */
    getLinearEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        return this.och.edgesService.getLinearEdgesAlongWire(inputs);
    }

    /**
     * Lists the end points of every edge of a shape, with repeats removed, so a corner where
     * several edges meet appears once.
     *
     * The points come in no particular order.
     * @param inputs - The shape whose edges to read: a wire, face, shell or solid
     * @returns The unique end points of the edges
     * @group get
     * @shortname corners
     * @drawable true
     * @example
     * ```typescript
     * const corners = await bitbybit.occt.shapes.edge.getCornerPointsOfEdgesForShape({ shape: box });
     * ```
     */
    getCornerPointsOfEdgesForShape(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): Inputs.Base.Point3[] {
        return this.och.edgesService.getCornerPointsOfEdgesForShape(inputs);
    }

    /**
     * Measures the length of an edge along its curve, in model units.
     * @param inputs - The edge
     * @returns The length
     * @group get
     * @shortname edge length
     * @drawable false
     * @example
     * ```typescript
     * const len = await bitbybit.occt.shapes.edge.getEdgeLength({ shape: edge });
     * ```
     */
    getEdgeLength(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): number {
        return this.och.edgesService.getEdgeLength(inputs);
    }

    /**
     * Measures every edge of a shape along its curve, in model units.
     * @param inputs - The shape
     * @returns One length per edge, in the order `getEdges` lists them
     * @group get
     * @shortname edge lengths of shape
     * @drawable false
     * @example
     * ```typescript
     * const lengths = await bitbybit.occt.shapes.edge.getEdgeLengthsOfShape({ shape: box });
     * ```
     */
    getEdgeLengthsOfShape(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): number[] {
        return this.och.edgesService.getEdgeLengthsOfShape(inputs);
    }

    /**
     * Measures each edge in a list along its curve, in model units.
     * @param inputs - The edges
     * @returns One length per edge, in the same order
     * @group get
     * @shortname lengths
     * @drawable false
     * @example
     * ```typescript
     * const lengths = await bitbybit.occt.shapes.edge.getEdgesLengths({ shapes: edges });
     * ```
     */
    getEdgesLengths(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): number[] {
        return this.och.edgesService.getEdgesLengths(inputs);
    }

    /**
     * Finds the center of mass of an edge, the balance point of its curve; for a straight edge that
     * is its midpoint, for an arc a point inside the curve.
     * @param inputs - The edge
     * @returns The center of mass point
     * @group get
     * @shortname center of mass
     * @drawable true
     * @example
     * ```typescript
     * const center = await bitbybit.occt.shapes.edge.getEdgeCenterOfMass({ shape: edge });
     * ```
     */
    getEdgeCenterOfMass(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Inputs.Base.Point3 {
        return this.och.geomService.getLinearCenterOfMass(inputs);
    }

    /**
     * Finds the center of mass of each edge in a list.
     * @param inputs - The edges
     * @returns One point per edge, in the same order
     * @group get
     * @shortname centers of mass
     * @drawable true
     * @example
     * ```typescript
     * const centers = await bitbybit.occt.shapes.edge.getEdgesCentersOfMass({ shapes: edges });
     * ```
     */
    getEdgesCentersOfMass(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        return this.och.edgesService.getEdgesCentersOfMass(inputs);
    }

    /**
     * Finds the center of the circle a circular edge lies on.
     *
     * An edge that is not circular throws an error.
     * @param inputs - The circular edge
     * @returns The center point
     * @group get circular edge
     * @shortname get center of circular edge
     * @drawable true
     * @example
     * ```typescript
     * const center = await bitbybit.occt.shapes.edge.getCircularEdgeCenterPoint({ shape: arc });
     * ```
     */
    getCircularEdgeCenterPoint(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Inputs.Base.Point3 {
        return this.och.edgesService.getCircularEdgeCenterPoint(inputs);
    }

    /**
     * Reads the radius of the circle a circular edge lies on.
     *
     * An edge that is not circular throws an error.
     * @param inputs - The circular edge
     * @returns The radius in model units
     * @group get circular edge
     * @shortname get radius of circular edge
     * @drawable false
     * @example
     * ```typescript
     * const radius = await bitbybit.occt.shapes.edge.getCircularEdgeRadius({ shape: arc });
     * ```
     */
    getCircularEdgeRadius(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): number {
        return this.och.edgesService.getCircularEdgeRadius(inputs);
    }

    /**
     * Reads the normal of the plane a circular edge lies in.
     *
     * An edge that is not circular throws an error.
     * @param inputs - The circular edge
     * @returns The unit normal of the circle's plane
     * @group get circular edge
     * @shortname get plane direction of circular edge
     * @drawable true
     * @example
     * ```typescript
     * const normal = await bitbybit.occt.shapes.edge.getCircularEdgePlaneDirection({ shape: arc });
     * ```
     */
    getCircularEdgePlaneDirection(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Inputs.Base.Vector3 {
        return this.och.edgesService.getCircularEdgePlaneDirection(inputs);
    }

    /**
     * Finds the point a fraction of the way along an edge: 0 is the start, 1 the end, 0.5 the
     * middle of the parameter range.
     *
     * The fraction follows the curve's own parameter, which for a free-form curve is not evenly
     * spread by length; use `pointOnEdgeAtLength` for a distance.
     * @param inputs - The edge and the fraction from 0 to 1
     * @returns The point on the edge
     * @group extract
     * @shortname point at param
     * @drawable true
     * @example
     * ```typescript
     * const middle = await bitbybit.occt.shapes.edge.pointOnEdgeAtParam({ shape: edge, param: 0.5 });
     * ```
     */
    pointOnEdgeAtParam(inputs: Inputs.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtParamDto, inputs) as Resolved.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>;
        return this.och.edgesService.pointOnEdgeAtParam(resolved);
    }

    /**
     * Finds the point at the same fraction along each edge in a list.
     * @param inputs - The edges and the fraction from 0 to 1
     * @returns One point per edge, in the same order
     * @group extract
     * @shortname points on edges at param
     * @drawable true
     * @example
     * ```typescript
     * const middles = await bitbybit.occt.shapes.edge.pointsOnEdgesAtParam({ shapes: edges, param: 0.5 });
     * ```
     */
    pointsOnEdgesAtParam(inputs: Inputs.OCCT.DataOnGeometryesAtParamDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryesAtParamDto, inputs) as Resolved.OCCT.DataOnGeometryesAtParamDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map((shape) => this.och.edgesService.pointOnEdgeAtParam({ shape, param: resolved.param }));
    }

    /**
     * Turns every edge of a shape into a run of points that follows its curve closely enough to
     * draw it, one list per edge.
     *
     * The deflection settings say how tightly the points hug curved edges; a wire's edges come in
     * their order along the wire.
     * @param inputs - The shape and the deflection settings
     * @returns One list of points per edge
     * @group extract
     * @shortname edges to points
     * @drawable false
     * @example
     * ```typescript
     * const polylines = await bitbybit.occt.shapes.edge.edgesToPoints({
     *     shape: wire,
     *     angularDeflection: 0.1,
     *     curvatureDeflection: 0.1,
     *     minimumOfPoints: 2,
     *     uTolerance: 1e-9,
     *     minimumLength: 1e-7,
     * });
     * ```
     */
    edgesToPoints(inputs: Inputs.OCCT.EdgesToPointsDto<TopoDS_Shape>): Inputs.Base.Point3[][] {
        const resolved = resolveDto(Inputs.OCCT.EdgesToPointsDto, inputs) as Resolved.OCCT.EdgesToPointsDto<TopoDS_Shape>;
        return this.och.edgesService.edgesToPoints(resolved);
    }

    /**
     * Flips the direction of an edge, so its start becomes its end.
     * @param inputs - The edge
     * @returns A new edge running the other way
     * @group get
     * @shortname reversed edge
     * @drawable true
     * @example
     * ```typescript
     * const back = await bitbybit.occt.shapes.edge.reversedEdge({ shape: edge });
     * ```
     */
    reversedEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): TopoDS_Edge {
        const edge: TopoDS_Edge = inputs.shape;
        const reversed = edge.Reversed();
        const result = this.och.converterService.castAndRelease(reversed);
        return result;
    }

    /**
     * Finds the direction the edge is heading at a fraction of the way along it, from 0 at the
     * start to 1 at the end.
     * @param inputs - The edge and the fraction from 0 to 1
     * @returns The tangent direction
     * @group extract
     * @shortname tangent at param
     * @drawable true
     * @example
     * ```typescript
     * const tangent = await bitbybit.occt.shapes.edge.tangentOnEdgeAtParam({ shape: arc, param: 0.5 });
     * ```
     */
    tangentOnEdgeAtParam(inputs: Inputs.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>): Inputs.Base.Vector3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtParamDto, inputs) as Resolved.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>;
        return this.och.edgesService.tangentOnEdgeAtParam(resolved);
    }

    /**
     * Finds the direction each edge in a list is heading at the same fraction along it.
     * @param inputs - The edges and the fraction from 0 to 1
     * @returns One tangent per edge, in the same order
     * @group extract
     * @shortname tangents on edges at param
     * @drawable true
     * @example
     * ```typescript
     * const tangents = await bitbybit.occt.shapes.edge.tangentsOnEdgesAtParam({ shapes: edges, param: 0.5 });
     * ```
     */
    tangentsOnEdgesAtParam(inputs: Inputs.OCCT.DataOnGeometryesAtParamDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryesAtParamDto, inputs) as Resolved.OCCT.DataOnGeometryesAtParamDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map((shape) => this.och.edgesService.tangentOnEdgeAtParam({ shape, param: resolved.param }));
    }

    /**
     * Finds the point a given distance along an edge from its start, measured along the curve in
     * model units.
     * @param inputs - The edge and the distance from its start
     * @returns The point on the edge
     * @group extract
     * @shortname point at length
     * @drawable true
     * @example
     * ```typescript
     * const point = await bitbybit.occt.shapes.edge.pointOnEdgeAtLength({ shape: edge, length: 2.5 });
     * ```
     */
    pointOnEdgeAtLength(inputs: Inputs.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtLengthDto, inputs) as Resolved.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>;
        return this.och.edgesService.pointOnEdgeAtLength(resolved);
    }

    /**
     * Finds the point at the same distance from the start along each edge in a list.
     * @param inputs - The edges and the distance from the start
     * @returns One point per edge, in the same order
     * @group extract
     * @shortname points at length
     * @drawable true
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.edge.pointsOnEdgesAtLength({ shapes: edges, length: 2.5 });
     * ```
     */
    pointsOnEdgesAtLength(inputs: Inputs.OCCT.DataOnGeometryesAtLengthDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryesAtLengthDto, inputs) as Resolved.OCCT.DataOnGeometryesAtLengthDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map((shape) => this.och.edgesService.pointOnEdgeAtLength({ shape, length: resolved.length }));
    }

    /**
     * Finds the direction the edge is heading at a given distance along it from its start, measured
     * along the curve.
     * @param inputs - The edge and the distance from its start
     * @returns The tangent direction
     * @group extract
     * @shortname tangent at length
     * @drawable true
     * @example
     * ```typescript
     * const tangent = await bitbybit.occt.shapes.edge.tangentOnEdgeAtLength({ shape: arc, length: 2.5 });
     * ```
     */
    tangentOnEdgeAtLength(inputs: Inputs.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>): Inputs.Base.Vector3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtLengthDto, inputs) as Resolved.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>;
        return this.och.edgesService.tangentOnEdgeAtLength(resolved);
    }

    /**
     * Finds the direction each edge in a list is heading at the same distance from its start.
     * @param inputs - The edges and the distance from the start
     * @returns One tangent per edge, in the same order
     * @group extract
     * @shortname tangents at length
     * @drawable true
     * @example
     * ```typescript
     * const tangents = await bitbybit.occt.shapes.edge.tangentsOnEdgesAtLength({ shapes: edges, length: 2.5 });
     * ```
     */
    tangentsOnEdgesAtLength(inputs: Inputs.OCCT.DataOnGeometryesAtLengthDto<TopoDS_Edge>): Inputs.Base.Vector3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryesAtLengthDto, inputs) as Resolved.OCCT.DataOnGeometryesAtLengthDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map((shape) => this.och.edgesService.tangentOnEdgeAtLength({ shape, length: resolved.length }));
    }

    /**
     * Finds a frame on an edge at a parameter, from 0 where the edge starts in its own direction.
     * `kind` sets how it follows: carried from the start without twisting, across the edge level with
     * `up`, or in the plane it bends in; Frenet frames throw where the edge runs straight, level
     * ones where it runs along `up`.
     * @param inputs - The edge, the fraction along it, the kind of frame and the up vector
     * @returns The frame at that place
     * @group frames
     * @shortname frame on edge at param
     * @drawable true
     * @example
     * ```typescript
     * const frame = await bitbybit.occt.shapes.edge.frameOnEdgeAtParam({ shape: edge, param: 0.5, kind: Bit.Inputs.OCCT.curveFrameEnum.perpendicular, up: [0, 0, 1] });
     * ```
     */
    frameOnEdgeAtParam(inputs: Inputs.OCCT.FrameOnCurveAtParamDto<TopoDS_Edge>): Inputs.Base.Frame {
        const resolved = resolveDto(Inputs.OCCT.FrameOnCurveAtParamDto, inputs) as Resolved.OCCT.FrameOnCurveAtParamDto<TopoDS_Edge>;
        return framesOnCurve(this.occ, resolved.shape, [resolved.param], false, resolved.kind, resolved.up, "param")[0]!;
    }

    /**
     * Finds a frame on an edge at a length from its start, as `frameOnEdgeAtParam` finds it at a
     * parameter.
     * @param inputs - The edge, the length along it, the kind of frame and the up vector
     * @returns The frame at that place
     * @group frames
     * @shortname frame on edge at length
     * @drawable true
     * @example
     * ```typescript
     * const frame = await bitbybit.occt.shapes.edge.frameOnEdgeAtLength({ shape: edge, length: 2, kind: Bit.Inputs.OCCT.curveFrameEnum.perpendicular, up: [0, 0, 1] });
     * ```
     */
    frameOnEdgeAtLength(inputs: Inputs.OCCT.FrameOnCurveAtLengthDto<TopoDS_Edge>): Inputs.Base.Frame {
        const resolved = resolveDto(Inputs.OCCT.FrameOnCurveAtLengthDto, inputs) as Resolved.OCCT.FrameOnCurveAtLengthDto<TopoDS_Edge>;
        return framesOnCurve(this.occ, resolved.shape, [resolved.length], true, resolved.kind, resolved.up, "length")[0]!;
    }

    /**
     * Finds frames on an edge at several parameters in one pass. Rotation-minimizing frames are
     * carried along the whole edge from its start, so each is the frame a swept profile would ride
     * on there.
     * @param inputs - The edge, the fractions along it, the kind of frame and the up vector
     * @returns One frame per parameter, in the same order
     * @group frames
     * @shortname frames on edge at params
     * @drawable true
     * @example
     * ```typescript
     * const frames = await bitbybit.occt.shapes.edge.framesOnEdgeAtParams({ shape: edge, params: [0, 0.5, 1], kind: Bit.Inputs.OCCT.curveFrameEnum.rotationMinimizing, up: [0, 0, 1] });
     * ```
     */
    framesOnEdgeAtParams(inputs: Inputs.OCCT.FramesOnCurveAtParamsDto<TopoDS_Edge>): Inputs.Base.Frame[] {
        const resolved = resolveDto(Inputs.OCCT.FramesOnCurveAtParamsDto, inputs) as Resolved.OCCT.FramesOnCurveAtParamsDto<TopoDS_Edge>;
        return framesOnCurve(this.occ, resolved.shape, resolved.params, false, resolved.kind, resolved.up, "params");
    }

    /**
     * Finds frames on an edge at several lengths from its start in one pass, as
     * `framesOnEdgeAtParams` finds them at parameters.
     * @param inputs - The edge, the lengths along it, the kind of frame and the up vector
     * @returns One frame per length, in the same order
     * @group frames
     * @shortname frames on edge at lengths
     * @drawable true
     * @example
     * ```typescript
     * const frames = await bitbybit.occt.shapes.edge.framesOnEdgeAtLengths({ shape: edge, lengths: [0, 1, 2], kind: Bit.Inputs.OCCT.curveFrameEnum.rotationMinimizing, up: [0, 0, 1] });
     * ```
     */
    framesOnEdgeAtLengths(inputs: Inputs.OCCT.FramesOnCurveAtLengthsDto<TopoDS_Edge>): Inputs.Base.Frame[] {
        const resolved = resolveDto(Inputs.OCCT.FramesOnCurveAtLengthsDto, inputs) as Resolved.OCCT.FramesOnCurveAtLengthsDto<TopoDS_Edge>;
        return framesOnCurve(this.occ, resolved.shape, resolved.lengths, true, resolved.kind, resolved.up, "lengths");
    }

    /**
     * Reads the point where an edge starts, in the edge's own direction.
     *
     * A degenerate edge, such as the pole of a ball, is a single point, and that point is its start.
     * @param inputs - The edge
     * @returns The start point
     * @group extract
     * @shortname start point
     * @drawable true
     * @example
     * ```typescript
     * const start = await bitbybit.occt.shapes.edge.startPointOnEdge({ shape: edge });
     * ```
     */
    startPointOnEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Inputs.Base.Point3 {
        return this.och.edgesService.startPointOnEdge({ shape: checkedShape(inputs.shape) });
    }

    /**
     * Reads the start point of each edge in a list.
     * @param inputs - The edges
     * @returns One start point per edge, in the same order
     * @group extract
     * @shortname start points
     * @drawable true
     * @example
     * ```typescript
     * const starts = await bitbybit.occt.shapes.edge.startPointsOnEdges({ shapes: edges });
     * ```
     */
    startPointsOnEdges(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        checkedShapes(inputs.shapes);
        return inputs.shapes.map(shape => this.och.edgesService.startPointOnEdge({ shape }));
    }

    /**
     * Reads the point where an edge ends, in the edge's own direction.
     *
     * A degenerate edge, such as the pole of a ball, is a single point, and that point is its end.
     * @param inputs - The edge
     * @returns The end point
     * @group extract
     * @shortname end point
     * @drawable true
     * @example
     * ```typescript
     * const end = await bitbybit.occt.shapes.edge.endPointOnEdge({ shape: edge });
     * ```
     */
    endPointOnEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Inputs.Base.Point3 {
        return this.och.edgesService.endPointOnEdge({ shape: checkedShape(inputs.shape) });
    }

    /**
     * Reads the end point of each edge in a list.
     * @param inputs - The edges
     * @returns One end point per edge, in the same order
     * @group extract
     * @shortname end points
     * @drawable true
     * @example
     * ```typescript
     * const ends = await bitbybit.occt.shapes.edge.endPointsOnEdges({ shapes: edges });
     * ```
     */
    endPointsOnEdges(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        checkedShapes(inputs.shapes);
        return inputs.shapes.map(shape => this.och.edgesService.endPointOnEdge({ shape }));
    }

    /**
     * Places points along an edge at equal steps of its parameter, from start to end.
     *
     * `nrOfDivisions` steps give one more point than that; `removeStartPoint` and `removeEndPoint`
     * drop the ends. On a free-form curve equal parameter steps are not equal distances; use
     * `divideEdgeByEqualDistanceToPoints` for those.
     * @param inputs - The edge, the number of divisions and whether to drop the end points
     * @returns The points along the edge, in order
     * @group extract
     * @shortname points by params
     * @drawable true
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.edge.divideEdgeByParamsToPoints({ shape: edge, nrOfDivisions: 10, removeStartPoint: false, removeEndPoint: false });
     * ```
     */
    divideEdgeByParamsToPoints(inputs: Inputs.OCCT.DivideDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DivideDto, inputs) as Resolved.OCCT.DivideDto<TopoDS_Edge>;
        return this.och.edgesService.divideEdgeByParamsToPoints(resolved);
    }

    /**
     * Places points along each edge in a list at equal steps of its parameter, one list per edge.
     * @param inputs - The edges, the number of divisions and whether to drop the end points
     * @returns One list of points per edge, in the same order
     * @group extract
     * @shortname points by params on edges
     * @drawable false
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.edge.divideEdgesByParamsToPoints({ shapes: edges, nrOfDivisions: 10, removeStartPoint: false, removeEndPoint: false });
     * ```
     */
    divideEdgesByParamsToPoints(inputs: Inputs.OCCT.DivideShapesDto<TopoDS_Edge>): Inputs.Base.Point3[][] {
        const resolved = resolveDto(Inputs.OCCT.DivideShapesDto, inputs) as Resolved.OCCT.DivideShapesDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map(shape => this.divideEdgeByParamsToPoints({ shape, nrOfDivisions: resolved.nrOfDivisions, removeEndPoint: resolved.removeEndPoint, removeStartPoint: resolved.removeStartPoint }));
    }

    /**
     * Places points along an edge at equal distances measured along its curve, from start to end.
     *
     * `nrOfDivisions` steps give one more point than that; `removeStartPoint` and `removeEndPoint`
     * drop the ends.
     * @param inputs - The edge, the number of divisions and whether to drop the end points
     * @returns The points along the edge, in order
     * @group extract
     * @shortname points by distance
     * @drawable true
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.edge.divideEdgeByEqualDistanceToPoints({ shape: edge, nrOfDivisions: 10, removeStartPoint: false, removeEndPoint: false });
     * ```
     */
    divideEdgeByEqualDistanceToPoints(inputs: Inputs.OCCT.DivideDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DivideDto, inputs) as Resolved.OCCT.DivideDto<TopoDS_Edge>;
        return this.och.edgesService.divideEdgeByEqualDistanceToPoints(resolved);
    }

    /**
     * Places points along each edge in a list at equal distances along its curve, one list per
     * edge.
     * @param inputs - The edges, the number of divisions and whether to drop the end points
     * @returns One list of points per edge, in the same order
     * @group extract
     * @shortname points by distance on edges
     * @drawable false
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.edge.divideEdgesByEqualDistanceToPoints({ shapes: edges, nrOfDivisions: 10, removeStartPoint: false, removeEndPoint: false });
     * ```
     */
    divideEdgesByEqualDistanceToPoints(inputs: Inputs.OCCT.DivideShapesDto<TopoDS_Edge>): Inputs.Base.Point3[][] {
        const resolved = resolveDto(Inputs.OCCT.DivideShapesDto, inputs) as Resolved.OCCT.DivideShapesDto<TopoDS_Edge>;
        checkedShapes(resolved.shapes);
        return resolved.shapes.map(shape => this.divideEdgeByEqualDistanceToPoints({ shape, nrOfDivisions: resolved.nrOfDivisions, removeEndPoint: resolved.removeEndPoint, removeStartPoint: resolved.removeStartPoint }));
    }

    /**
     * Cuts an edge into pieces at places given as fractions from 0 at its start to 1 at its end.
     *
     * The pieces keep the edge's curve and direction, so the pieces of an arc are arcs. Fractions
     * follow the parameter, not the length; ends and repeats are skipped, so n places inside the edge
     * give n + 1 pieces.
     * @param inputs - The edge and the fractions to cut at
     * @returns The pieces, in order from the start
     * @group edit
     * @shortname split edge at params
     * @drawable true
     * @example
     * ```typescript
     * const [firstHalf, secondHalf] = await bitbybit.occt.shapes.edge.splitEdgeAtParams({ shape: arc, params: [0.5] });
     * ```
     */
    splitEdgeAtParams(inputs: Inputs.OCCT.DataOnGeometryAtParamsDto<TopoDS_Edge>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtParamsDto, inputs) as Resolved.OCCT.DataOnGeometryAtParamsDto<TopoDS_Edge>;
        const edge = checkedEdge(this.occ, resolved.shape, "shape");
        return this.occ.SplitCurve(edge, checkedNumberList(resolved.params, "params", { atLeast: 0, atMost: 1 }), false);
    }

    /**
     * Cuts an edge into pieces at places given as lengths along it from its start, in model units.
     *
     * Each piece runs along the edge's own curve and keeps its direction. Lengths at or past the
     * ends and repeats are skipped, so n lengths inside the edge give n + 1 pieces.
     * @param inputs - The edge and the lengths to cut at
     * @returns The pieces, in order from the start
     * @group edit
     * @shortname split edge at lengths
     * @drawable true
     * @example
     * ```typescript
     * const pieces = await bitbybit.occt.shapes.edge.splitEdgeAtLengths({ shape: edge, lengths: [2, 5] });
     * ```
     */
    splitEdgeAtLengths(inputs: Inputs.OCCT.DataOnGeometryAtLengthsDto<TopoDS_Edge>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnGeometryAtLengthsDto, inputs) as Resolved.OCCT.DataOnGeometryAtLengthsDto<TopoDS_Edge>;
        const edge = checkedEdge(this.occ, resolved.shape, "shape");
        return this.occ.SplitCurve(edge, checkedNumberList(resolved.lengths, "lengths", { atLeast: 0 }), true);
    }

    /**
     * Lengthens an edge before its start and past its end, carrying its curve on the way it runs.
     *
     * A line stays a line and an arc an arc, up to a full circle. Other curves become B-splines
     * ending that far along the end's tangent, bending smoothly across the join; one still turning
     * there gains a little more.
     * @param inputs - The edge and the lengths to add at its start and its end
     * @returns A new, longer edge running the same way
     * @group edit
     * @shortname extend edge
     * @drawable true
     * @example
     * ```typescript
     * const longer = await bitbybit.occt.shapes.edge.extendEdge({ shape: edge, atStart: 0, atEnd: 2 });
     * ```
     */
    extendEdge(inputs: Inputs.OCCT.ExtendEdgeDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.ExtendEdgeDto, inputs) as Resolved.OCCT.ExtendEdgeDto<TopoDS_Edge>;
        const edge = checkedShape(resolved.shape);
        const atStart = checkedNumber(resolved.atStart, "atStart", 0);
        const atEnd = checkedNumber(resolved.atEnd, "atEnd", 0);
        return this.occ.ExtendCurve(edge, atStart, atEnd);
    }

    /**
     * Bridges the gap from the end of one edge to the start of another with a smooth Bezier edge
     * that leaves and arrives along their tangents.
     *
     * With `matchCurvature` it also bends as each edge bends at its end. `bulge` sets how long it
     * holds each tangent; edges whose ends already meet are refused.
     * @param inputs - The edge to leave, the edge to reach and how the blend joins them
     * @returns The blend edge
     * @group edit
     * @shortname blend between edges
     * @drawable true
     * @example
     * ```typescript
     * const bridge = await bitbybit.occt.shapes.edge.blendBetweenEdges({ from: first, to: second, matchCurvature: true, bulge: 1 });
     * const path = await bitbybit.occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: [first, bridge, second] });
     * ```
     */
    blendBetweenEdges(inputs: Inputs.OCCT.BlendBetweenEdgesDto<TopoDS_Edge>): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.BlendBetweenEdgesDto, inputs) as Resolved.OCCT.BlendBetweenEdgesDto<TopoDS_Edge>;
        const from = checkedShape(resolved.from, "from");
        const to = checkedShape(resolved.to, "to");
        const continuity = checkedFlag(resolved.matchCurvature, "matchCurvature") ? 2 : 1;
        const bulge = checkedWithin(resolved.bulge, "bulge", { above: 0 });
        return this.occ.BlendCurves(from, to, continuity, bulge);
    }

    /**
     * Draws the straight lines from two points that just touch a circle, one tangent line from each
     * point.
     *
     * `positionResult` keeps the solutions on one side of the circle or all of them, and
     * `circleRemainder` adds the piece of the circle between the touching points. It is replaced
     * by `linesTangentToTwo`, which takes curves other than circles too.
     * @param inputs - The circle edge, the two points, the tolerance and which solutions to keep
     * @returns The tangent lines, and the circle piece when asked for
     * @deprecated Use `linesTangentToTwo` once per point, with the point as a vertex
     * (`shapes.vertex.vertexFromPoint`) and a frame in the circle's plane; it gives no circle piece.
     * It is removed in a future major version and works until then.
     * @group constraint
     * @shortname tan lines from 2 pts to circle
     * @drawable true
     * @example
     * ```typescript
     * const tangents = await bitbybit.occt.shapes.edge.constraintTanLinesFromTwoPtsToCircle({
     *     circle,
     *     point1: [20, 0, 0],
     *     point2: [-20, 0, 0],
     *     tolerance: 1e-7,
     *     positionResult: Bit.Inputs.OCCT.positionResultEnum.all,
     *     circleRemainder: Bit.Inputs.OCCT.circleInclusionEnum.none,
     * });
     * ```
     */
    constraintTanLinesFromTwoPtsToCircle(inputs: Inputs.OCCT.ConstraintTanLinesFromTwoPtsToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ConstraintTanLinesFromTwoPtsToCircleDto, inputs) as Resolved.OCCT.ConstraintTanLinesFromTwoPtsToCircleDto<TopoDS_Edge>;
        return this.och.edgesService.constraintTanLinesFromTwoPtsToCircle(resolved);
    }

    /**
     * Draws the two straight lines from a point that just touch a circle.
     *
     * `positionResult` keeps the solution on one side of the circle or both, and `circleRemainder`
     * adds the piece of the circle between the touching points. It is replaced by
     * `linesTangentToTwo`, which takes curves other than circles too.
     * @param inputs - The circle edge, the point, the tolerance and which solutions to keep
     * @returns The tangent lines, and the circle piece when asked for
     * @deprecated Use `linesTangentToTwo` with the point as a vertex (`shapes.vertex.vertexFromPoint`)
     * and a frame in the circle's plane; it gives no circle piece. It is removed in a future major version and works until then.
     * @group constraint
     * @shortname tan lines from pt to circle
     * @drawable true
     * @example
     * ```typescript
     * const tangents = await bitbybit.occt.shapes.edge.constraintTanLinesFromPtToCircle({
     *     circle,
     *     point: [20, 0, 0],
     *     tolerance: 1e-7,
     *     positionResult: Bit.Inputs.OCCT.positionResultEnum.all,
     *     circleRemainder: Bit.Inputs.OCCT.circleInclusionEnum.none,
     * });
     * ```
     */
    constraintTanLinesFromPtToCircle(inputs: Inputs.OCCT.ConstraintTanLinesFromPtToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ConstraintTanLinesFromPtToCircleDto, inputs) as Resolved.OCCT.ConstraintTanLinesFromPtToCircleDto<TopoDS_Edge>;
        return this.och.edgesService.constraintTanLinesFromPtToCircle(resolved);
    }

    /**
     * Draws the straight lines that just touch two circles at once, like a belt around two pulleys.
     *
     * `positionResult` keeps the lines on one side or all of them, and `circleRemainders` adds the
     * outside or inside pieces of the circles between the touching points, which completes the belt
     * shape. It is replaced by `linesTangentToTwo`, which takes curves other than circles too.
     * @param inputs - The two circle edges, the tolerance and which solutions and circle pieces to keep
     * @returns The tangent lines, and the circle pieces when asked for
     * @deprecated Use `linesTangentToTwo` with the two circles and a frame in their plane; it gives no
     * circle pieces. It is removed in a future major version and works until then.
     * @group constraint
     * @shortname tan lines on two circles
     * @drawable true
     * @example
     * ```typescript
     * const belt = await bitbybit.occt.shapes.edge.constraintTanLinesOnTwoCircles({
     *     circle1,
     *     circle2,
     *     tolerance: 1e-7,
     *     positionResult: Bit.Inputs.OCCT.positionResultEnum.all,
     *     circleRemainders: Bit.Inputs.OCCT.twoCircleInclusionEnum.outside,
     * });
     * ```
     */
    constraintTanLinesOnTwoCircles(inputs: Inputs.OCCT.ConstraintTanLinesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ConstraintTanLinesOnTwoCirclesDto, inputs) as Resolved.OCCT.ConstraintTanLinesOnTwoCirclesDto<TopoDS_Edge>;
        return this.och.edgesService.constraintTanLinesOnTwoCircles(resolved);
    }

    /**
     * Draws the circles of a given radius that just touch two circles at once.
     *
     * It is replaced by `circlesTangentToTwoWithRadius`, which takes curves other than circles too.
     * @param inputs - The two circle edges, the tolerance and the radius of the new circles
     * @returns The tangent circles
     * @deprecated Use `circlesTangentToTwoWithRadius` with the two circles and a frame in their plane.
     * It is removed in a future major version and works until then.
     * @group constraint
     * @shortname tan circles on two circles
     * @drawable true
     * @example
     * ```typescript
     * const circles = await bitbybit.occt.shapes.edge.constraintTanCirclesOnTwoCircles({ circle1, circle2, tolerance: 1e-7, radius: 3 });
     * ```
     */
    constraintTanCirclesOnTwoCircles(inputs: Inputs.OCCT.ConstraintTanCirclesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ConstraintTanCirclesOnTwoCirclesDto, inputs) as Resolved.OCCT.ConstraintTanCirclesOnTwoCirclesDto<TopoDS_Edge>;
        checkedWithin(resolved.radius, "radius", { above: 0 });
        return this.och.edgesService.constraintTanCirclesOnTwoCircles(resolved);
    }

    /**
     * Draws the circles of a given radius that pass through a point and just touch a circle.
     *
     * It is replaced by `circlesTangentToTwoWithRadius`, which takes a vertex and a curve other than a
     * circle too.
     * @param inputs - The circle edge, the point, the tolerance and the radius of the new circles
     * @returns The tangent circles
     * @deprecated Use `circlesTangentToTwoWithRadius` with the circle, the point as a vertex
     * (`shapes.vertex.vertexFromPoint`) and a frame in the circle's plane. It is removed in a future major version and works until then.
     * @group constraint
     * @shortname tan circles on circle and pnt
     * @drawable true
     * @example
     * ```typescript
     * const circles = await bitbybit.occt.shapes.edge.constraintTanCirclesOnCircleAndPnt({ circle, point: [15, 0, 0], tolerance: 1e-7, radius: 3 });
     * ```
     */
    constraintTanCirclesOnCircleAndPnt(inputs: Inputs.OCCT.ConstraintTanCirclesOnCircleAndPntDto<TopoDS_Edge>): TopoDS_Shape[] {
        const resolved = resolveDto(Inputs.OCCT.ConstraintTanCirclesOnCircleAndPntDto, inputs) as Resolved.OCCT.ConstraintTanCirclesOnCircleAndPntDto<TopoDS_Edge>;
        checkedWithin(resolved.radius, "radius", { above: 0 });
        return this.och.edgesService.constraintTanCirclesOnCircleAndPnt(resolved);
    }

    /**
     * Draws every circle that touches three edges, or passes through the vertices among them, in the
     * plane of a frame.
     *
     * Straight edges count as endless lines and arcs as whole circles unless `onArgumentsOnly` is
     * set; other curves are touched within their ends. A circle that is one of the edges is left out.
     * @param inputs - The three edges or vertices, the plane, the tolerance and whether the circles must touch the edges themselves
     * @returns One whole circle per solution
     * @group constraint
     * @shortname circles tangent to three
     * @drawable true
     * @example
     * ```typescript
     * const circles = await bitbybit.occt.shapes.edge.circlesTangentToThree({
     *     shapes: [sideA, sideB, sideC],
     *     frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     *     tolerance: 1e-7,
     *     onArgumentsOnly: true,
     * });
     * ```
     */
    circlesTangentToThree(inputs: Inputs.OCCT.CirclesTangentToThreeDto<TopoDS_Edge | TopoDS_Vertex>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.CirclesTangentToThreeDto, inputs) as Resolved.OCCT.CirclesTangentToThreeDto<TopoDS_Edge | TopoDS_Vertex>;
        const shapes = checkedShapeCount(checkedShapes(resolved.shapes), CIRCLE_TANGENCIES, "shapes", "edges or vertices");
        const frame = checkedFrame(resolved.frame, "frame");
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const onArgumentsOnly = checkedFlag(resolved.onArgumentsOnly, "onArgumentsOnly");
        return tangentEdges(this.occ.CirclesTangentToThree(numbersOfFrames([frame]), shapes, tolerance), onArgumentsOnly);
    }

    /**
     * Draws every circle of a given radius that touches two edges, or passes through the vertices
     * among them, in the plane of a frame.
     *
     * Straight edges count as endless lines and arcs as whole circles unless `onArgumentsOnly` is
     * set; other curves are touched within their ends. A circle that is one of the given edges is
     * left out.
     * @param inputs - The two edges or vertices, the plane, the radius, the tolerance and whether the circles must touch the edges themselves
     * @returns One whole circle per solution
     * @group constraint
     * @shortname circles tangent to two with radius
     * @drawable true
     * @example
     * ```typescript
     * const fillets = await bitbybit.occt.shapes.edge.circlesTangentToTwoWithRadius({
     *     shapes: [wall, floor],
     *     frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     *     radius: 2,
     *     tolerance: 1e-7,
     *     onArgumentsOnly: true,
     * });
     * ```
     */
    circlesTangentToTwoWithRadius(inputs: Inputs.OCCT.CirclesTangentToTwoWithRadiusDto<TopoDS_Edge | TopoDS_Vertex>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.CirclesTangentToTwoWithRadiusDto, inputs) as Resolved.OCCT.CirclesTangentToTwoWithRadiusDto<TopoDS_Edge | TopoDS_Vertex>;
        const shapes = checkedShapeCount(checkedShapes(resolved.shapes), 2, "shapes", "edges or vertices");
        const frame = checkedFrame(resolved.frame, "frame");
        const radius = checkedWithin(resolved.radius, "radius", { above: 0 });
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const onArgumentsOnly = checkedFlag(resolved.onArgumentsOnly, "onArgumentsOnly");
        return tangentEdges(this.occ.CirclesTangentToTwoWithRadius(numbersOfFrames([frame]), shapes, radius, tolerance), onArgumentsOnly);
    }

    /**
     * Draws every circle centered on an edge that touches two other edges, or passes through the
     * vertices among them, in the plane of a frame.
     *
     * Straight edges count as endless lines and arcs as whole circles, the edge of centers too,
     * unless `onArgumentsOnly` is set, which also keeps each center within `centerOn`. Other curves
     * are touched within their ends.
     * @param inputs - The two edges or vertices, the edge of centers, the plane, the tolerance and whether the circles must touch the edges themselves
     * @returns One whole circle per solution
     * @group constraint
     * @shortname circles tangent to two centered on
     * @drawable true
     * @example
     * ```typescript
     * const circles = await bitbybit.occt.shapes.edge.circlesTangentToTwoCenteredOn({
     *     shapes: [top, bottom],
     *     centerOn: axis,
     *     frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     *     tolerance: 1e-7,
     *     onArgumentsOnly: false,
     * });
     * ```
     */
    circlesTangentToTwoCenteredOn(inputs: Inputs.OCCT.CirclesTangentToTwoCenteredOnDto<TopoDS_Edge | TopoDS_Vertex>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.CirclesTangentToTwoCenteredOnDto, inputs) as Resolved.OCCT.CirclesTangentToTwoCenteredOnDto<TopoDS_Edge | TopoDS_Vertex>;
        const shapes = checkedShapeCount(checkedShapes(resolved.shapes), 2, "shapes", "edges or vertices");
        const centerOn = checkedShape(resolved.centerOn, "centerOn");
        const frame = checkedFrame(resolved.frame, "frame");
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const onArgumentsOnly = checkedFlag(resolved.onArgumentsOnly, "onArgumentsOnly");
        return tangentEdges(this.occ.CirclesTangentToTwoCenteredOn(numbersOfFrames([frame]), shapes, centerOn, tolerance), onArgumentsOnly);
    }

    /**
     * Draws every straight line that touches two curved edges, or touches one and passes through a
     * vertex, in the plane of a frame.
     *
     * Each line runs from the first shape to the second, like a belt between two wheels. Arcs count
     * as whole circles unless `onArgumentsOnly` is set; straight edges and two vertices are refused.
     * @param inputs - The two shapes, the plane, the angular tolerance and whether the lines must touch the edges themselves
     * @returns One line per solution, from contact to contact
     * @group constraint
     * @shortname lines tangent to two
     * @drawable true
     * @example
     * ```typescript
     * const belt = await bitbybit.occt.shapes.edge.linesTangentToTwo({
     *     shapes: [wheelA, wheelB],
     *     frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     *     angularTolerance: 1e-6,
     *     onArgumentsOnly: false,
     * });
     * ```
     */
    linesTangentToTwo(inputs: Inputs.OCCT.LinesTangentToTwoDto<TopoDS_Edge | TopoDS_Vertex>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.LinesTangentToTwoDto, inputs) as Resolved.OCCT.LinesTangentToTwoDto<TopoDS_Edge | TopoDS_Vertex>;
        const shapes = checkedShapeCount(checkedShapes(resolved.shapes), 2, "shapes", "edges, or an edge and a vertex");
        const frame = checkedFrame(resolved.frame, "frame");
        const angularTolerance = checkedWithin(resolved.angularTolerance, "angularTolerance", { above: 0 });
        const onArgumentsOnly = checkedFlag(resolved.onArgumentsOnly, "onArgumentsOnly");
        return tangentEdges(this.occ.LinesTangentToTwo(numbersOfFrames([frame]), shapes, angularTolerance), onArgumentsOnly);
    }

    /**
     * Draws every straight line that touches a curved edge at an angle to a straight reference edge,
     * in the plane of a frame.
     *
     * The angle, in degrees, turns counterclockwise about the frame's normal. Each line runs from its
     * touch to the reference's line; a parallel one is centered on its touch, as long as the
     * reference.
     * @param inputs - The curve, the reference, the plane, the angle in degrees, the tolerance and whether the lines must touch the edges themselves
     * @returns One line per solution, from the touch to the reference
     * @group constraint
     * @shortname lines tangent at angle
     * @drawable true
     * @example
     * ```typescript
     * const tangents = await bitbybit.occt.shapes.edge.linesTangentAtAngle({
     *     shape: arc,
     *     reference: baseLine,
     *     frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     *     angle: 30,
     *     angularTolerance: 1e-6,
     *     onArgumentsOnly: false,
     * });
     * ```
     */
    linesTangentAtAngle(inputs: Inputs.OCCT.LinesTangentAtAngleDto<TopoDS_Edge>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.LinesTangentAtAngleDto, inputs) as Resolved.OCCT.LinesTangentAtAngleDto<TopoDS_Edge>;
        const curve = checkedShape(resolved.shape);
        const reference = checkedShape(resolved.reference, "reference");
        const frame = checkedFrame(resolved.frame, "frame");
        const angle = checkedNumber(resolved.angle, "angle");
        const angularTolerance = checkedWithin(resolved.angularTolerance, "angularTolerance", { above: 0 });
        const onArgumentsOnly = checkedFlag(resolved.onArgumentsOnly, "onArgumentsOnly");
        return tangentEdges(this.occ.LinesTangentAtAngle(numbersOfFrames([frame]), curve, reference, this.och.base.math.degToRad({ number: angle }), angularTolerance), onArgumentsOnly);
    }

    /**
     * Tells whether an edge is a straight line.
     * @param inputs - The edge
     * @returns True when the edge is straight
     * @group is
     * @shortname is edge linear
     * @drawable false
     * @example
     * ```typescript
     * const straight = await bitbybit.occt.shapes.edge.isEdgeLinear({ shape: edge });
     * ```
     */
    isEdgeLinear(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): boolean {
        return this.och.edgesService.isEdgeLinear(inputs);
    }

    /**
     * Tells whether an edge lies on a circle, whether a full circle or an arc.
     * @param inputs - The edge
     * @returns True when the edge is circular
     * @group is
     * @shortname is edge circular
     * @drawable false
     * @example
     * ```typescript
     * const round = await bitbybit.occt.shapes.edge.isEdgeCircular({ shape: edge });
     * ```
     */
    isEdgeCircular(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): boolean {
        return this.och.edgesService.isEdgeCircular(inputs);
    }

    /**
     * Makes a closed, smooth B-spline edge that passes through the given points and joins back to
     * the first with the same smoothness everywhere, so a loop has no visible seam.
     *
     * Only the points are used; the other interpolation options are ignored. An empty or degenerate
     * point list throws an error.
     * @param inputs - The points the loop passes through
     * @returns The closed B-spline edge
     */
    createSymmetricPeriodicBSplineEdge(inputs: Inputs.OCCT.InterpolationDto): TopoDS_Edge {
        const resolved = resolveDto(Inputs.OCCT.InterpolationDto, inputs) as Resolved.OCCT.InterpolationDto;
        return this.och.edgesService.createSymmetricPeriodicBSplineEdge(resolved);
    }
}
