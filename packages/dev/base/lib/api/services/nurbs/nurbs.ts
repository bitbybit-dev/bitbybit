import { NurbsCurves } from "./curve";
import { NurbsSurfaces } from "./surface";

/**
 * NURBS curves and surfaces as plain data, with no CAD kernel needed: `curve` makes and evaluates
 * curves, samples them as polylines, and adds knots or raises the degree without changing the
 * shape; `surface` does the same for surfaces and adds meshing, iso curves, Bezier patches and
 * editing of control points. The values are the curves and surfaces STEP and IFC files carry.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class Nurbs {
    public readonly curve: NurbsCurves;
    public readonly surface: NurbsSurfaces;

    constructor() {
        this.curve = new NurbsCurves();
        this.surface = new NurbsSurfaces();
    }
}
