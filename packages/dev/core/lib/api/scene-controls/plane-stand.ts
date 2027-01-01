import type { Base } from "@bitbybit-dev/base";
import { aimedAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-aims";
import { isFrameShaped, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { radiansOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, length2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { PlaneNumbers, PlaneStand } from "./plane-types";
import type { SceneDialPlace, ScenePlanePlace, SceneRailMeasure } from "./scene-kinds-types";
import { isSize } from "./scene-number-info";

const LOST_WAY: Base.Vector3 = [0, 0, 0];
const LOST_RAIL: SceneRailMeasure = { from: LOST_WAY, direction: LOST_WAY };
const LOST_DIAL: SceneDialPlace = { center: LOST_WAY, axis: LOST_WAY, zero: LOST_WAY, radius: 0 };

export const PLANE_AT_REST: PlaneNumbers = { offset: 0, turn: 0, tilt: 0 };

export function planeStandOf({ frame, size, scale = 1 }: ScenePlanePlace, numbers: PlaneNumbers): PlaneStand | undefined {
    const [width, height] = typeof size === "number" ? [size, size] : size;
    const rest = isFrameShaped(frame) && isSize(scale) && width > 0 && isSize(width) && height > 0 && isSize(height) ? squareFrame(frame.origin, frame.normal, frame.direction) : undefined;
    if (rest === undefined || typeof rest === "string") {
        return undefined;
    }
    return { rest, now: aimedAxes(rest, { turn: numbers.turn, tilt: numbers.tilt, distance: numbers.offset * scale }), numbers, width, height, scale };
}

export function planeRail(stand: PlaneStand | undefined): SceneRailMeasure {
    return stand ? { from: stand.rest.origin, direction: stand.now.z, scale: stand.scale, ticks: stand.now.x } : LOST_RAIL;
}

export function planeTurnDial(stand: PlaneStand | undefined): SceneDialPlace {
    if (!stand) {
        return LOST_DIAL;
    }
    const { rest, numbers, width, scale } = stand;
    const away = numbers.offset * scale;
    const level = away * Math.cos(radiansOf(numbers.tilt));
    return {
        center: add3(rest.origin, scale3(rest.y, -away * Math.sin(radiansOf(numbers.tilt)))), axis: rest.y,
        zero: add3(scale3(rest.x, width / 2), scale3(rest.z, level)), radius: length2([width / 2, level]),
    };
}

export function planeTiltDial(stand: PlaneStand | undefined): SceneDialPlace {
    if (!stand) {
        return LOST_DIAL;
    }
    const { rest, numbers, height, scale } = stand;
    const away = numbers.offset * scale;
    const turned = aimedAxes(rest, { turn: numbers.turn, tilt: 0, distance: 0 });
    return { center: rest.origin, axis: turned.x, zero: add3(scale3(rest.y, height / 2), scale3(turned.z, away)), radius: length2([height / 2, away]) };
}

export function planeCorners({ now: { origin, x, y }, width, height }: PlaneStand): readonly [topLeft: Base.Point3, topRight: Base.Point3, bottomRight: Base.Point3, bottomLeft: Base.Point3] {
    const [aside, up] = [scale3(x, width / 2), scale3(y, height / 2)];
    const [left, right] = [add3(origin, scale3(aside, -1)), add3(origin, aside)];
    return [add3(left, up), add3(right, up), add3(right, scale3(up, -1)), add3(left, scale3(up, -1))];
}
