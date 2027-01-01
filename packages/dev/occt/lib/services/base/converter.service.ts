import type { BitbybitOcctModule, TopoDS_Compound, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Shell, TopoDS_Solid, TopoDS_Vertex, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import { checkedShapes } from "./input-checks";
import { released } from "./release";

const CURVE_TOLERANCE = 1e-7;
const MOST_CURVE_DEGREE = 14;

export class ConverterService {

    constructor(
        private readonly occ: BitbybitOcctModule,
    ) { }

    getActualTypeOfShape(shape: TopoDS_Shape): TopoDS_Edge | TopoDS_Wire | TopoDS_Vertex | TopoDS_Solid | TopoDS_Shell | TopoDS_Face | TopoDS_Compound {
        if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.EDGE) {
            return this.occ.CastToEdge(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.WIRE) {
            return this.occ.CastToWire(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.VERTEX) {
            return this.occ.CastToVertex(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.SOLID) {
            return this.occ.CastToSolid(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.SHELL) {
            return this.occ.CastToShell(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.FACE) {
            return this.occ.CastToFace(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.COMPSOLID) {
            return this.occ.CastToCompSolid(shape);
        } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.COMPOUND) {
            return this.occ.CastToCompound(shape);
        } else {
            return shape;
        }
    }

    castAndRelease(made: TopoDS_Shape): TopoDS_Edge | TopoDS_Wire | TopoDS_Vertex | TopoDS_Solid | TopoDS_Shell | TopoDS_Face | TopoDS_Compound {
        const actual = this.getActualTypeOfShape(made);
        if (actual !== made) {
            made.delete();
        }
        return actual;
    }

    combineEdgesAndWiresIntoAWire(inputs: Inputs.OCCT.ShapesDto<TopoDS_Edge | TopoDS_Wire>): TopoDS_Wire {
        checkedShapes(inputs.shapes);
        if (inputs.shapes === undefined) {
            throw (Error(("Shapes are not defined")));
        }
        const makeWire = new this.occ.BRepBuilderAPI_MakeWire();
        inputs.shapes.forEach((shape: TopoDS_Shape) => {
            if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.EDGE) {
                makeWire.AddEdge(shape);
            } else if (shape.ShapeType() === this.occ.TopAbs_ShapeEnum.WIRE) {
                makeWire.AddWire(shape);
            }
        });
        if (makeWire.IsDone()) {
            const wire = makeWire.Wire();
            makeWire.delete();
            return this.withCurvesIn3d(wire);
        } else {
            makeWire.delete();
            throw new Error("Wire could not be constructed");
        }
    }

    private withCurvesIn3d(wire: TopoDS_Wire): TopoDS_Wire {
        if (!this.hasEdgeWithoutCurveIn3d(wire)) {
            return wire;
        }
        const copied = released([wire], () => this.occ.ReadBREPFromBytes(this.occ.WriteBREPToBytes(wire, false)));
        return released([copied], () => {
            this.occ.BRepLib_BuildCurves3d_Full(copied, CURVE_TOLERANCE, this.occ.GeomAbs_Shape.C1, MOST_CURVE_DEGREE, 0);
            return this.occ.CastToWire(copied);
        });
    }

    private hasEdgeWithoutCurveIn3d(wire: TopoDS_Wire): boolean {
        const edges = this.occ.EdgesOf(wire, true);
        return released(edges, () => edges.some(edge => {
            if (this.occ.BRep_Tool_Degenerated(edge)) {
                return false;
            }
            const curve = this.occ.GetEdgeCurve(edge);
            return released([curve], () => curve.IsNull());
        }));
    }

    vertexToPoint(inputs: Inputs.OCCT.ShapeDto<TopoDS_Vertex>): Inputs.Base.Point3 {
        const pt = this.occ.BRep_Tool_Pnt(inputs.shape);
        const res = [pt.X(), pt.Y(), pt.Z()] as Inputs.Base.Point3;
        pt.delete();
        return res;
    }

    makeCompound(inputs: Inputs.OCCT.CompoundShapesDto<TopoDS_Shape>): TopoDS_Compound {
        checkedShapes(inputs.shapes);
        const builder = new this.occ.BRep_Builder();
        const resCompound = this.occ.BRep_Builder_MakeCompound(builder);
        inputs.shapes.forEach(shape => builder.Add(resCompound, shape));
        builder.delete();
        return resCompound;
    }

    makeCompoundIfNeeded(shapes: TopoDS_Shape[], returnCompound: boolean): TopoDS_Compound | TopoDS_Shape[] {
        if (returnCompound) {
            const compound = this.makeCompound({ shapes });
            shapes.forEach(w => w.delete());
            return compound;
        } else {
            return shapes;
        }
    }
}
