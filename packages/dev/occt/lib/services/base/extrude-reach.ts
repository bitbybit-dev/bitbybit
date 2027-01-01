import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import type { Base } from "../../api/inputs";
import type { OccHelper } from "../../occ-helper";
import type { Plane, Reach, Refuse, Span } from "./extrude-until-types";
import { numbersOfFrames } from "./frames";

const CLEARANCE_SHARE_OF_SIZE = 0.1;
const LEAST_SHARE_AHEAD = 1e-6;
export const LEAST_LEAN = 1e-3;
export const ENDLESS_FROM = 1e50;

export function spanOf(och: OccHelper, shape: TopoDS_Shape, { origin, normal }: Plane): Span {
    const box = och.occ.BoundingBoxInFrame(shape, numbersOfFrames([och.base.frame.fromPointAndNormal({ origin, normal })]));
    if (!box.IsValid) {
        throw new InputError("`shape` has no geometry to bound, so it has no bounding box.", "shape");
    }
    const size = och.base.vector.length({ vector: [box.XMax - box.XMin, box.YMax - box.YMin, box.ZMax - box.ZMin] });
    return { least: box.ZMin, most: box.ZMax, size };
}

export function reachOver(ahead: number, size: number, lean: number): Reach {
    return { past: (Math.max(0, ahead) + CLEARANCE_SHARE_OF_SIZE * size) / Math.abs(lean), meets: ahead > LEAST_SHARE_AHEAD * size };
}

export function leanFrom(och: OccHelper, plane: Plane, along: Base.Vector3, refuse: Refuse): number {
    const lean = och.base.vector.dot({ first: along, second: plane.normal });
    if (Math.abs(lean) < LEAST_LEAN) {
        throw refuse("alongProfile");
    }
    return lean;
}

export function reachPast(och: OccHelper, shape: TopoDS_Shape, plane: Plane, lean: number): Reach {
    const { least, most, size } = spanOf(och, shape, plane);
    return reachOver(lean > 0 ? most : -least, size, lean);
}
