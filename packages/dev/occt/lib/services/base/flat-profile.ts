import type { BaseBitByBit } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type { EdgesService } from "./edges.service";
import type { ShapeGettersService } from "./shape-getters";
import type { FlatProfile } from "./flat-profile-types";
import { released } from "./release";

const FLAT_SHARE = 1e-7;
const EDGE_DIVISIONS = 8;

export function profilePointsOf(shape: TopoDS_Shape, edges: EdgesService, getters: ShapeGettersService): Base.Point3[] {
    const found = getters.getEdges({ shape });
    return released(found.filter(edge => edge !== shape), () => found
        .filter(edge => !edges.isDegenerateEdge(edge))
        .flatMap(edge => edges.divideEdgeByParamsToPoints({ shape: edge, nrOfDivisions: EDGE_DIVISIONS, removeStartPoint: false, removeEndPoint: false })));
}

export function flatProfileOf(points: readonly Base.Point3[], base: BaseBitByBit): FlatProfile | undefined {
    let plane: Base.Frame;
    try {
        plane = base.frame.bestFit({ points: [...points] });
    } catch (thrown) {
        if (thrown instanceof InputError) {
            return undefined;
        }
        throw thrown;
    }
    const { vector } = base;
    const reach = Math.max(...points.map(point => vector.dist({ first: point, second: plane.origin })));
    const flat = points.every(point => Math.abs(vector.dot({ first: vector.sub({ first: point, second: plane.origin }), second: plane.normal })) <= FLAT_SHARE * Math.max(1, reach));
    return flat ? { origin: plane.origin, normal: plane.normal, reach } : undefined;
}
