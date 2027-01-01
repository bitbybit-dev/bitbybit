import type { Geom2d_Curve, Geom_Surface, BitbybitOcctModule, Handle_Geom2d_Curve, Handle_Geom_Curve, TopoDS_Edge, TopoDS_Shape, TopoDS_Wire, gp_Circ, gp_Circ2d } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { ConverterService } from "./converter.service";
import type { EntitiesService } from "./entities.service";
import type { ShapeGettersService } from "./shape-getters";
import type { EnumService } from "./enum.service";
import type { GeomService } from "./geom.service";
import type { TransformsService } from "./transforms.service";
import type * as Resolved from "../../api/resolved-inputs";
import { checkedDirection, checkedPoints } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape, checkedShapes } from "./input-checks";
import { kernelObjects, madeFromEach, released, releasedOnError } from "./release";
import { readKernelException } from "../../kernel-exception";
import { withKernelErrorsRead, withKernelRefusals } from "./kernel-refusals";
import type { UVBounds } from "./surface-analysis";
import { tangentCirclesOnTwoCircles, tangentCirclesThroughPoint, tangentLinesFromPoint, tangentLinesFromTwoPoints, tangentLinesOnTwoCircles } from "./tangent-constraints";
import type { TangentServices } from "./tangent-constraints-types";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";

const SAME_POINT_TOLERANCE = 1e-7;
const FEWEST_POINTS_OF_A_CLOSED_SPLINE = 3;
const NOT_A_CIRCLE = /^(?:std::bad_variant_access|Standard_NoSuchObject)\b/;

export class EdgesService {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly shapeGettersService: ShapeGettersService,
        private readonly entitiesService: EntitiesService,
        private readonly converterService: ConverterService,
        private readonly enumService: EnumService,
        private readonly geomService: GeomService,
        private readonly transformsService: TransformsService,
        private readonly base: BaseBitByBit
    ) { }

    getCornerPointsOfEdgesForShape(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): Inputs.Base.Point3[] {
        const edges = this.shapeGettersService.getEdges(inputs);
        let points: Inputs.Base.Point3[] = [];
        edges.forEach((edge) => {
            const crvHandle = this.occ.GetEdgeCurve(edge);
            try {
                if (crvHandle && !crvHandle.IsNull()) {
                    const edgeParams = this.occ.BRep_Tool_GetEdgeParameters(edge);
                    if (edgeParams.IsValid) {
                        const pt1g = this.pointOnCurve(crvHandle, edgeParams.First);
                        const pt2g = this.pointOnCurve(crvHandle, edgeParams.Last);
                        points.push(pt1g);
                        points.push(pt2g);
                    }
                }
            } catch (ex) {
                console.log(readKernelException(this.occ, ex));
            } finally {
                crvHandle?.delete();
                if (edge !== inputs.shape) {
                    edge.delete();
                }
            }
        });
        if (points.length > 0) {
            points = this.base.vector.removeAllDuplicateVectors({ vectors: points }) as Inputs.Base.Point3[];
        }
        return points;
    }

    private pointOnCurve(curve: Handle_Geom_Curve, param: number): Inputs.Base.Point3 {
        const point = curve.Value(param);
        return released([point], () => [point.X(), point.Y(), point.Z()]);
    }

    getCircularEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        return this.edgesAlongWireThat(inputs, edge => this.isEdgeCircular({ shape: edge }));
    }

    getLinearEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        return this.edgesAlongWireThat(inputs, edge => this.isEdgeLinear({ shape: edge }));
    }

    private edgesAlongWireThat(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>, keep: (edge: TopoDS_Edge) => boolean): TopoDS_Edge[] {
        const edges = this.getEdgesAlongWire(inputs);
        const made = edges.filter(edge => edge !== inputs.shape);
        const kept = releasedOnError(made, () => edges.filter(keep));
        made.filter(edge => !kept.includes(edge)).forEach(edge => edge.delete());
        return kept;
    }

    getEdgesAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Edge[] {
        checkedShape(inputs.shape);
        if (this.enumService.getShapeTypeEnum(inputs.shape) === Inputs.OCCT.shapeTypeEnum.edge) {
            return [inputs.shape];
        }
        const edges = this.occ.EdgesAlongWire(inputs.shape);
        if (edges.length === 0) {
            throw new Error("Wire could not be constructed");
        }
        return edges;
    }

    fixEdgeOrientationsAlongWire(inputs: Inputs.OCCT.ShapeDto<TopoDS_Wire>): TopoDS_Wire {
        const edges = this.occ.EdgesAlongWire(inputs.shape);
        try {
            return this.converterService.combineEdgesAndWiresIntoAWire({ shapes: edges });
        } finally {
            edges.forEach(edge => edge.delete());
        }
    }

    arcThroughThreePoints(inputs: Resolved.OCCT.ArcEdgeThreePointsDto): TopoDS_Edge {
        const points = madeFromEach([inputs.start, inputs.middle, inputs.end], point => this.entitiesService.gpPnt(point));
        const arc = released(points, () => withKernelErrorsRead(this.occ, () => this.occ.MakeArcThrough3Points(points[0]!, points[1]!, points[2]!)));
        if (arc.IsNull()) {
            arc.delete();
            throw new InputError("`start`, `middle` and `end` lie on one line, or two of them are the same point, so no arc passes through all three.", "middle");
        }
        return arc;
    }

    arcThroughTwoPointsAndTangent(inputs: Resolved.OCCT.ArcEdgeTwoPointsTangentDto): TopoDS_Edge {
        const tangent = checkedDirection(inputs.tangentVec, "tangentVec");
        if (distance3(inputs.start, inputs.end) <= SAME_POINT_TOLERANCE) {
            throw new InputError("`start` and `end` are the same point, so there is no arc between them.", "end");
        }
        const gpPnt1 = this.entitiesService.gpPnt(inputs.start);
        const gpVec = this.entitiesService.gpVec(tangent);
        const gpPnt2 = this.entitiesService.gpPnt(inputs.end);
        const arc = released([gpPnt1, gpVec, gpPnt2], () => withKernelErrorsRead(this.occ, () => this.occ.MakeArcWithTangent(gpPnt1, gpVec, gpPnt2)));
        if (arc.IsNull() || !Number.isFinite(releasedOnError([arc], () => this.geomService.lengthsAndCentres([arc])[0]!.mass))) {
            arc.delete();
            throw new InputError("`tangentVec` runs along the line from `start` to `end`, so no arc leaves `start` that way and reaches `end`.", "tangentVec");
        }
        return arc;
    }

    arcFromCircleAndTwoAngles(inputs: Resolved.OCCT.ArcEdgeCircleTwoAnglesDto<TopoDS_Edge>): TopoDS_Edge {
        const circle = this.getGpCircleFromEdge({ shape: inputs.circle }, "circle");
        const radAlpha1 = this.base.math.degToRad({ number: inputs.alphaAngle1 });
        const radAlpha2 = this.base.math.degToRad({ number: inputs.alphaAngle2 });
        return released([circle], () => withKernelErrorsRead(this.occ, () => this.occ.MakeArcOnCircleByAngles(circle, radAlpha1, radAlpha2, inputs.sense)));
    }

    arcFromCirclePointAndAngle(inputs: Resolved.OCCT.ArcEdgeCirclePointAngleDto<TopoDS_Edge>): TopoDS_Edge {
        const circle = this.getGpCircleFromEdge({ shape: inputs.circle }, "circle");
        const radAlpha = this.base.math.degToRad({ number: inputs.alphaAngle });
        const point = releasedOnError([circle], () => this.entitiesService.gpPnt(inputs.point));
        return released([circle, point], () => withKernelErrorsRead(this.occ, () => this.occ.MakeArcOnCircleByAngle(circle, point, radAlpha, inputs.sense)));
    }

    lineEdge(inputs: Resolved.OCCT.LineDto): TopoDS_Edge {
        const gpPnt1 = this.entitiesService.gpPnt(inputs.start);
        const gpPnt2 = this.entitiesService.gpPnt(inputs.end);
        try {
            return withKernelErrorsRead(this.occ, () => this.occ.MakeLineEdgeBetweenPoints(gpPnt1, gpPnt2));
        } finally {
            gpPnt1.delete();
            gpPnt2.delete();
        }
    }

    getEdgeLength(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): number {
        return this.occ.GetEdgeLength(inputs.shape);
    }

    getEdgeLengthsOfShape(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): number[] {
        const edgesOnShape = this.shapeGettersService.getEdges({ shape: inputs.shape });
        const lengths = this.geomService.lengthsAndCentres(edgesOnShape).map(properties => properties.mass);
        if (edgesOnShape[0] !== inputs.shape) {
            edgesOnShape.forEach(edge => edge.delete());
        }
        return lengths;
    }

    getEdgesLengths(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): number[] {
        checkedShapes(inputs.shapes);
        if (inputs.shapes === undefined) {
            throw (Error(("Shapes are not defined")));
        }
        return this.geomService.lengthsAndCentres(inputs.shapes).map(properties => properties.mass);
    }

    getEdgesCentersOfMass(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge>): Base.Point3[] {
        checkedShapes(inputs.shapes);
        if (inputs.shapes === undefined) {
            throw (Error(("Shapes are not defined")));
        }
        return this.geomService.lengthsAndCentres(inputs.shapes).map(properties => properties.centre);
    }

    edgesToPoints(inputs: Resolved.OCCT.EdgesToPointsDto<TopoDS_Shape>): Inputs.Base.Point3[][] {
        const shapeType = this.enumService.getShapeTypeEnum(inputs.shape);
        let edges: TopoDS_Shape[];
        if (shapeType === Inputs.OCCT.shapeTypeEnum.edge) {
            edges = [inputs.shape];
        } else if (shapeType === Inputs.OCCT.shapeTypeEnum.wire) {
            edges = this.getEdgesAlongWire({ shape: inputs.shape });
        } else {
            edges = this.shapeGettersService.getEdges({ shape: inputs.shape });
        }
        try {
            return edges.map(edge => this.edgeToPoints({ ...inputs, shape: edge }));
        } finally {
            edges.filter(edge => edge !== inputs.shape).forEach(edge => edge.delete());
        }
    }

    startPointOnEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Base.Point3 {
        return this.pointOnEdgeAt(inputs.shape, 0);
    }

    endPointOnEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): Base.Point3 {
        return this.pointOnEdgeAt(inputs.shape, 1);
    }

    private pointOnEdgeAt(shape: TopoDS_Edge, param: number): Base.Point3 {
        if (shape.ShapeType() !== this.occ.TopAbs_ShapeEnum.EDGE) {
            return this.pointAlong(shape, param);
        }
        const edge = this.occ.CastToEdge(shape);
        return released([edge], () => this.occ.BRep_Tool_Degenerated(edge) ? this.pointOfDegenerateEdge(edge) : this.pointAlong(edge, param));
    }

    private pointAlong(shape: TopoDS_Edge | TopoDS_Wire, param: number): Base.Point3 {
        const wire = this.converterService.combineEdgesAndWiresIntoAWire({ shapes: [shape] });
        return released([wire], () => {
            const curve = new this.occ.BRepAdaptor_CompCurve(wire, false);
            return released([curve], () => this.geomService.pointOnCurveAtParam({ shape: curve, param }));
        });
    }

    isDegenerateEdge(shape: TopoDS_Shape): boolean {
        if (shape.ShapeType() !== this.occ.TopAbs_ShapeEnum.EDGE) {
            return false;
        }
        const edge = this.occ.CastToEdge(shape);
        return released([edge], () => this.occ.BRep_Tool_Degenerated(edge));
    }

    private pointOfDegenerateEdge(edge: TopoDS_Edge): Base.Point3 {
        const vertices = this.shapeGettersService.getVertices({ shape: edge });
        return released(vertices, () => this.converterService.vertexToPoint({ shape: vertices[0]! }));
    }

    edgeToPoints(inputs: Resolved.OCCT.EdgesToPointsDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        const edgePoints: Base.Point3[] = [];
        const aLocation = new this.occ.TopLoc_Location();
        const adaptorCurve = new this.occ.BRepAdaptor_Curve(inputs.shape);
        const tangDef = new this.occ.GCPnts_TangentialDeflection(
            adaptorCurve,
            inputs.angularDeflection,
            inputs.curvatureDeflection,
            inputs.minimumOfPoints,
            inputs.uTolerance,
            inputs.minimumLength
        );
        const nrPoints = tangDef.NbPoints();
        const tangDefValues = [];
        for (let j = 0; j < nrPoints; j++) {
            const tangDefVal = tangDef.Value(j + 1);
            edgePoints.push([
                tangDefVal.X(),
                tangDefVal.Y(),
                tangDefVal.Z()
            ] as Base.Point3);
            tangDefValues.push(tangDefVal);
        }
        tangDefValues.forEach(v => v.delete());
        aLocation.delete();
        adaptorCurve.delete();
        tangDef.delete();
        
        if (edgePoints.length > 1) {
            const edgeStart = this.startPointOnEdge({ shape: inputs.shape });
            const tessStart = edgePoints[0]!;
            const tessEnd = edgePoints[edgePoints.length - 1]!;
            
            const distStartToStart = this.base.point.distance({ startPoint: tessStart, endPoint: edgeStart });
            const distEndToStart = this.base.point.distance({ startPoint: tessEnd, endPoint: edgeStart });
            
            if (distEndToStart < distStartToStart) {
                edgePoints.reverse();
            }
        }
        
        return edgePoints;
    }

    makeEdgeFromGeom2dCurveAndSurfaceBounded(inputs: Inputs.OCCT.CurveAndSurfaceDto<Geom2d_Curve, Geom_Surface>, umin: number, umax: number): TopoDS_Edge {
        return this.occ.MakeEdgeFromGeom2dCurveAndSurfaceBounded(inputs.curve as Handle_Geom2d_Curve, inputs.surface, umin, umax);
    }

    makeEdgeFromGeom2dCurveAndSurface(inputs: Inputs.OCCT.CurveAndSurfaceDto<Geom2d_Curve, Geom_Surface>): TopoDS_Edge {
        return this.occ.MakeEdgeFromGeom2dCurveAndSurface(inputs.curve as Handle_Geom2d_Curve, inputs.surface);
    }

    constraintTanLinesFromTwoPtsToCircle(inputs: Resolved.OCCT.ConstraintTanLinesFromTwoPtsToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
        return tangentLinesFromTwoPoints(this.tangentServices(), inputs);
    }

    constraintTanLinesFromPtToCircle(inputs: Resolved.OCCT.ConstraintTanLinesFromPtToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
        return tangentLinesFromPoint(this.tangentServices(), inputs);
    }

    constraintTanLinesOnTwoCircles(inputs: Resolved.OCCT.ConstraintTanLinesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
        return tangentLinesOnTwoCircles(this.tangentServices(), inputs);
    }

    constraintTanCirclesOnCircleAndPnt(inputs: Resolved.OCCT.ConstraintTanCirclesOnCircleAndPntDto<TopoDS_Edge>): TopoDS_Shape[] {
        return tangentCirclesThroughPoint(this.tangentServices(), inputs);
    }

    constraintTanCirclesOnTwoCircles(inputs: Resolved.OCCT.ConstraintTanCirclesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
        return tangentCirclesOnTwoCircles(this.tangentServices(), inputs);
    }

    private tangentServices(): TangentServices {
        return { occ: this.occ, enumService: this.enumService, entitiesService: this.entitiesService, converterService: this.converterService, transformsService: this.transformsService, edgesService: this };
    }

    divideEdgeByParamsToPoints(inputs: Resolved.OCCT.DivideDto<TopoDS_Edge>): Inputs.Base.Point3[] {
        return this.geomService.pointsAtNormalizedParameters(inputs.shape, this.geomService.divisions(inputs, 1));
    }

    divideEdgeByEqualDistanceToPoints(inputs: Resolved.OCCT.DivideDto<TopoDS_Edge>): Base.Point3[] {
        const length = this.geomService.lengthsAndCentres([inputs.shape])[0]!.mass;
        return this.geomService.pointsAtLengths(inputs.shape, this.geomService.divisions(inputs, length));
    }

    pointOnEdgeAtParam(inputs: Resolved.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>): Base.Point3 {
        const edge = inputs.shape;
        if (this.isDegenerateEdge(edge)) {
            return this.pointOfDegenerateEdge(edge);
        }
        const { uMin, uMax } = this.getEdgeBounds(edge);
        const param = this.base.math.remap({ number: inputs.param, fromLow: 0, fromHigh: 1, toLow: uMin, toHigh: uMax });
        const result = this.occ.EvaluateEdgeCurve(edge, param);
        if (!result.IsValid) {
            result.delete();
            throw new Error("Point on edge could not be evaluated");
        }
        const point = result.Point;
        const pt: Base.Point3 = [point.X(), point.Y(), point.Z()];
        point.delete();
        result.delete();
        return pt;
    }

    arcFromCircleAndTwoPoints(inputs: Resolved.OCCT.ArcEdgeCircleTwoPointsDto<TopoDS_Edge>): TopoDS_Edge {
        const circle = this.getGpCircleFromEdge({ shape: inputs.circle }, "circle");
        const gpPnt1 = this.entitiesService.gpPnt(inputs.start);
        const gpPnt2 = this.entitiesService.gpPnt(inputs.end);
        try {
            return withKernelErrorsRead(this.occ, () => this.occ.MakeArcOnCircle(circle, gpPnt1, gpPnt2, inputs.sense));
        } finally {
            circle.delete();
            gpPnt1.delete();
            gpPnt2.delete();
        }
    }


    getCircularEdgePlaneDirection(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>, property = "shape"): Inputs.Base.Vector3 {
        const circle = this.getGpCircleFromEdge(inputs, property);
        const axis = circle.Position();
        const dir = axis.Direction();
        const result = [dir.X(), dir.Y(), dir.Z()] as Inputs.Base.Vector3;
        dir.delete();
        axis.delete();
        circle.delete();
        return result;
    }

    getCircularEdgeCenterPoint(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>, property = "shape"): Inputs.Base.Point3 {
        const circle = this.getGpCircleFromEdge(inputs, property);
        const location = circle.Location();
        const result = [location.X(), location.Y(), location.Z()] as Inputs.Base.Point3;
        location.delete();
        circle.delete();
        return result;
    }

    getCircularEdgeRadius(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): number {
        const circle = this.getGpCircleFromEdge(inputs);
        const radius = circle.Radius();
        circle.delete();
        return radius;
    }

    private getGpCircleFromEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>, property = "shape"): gp_Circ {
        return withKernelRefusals(this.occ, () => {
            const curve = new this.occ.BRepAdaptor_Curve(inputs.shape);
            return released([curve], () => curve.Circle());
        }, message => NOT_A_CIRCLE.test(message) ? new InputError("Edge is not a circular edge.", property) : undefined);
    }

    getGpCircle2dFromEdge(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>, property = "shape"): gp_Circ2d {
        const { own, releaseAll } = kernelObjects();
        try {
            const circle = own(this.getGpCircleFromEdge(inputs, property));
            const location = own(circle.Location());
            const ax2d = own(this.entitiesService.gpAx2d([location.X(), location.Y()], [1, 0]));
            return new this.occ.gp_Circ2d(ax2d, circle.Radius());
        } finally {
            releaseAll();
        }
    }


    tangentOnEdgeAtParam(inputs: Resolved.OCCT.DataOnGeometryAtParamDto<TopoDS_Edge>): Base.Vector3 {
        const edge = inputs.shape;
        const result = this.occ.GetDerivativesOnEdgeAtParam(edge, inputs.param);
        if (result && result.isValid) {
            return [result.d1x, result.d1y, result.d1z];
        }
        throw new Error("Could not get tangent on edge at param");
    }

    pointOnEdgeAtLength(inputs: Resolved.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>): Base.Point3 {
        return this.geomService.pointsAtLengths(inputs.shape, [inputs.length])[0]!;
    }

    tangentOnEdgeAtLength(inputs: Resolved.OCCT.DataOnGeometryAtLengthDto<TopoDS_Edge>): Base.Point3 {
        const { own, releaseAll } = kernelObjects();
        try {
            return withKernelErrorsRead(this.occ, () => {
                const edge = own(this.occ.CastToEdge(inputs.shape));
                if (this.occ.BRep_Tool_Degenerated(edge)) {
                    throw new InputError("`shape` is a degenerate edge, a point with no curve such as the pole of a ball, so there is no length to measure along it.", "shape");
                }
                const wire = own(this.converterService.combineEdgesAndWiresIntoAWire({ shapes: [edge] }));
                const curve = own(new this.occ.BRepAdaptor_CompCurve(wire, false));
                return this.geomService.tangentOnCurveAtLengthCompCurve({ ...inputs, shape: curve });
            });
        } finally {
            releaseAll();
        }
    }

    getEdgeBounds(edge: TopoDS_Edge): Pick<UVBounds, "uMin" | "uMax"> {
        const result = this.occ.BRep_Tool_GetEdgeParameters(edge);
        if (result.IsValid) {
            return { uMin: result.First, uMax: result.Last };
        }
        return { uMin: 0, uMax: 0 };
    }


    isEdgeCircular(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): boolean {
        return this.occ.IsEdgeCircular(inputs.shape);
    }

    isEdgeLinear(inputs: Inputs.OCCT.ShapeDto<TopoDS_Edge>): boolean {
        return this.occ.IsEdgeLinear(inputs.shape);
    }

    /**
     * Create symmetric periodic (closed) BSpline edge through points
     * Uses chord-based tangent constraints to ensure the curve is symmetrical
     * (e.g., 4 points of a square will produce a perfectly symmetric curve like Rhino)
     * @param inputs Points to interpolate
     * @returns Symmetric periodic BSpline edge
     */
    createSymmetricPeriodicBSplineEdge(inputs: Resolved.OCCT.InterpolationDto): TopoDS_Edge {
        const points = checkedPoints(inputs.points, "points");
        if (points.length < FEWEST_POINTS_OF_A_CLOSED_SPLINE) {
            throw new InputError(`A closed spline through points needs at least three of them, and \`points\` has ${points.length}.`, "points");
        }
        const coords = new this.occ.VectorDouble();
        const edge = released([coords], () => {
            inputs.points.forEach(pt => {
                coords.push_back(pt[0]);
                coords.push_back(pt[1]);
                coords.push_back(pt[2]);
            });
            return withKernelErrorsRead(this.occ, () => this.occ.MakeSymmetricPeriodicBSplineEdge(coords));
        });
        if (edge.IsNull()) {
            edge.delete();
            throw new Error("Failed to create the symmetric periodic BSpline edge");
        }
        return edge;
    }

}
