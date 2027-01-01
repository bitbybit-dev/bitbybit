import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { HALF } from "./constants";
import type { Drilling, HoleCountersink, HoleForm, HolePlace, HoleSize } from "./hole-types";
import type { DesignRun } from "./state";

const WALL_SHARE_OF_DIAMETER = 1e-6;

function halfAngleOf(countersink: HoleCountersink, run: DesignRun): number {
    return run.base.math.degToRad({ number: countersink.angle * HALF });
}

function mouthDepthOf({ diameter, counterbore, countersink }: HoleSize, run: DesignRun): number {
    return countersink === undefined ? counterbore?.depth ?? 0 : (countersink.diameter - diameter) / 2 / Math.tan(halfAngleOf(countersink, run));
}

export function depthWithinReach(body: TopoDS_Shape, { form: { size, depth }, places }: Drilling, run: DesignRun): number {
    if (depth <= 0) {
        return depth;
    }
    const { vector, point } = run.base;
    const box = run.occt.operations.boundingBoxOfShape({ shape: body });
    const farthest = places.reduce((most, { frame }) => Math.max(most, point.distance({ startPoint: box.center, endPoint: frame.origin })), 0);
    return Math.min(depth, farthest + vector.length({ vector: box.size }) + mouthDepthOf(size, run));
}

function radiusAt({ size: { diameter, counterbore, countersink }, depth, startsAtFrame }: HoleForm, below: number, run: DesignRun): number {
    if ((startsAtFrame && below < 0) || (depth > 0 && below > depth)) {
        return -1;
    }
    if (counterbore !== undefined && below <= counterbore.depth) {
        return counterbore.diameter / 2;
    }
    if (countersink !== undefined) {
        const narrowing = Math.max(below, 0) * Math.tan(halfAngleOf(countersink, run));
        return Math.max(diameter / 2, countersink.diameter / 2 - narrowing);
    }
    return diameter / 2;
}

function holds(form: HoleForm, { frame }: HolePlace, point: Inputs.Base.Point3, run: DesignRun): boolean {
    const [x, y, above] = run.base.frame.pointToLocal({ frame, point });
    return run.base.vector.length({ vector: [x, y, 0] }) <= radiusAt(form, -above, run) + WALL_SHARE_OF_DIAMETER * form.size.diameter;
}

export function idleHoles(body: TopoDS_Shape, { faces }: Models.OCCT.ShapeHistory, form: HoleForm, missed: readonly HolePlace[], run: DesignRun): number {
    if (missed.length === 0 || faces.every(images => images.length > 0)) {
        return missed.length;
    }
    const corners = run.occt.shapes.vertex.getVerticesAsPoints({ shape: body });
    return missed.filter(place => !corners.some(corner => holds(form, place, corner, run))).length;
}
