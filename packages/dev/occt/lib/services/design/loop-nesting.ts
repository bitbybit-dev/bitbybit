import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type { NestedOutline } from "./loop-types";
import { DesignProblem, pointer } from "./problems";
import type { DesignRun } from "./state";
import { LOOP_SAMPLES } from "./constants";
import { boxesApart } from "../analysis/clash-candidates";

function liesIn(points: Inputs.Base.Point3[], face: TopoDS_Shape, loop: number, other: number, path: string, run: DesignRun): boolean {
    const kept = (inside: boolean): number => run.occt.shapes.face.filterFacePoints({ shape: face, points, keepIn: inside, keepOn: false, keepOut: !inside, keepUnknown: false }).length;
    const inside = kept(true);
    const outside = kept(false);
    if (inside > 0 && outside > 0) {
        throw new DesignProblem(pointer(path, "loops"), `the loops make no valid face: loop ${loop} crosses loop ${other}`);
    }
    if (inside === 0 && outside === 0) {
        throw new DesignProblem(pointer(path, "loops"), `the loops make no valid face: loop ${loop} lies on loop ${other}`);
    }
    return inside > 0;
}

function isOutlineDepth(depth: number): boolean {
    return depth % 2 === 0;
}

/** Sorts closed loops by containment: a loop inside an odd number of others is a hole of the deepest loop around it, and any other loop is an outline of a face of its own. */
export function nestedLoops(wires: readonly TopoDS_Shape[], faces: readonly TopoDS_Shape[], path: string, run: DesignRun): NestedOutline[] {
    if (wires.length === 1) {
        return [{ outline: 0, holes: [] }];
    }
    const samples = wires.map(wire => run.occt.shapes.wire.divideWireByEqualDistanceToPoints({ shape: wire, nrOfDivisions: LOOP_SAMPLES, removeStartPoint: false, removeEndPoint: true }));
    const boxes = wires.map(shape => run.occt.operations.boundingBoxOfShape({ shape }));
    const within = samples.map((points, loop) => faces.flatMap((face, other) => other !== loop && !boxesApart(boxes[loop], boxes[other], 0) && liesIn(points, face, loop, other, path, run) ? [other] : []));
    const depths = within.map(containers => containers.length);
    const parents = within.map(containers => containers.reduce<number | undefined>((deepest, container) => deepest === undefined || depths[container]! > depths[deepest]! ? container : deepest, undefined));
    return depths.flatMap((depth, loop) => isOutlineDepth(depth)
        ? [{ outline: loop, holes: depths.flatMap((inner, hole) => !isOutlineDepth(inner) && parents[hole] === loop ? [hole] : []) }]
        : []);
}
