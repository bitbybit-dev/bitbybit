import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { GROUND_FRAME, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { checkedFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { turnedVector } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices";
import type { Base } from "../../api/inputs";

export function stanceOf(frame: unknown, property: string, turn?: Base.TransformMatrix): number[] {
    const { origin, normal, direction } = frame === undefined ? GROUND_FRAME : checkedFrame(frame, property);
    const { x, z } = squareFrame(origin, normal, direction) as FrameAxes;
    return [z, x].flatMap(axis => turn === undefined ? axis : turnedVector(turn, axis));
}
