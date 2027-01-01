import type { BitbybitOcctModule, TopoDS_Edge, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type * as Inputs from "../../api/inputs";
import type { OccHelper } from "../../occ-helper";
import type { Loop } from "./filled-profiles-types";
import type { LoopStart, PointsPlacing } from "./profile-pairs-types";
import type { KernelObjects } from "./release-types";
import { SameShapes } from "./same-shapes";
import { hasCorners } from "./straight-corners";

type Point3 = Inputs.Base.Point3;

const POINTS_PER_EDGE = 4;
const LEAST_GAIN = 1e-9;

function pointsAlong(occ: BitbybitOcctModule, edge: TopoDS_Edge, own: KernelObjects["own"]): Point3[] {
    const { First, Last } = occ.BRep_Tool_GetEdgeParameters(edge);
    const [from, to] = edge.Orientation() === occ.TopAbs_Orientation.REVERSED ? [Last, First] : [First, Last];
    return Array.from({ length: POINTS_PER_EDGE }, (_, step) => {
        const point = own(own(occ.EvaluateEdgeCurve(edge, from + (to - from) * step / POINTS_PER_EDGE)).Point);
        return [point.X(), point.Y(), point.Z()];
    });
}

function closestStart(wanted: readonly Point3[], offered: readonly Point3[]): LoopStart {
    const count = offered.length;
    const apart = (first: number, step: 1 | -1): number => wanted.reduce((sum, point, index) => sum + distance3(point, offered[(first + step * index + count) % count]!), 0);
    let best: LoopStart = { edge: 0, backwards: false };
    let least = apart(0, 1);
    for (let edge = 0; edge < count / POINTS_PER_EDGE; edge++) {
        for (const backwards of [false, true]) {
            const sum = apart(edge * POINTS_PER_EDGE, backwards ? -1 : 1);
            if (sum < least - LEAST_GAIN * count) {
                least = sum;
                best = { edge, backwards };
            }
        }
    }
    return best;
}

export function linesUpByCorners(occ: BitbybitOcctModule, sections: readonly TopoDS_Wire[]): boolean {
    const edgeCounts = new Set(sections.map(section => occ.CountSubShapes(section, occ.TopAbs_ShapeEnum.EDGE, true)));
    return edgeCounts.size === 1 && sections.every(section => section.Closed()) && sections.some(section => hasCorners(occ, section));
}

export function linedUpLoop(och: OccHelper, before: Loop, next: Loop, placed: PointsPlacing, own: KernelObjects["own"]): Loop {
    const { occ, converterService, shapeGettersService } = och;
    if (!linesUpByCorners(occ, [before.wire, next.wire])) {
        return next;
    }
    const [wanted, edges] = [before.wire, next.wire].map(wire => occ.EdgesAlongWire(wire).map(own)) as [TopoDS_Edge[], TopoDS_Edge[]];
    const pointsOf = (along: readonly TopoDS_Edge[]): Point3[] => along.flatMap(edge => pointsAlong(occ, edge, own));
    const { edge: first, backwards } = closestStart(placed.before(pointsOf(wanted)), placed.next(pointsOf(edges)));
    if (first === 0 && !backwards) {
        return next;
    }
    const forwards = [...edges.slice(first), ...edges.slice(0, first)];
    const wire = own(converterService.combineEdgesAndWiresIntoAWire({ shapes: backwards ? forwards.reverse().map(edge => own(occ.CastToEdge(own(edge.Reversed())))) : forwards }));
    const known = new SameShapes(occ, shapeGettersService.getEdges({ shape: next.wire }).map(own));
    return { wire, edges: shapeGettersService.getEdges({ shape: wire }).map(edge => next.edges[known.indexOf(own(edge))!]!) };
}
