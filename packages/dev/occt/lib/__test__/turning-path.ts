import type { TopoDS_Shape, TopoDS_Wire } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../api/inputs";
import type { OCCTService } from "../occ-service";
import type { PathStep } from "./turning-path-types";

type Point3 = Inputs.Base.Point3;

const RADIANS = Math.PI / 180;

export function turningPath(occt: OCCTService, steps: readonly PathStep[]): TopoDS_Wire {
    const shapes: TopoDS_Shape[] = [];
    let at: Point3 = [0, 0, 0];
    let heading = 0;
    for (const step of steps) {
        if ("turn" in step) {
            heading += step.turn * RADIANS;
            continue;
        }
        const from = at;
        if ("line" in step) {
            at = [from[0] + step.line * Math.cos(heading), from[1] + step.line * Math.sin(heading), 0];
            shapes.push(occt.shapes.edge.line({ start: from, end: at }));
            continue;
        }
        const { radius, degrees } = step;
        const leaving = heading;
        const along = (turned: number): Point3 => [
            from[0] + radius * (Math.sin(leaving + turned) - Math.sin(leaving)),
            from[1] + radius * (Math.cos(leaving) - Math.cos(leaving + turned)),
            0,
        ];
        at = along(degrees * RADIANS);
        heading += degrees * RADIANS;
        shapes.push(occt.shapes.edge.arcThroughThreePoints({ start: from, middle: along(degrees * RADIANS / 2), end: at }));
    }
    return occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes });
}
