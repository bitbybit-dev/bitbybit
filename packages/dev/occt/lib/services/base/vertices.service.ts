import type { BitbybitOcctModule, TopoDS_Compound, TopoDS_Shape, TopoDS_Vertex } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type { ConverterService } from "./converter.service";
import type { EntitiesService } from "./entities.service";
import type { ShapeGettersService } from "./shape-getters";
import type * as Resolved from "../../api/resolved-inputs";
import { checkedPoints } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShapes } from "./input-checks";
import { pointAt, XYZ } from "./kernel-arrays";
import { released, releasedOnError } from "./release";

const CROSSING_RECORD = 1 + XYZ;

export class VerticesService {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly entitiesService: EntitiesService,
        private readonly converterService: ConverterService,
        private readonly shapeGettersService: ShapeGettersService,
    ) { }


    vertexFromXYZ(inputs: Resolved.OCCT.XYZDto): TopoDS_Vertex {
        return this.entitiesService.makeVertex([inputs.x, inputs.y, inputs.z]);
    }

    vertexFromPoint(inputs: Resolved.OCCT.PointDto): TopoDS_Vertex {
        return this.entitiesService.makeVertex(inputs.point);
    }

    verticesFromPoints(inputs: Inputs.OCCT.PointsDto): TopoDS_Vertex[] {
        const points = checkedPoints(inputs.points, "points");
        const vertices: TopoDS_Vertex[] = [];
        return releasedOnError(vertices, () => {
            points.forEach(point => vertices.push(this.vertexFromPoint({ point })));
            return vertices;
        });
    }

    verticesCompoundFromPoints(inputs: Inputs.OCCT.PointsDto): TopoDS_Compound {
        const vertexes = this.verticesFromPoints(inputs);
        return released(vertexes, () => this.converterService.makeCompound({ shapes: vertexes }));
    }

    getVertices(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): TopoDS_Vertex[] {
        return this.shapeGettersService.getVertices(inputs);
    }

    getVerticesAsPoints(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): Inputs.Base.Point3[] {
        const vertices = this.shapeGettersService.getVertices(inputs);
        try {
            return this.verticesToPoints({ shapes: vertices });
        } finally {
            vertices.filter(vertex => vertex !== inputs.shape).forEach(vertex => vertex.delete());
        }
    }

    verticesToPoints(inputs: Inputs.OCCT.ShapesDto<TopoDS_Vertex>): Inputs.Base.Point3[] {
        checkedShapes(inputs.shapes);
        return inputs.shapes.map(v => {
            const pt = this.occ.BRep_Tool_Pnt(v);
            const res = [pt.X(), pt.Y(), pt.Z()] as Inputs.Base.Point3;
            pt.delete();
            return res;
        });
    }

    pointsToVertices(inputs: Inputs.OCCT.ShapesDto<TopoDS_Vertex>): Inputs.Base.Point3[] {
        checkedShapes(inputs.shapes);
        return inputs.shapes.map(v => {
            const pt = this.occ.BRep_Tool_Pnt(v);
            const res = [pt.X(), pt.Y(), pt.Z()] as Inputs.Base.Point3;
            pt.delete();
            return res;
        });
    }

    vertexToPoint(inputs: Inputs.OCCT.ShapeDto<TopoDS_Vertex>): Inputs.Base.Point3 {
        return this.converterService.vertexToPoint(inputs);
    }

    projectPoints(inputs: Resolved.OCCT.ProjectPointsOnShapeDto<TopoDS_Shape>): Inputs.Base.Point3[] {
        const starts = new this.occ.VectorDouble();
        inputs.points.forEach(point => {
            starts.push_back(point[0]);
            starts.push_back(point[1]);
            starts.push_back(point[2]);
        });
        const [dx, dy, dz] = inputs.direction;
        const found = this.occ.ShapeCrossingsAlong(inputs.shape, starts, dx, dy, dz);
        starts.delete();
        const values = [...found];
        found.delete();
        const crossings: Inputs.Base.Point3[][] = inputs.points.map(() => []);
        for (let i = 0; i < values.length; i += CROSSING_RECORD) {
            crossings[values[i]!]!.push(pointAt(values, i + 1));
        }
        return crossings.flatMap(hits => this.keptCrossings(hits, inputs.projectionType));
    }

    private keptCrossings(hits: Inputs.Base.Point3[], kept: Inputs.OCCT.pointProjectionTypeEnum): Inputs.Base.Point3[] {
        if (hits.length === 0) {
            return [];
        }
        const nearest = hits[0]!;
        const furthest = hits[hits.length - 1]!;
        switch (kept) {
            case Inputs.OCCT.pointProjectionTypeEnum.closest:
                return [nearest];
            case Inputs.OCCT.pointProjectionTypeEnum.furthest:
                return [furthest];
            case Inputs.OCCT.pointProjectionTypeEnum.closestAndFurthest:
                return [nearest, furthest];
            case Inputs.OCCT.pointProjectionTypeEnum.all:
                return hits;
            default:
                return [];
        }
    }

}
