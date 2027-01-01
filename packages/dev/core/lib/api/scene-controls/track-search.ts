import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { cross2, distance2, length2, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { valuesBetween } from "./track-path";
import type { TrackReach, TrackSide } from "./track-types";
import { TRACK } from "./track.constants";

export function pixelsToGrip({ course, view }: TrackReach, value: number, side: TrackSide, x: number, y: number): Base.Vector2 | undefined {
    const { x: gripX, y: gripY, ahead } = view.project(course.pointAt(value, side));
    return ahead ? [gripX - x, gripY - y] : undefined;
}

export function pixelsAside(reach: TrackReach, value: number, side: TrackSide, x: number, y: number): number {
    const { course, view } = reach;
    const away = pixelsToGrip(reach, value, side, x, y);
    const way = view.wayOf(course.pointAt(value, side), course.wayAt(value, side));
    if (!away) {
        return 0;
    }
    return way ? Math.abs(cross2(way, [away[0], -away[1]])) : length2(away);
}

export function pixelsToPath({ course, view }: TrackReach, from: number, to: number, side: TrackSide, x: number, y: number): number {
    return view.pixelsToLine(valuesBetween(course, from, to, course.bent ? TRACK.arcSamples : 1).map((value) => course.pointAt(value, side)), x, y);
}

function valueOnBend(reach: TrackReach, x: number, y: number, side: TrackSide, now: number): number {
    const { course, scale, span, view, steady } = reach;
    const step = span / TRACK.searchSteps;
    const over = step * TRACK.searchOver;
    const [least, most] = course.loops ? [now - span / 2, now + span / 2] : [scale.min - over, scale.max + over];
    const pixelsAt = (value: number): number => {
        const point = view.project(course.pointAt(value, side));
        return point.ahead ? distance2([point.x, point.y], [x, y]) : Infinity;
    };
    const best = (from: number, by: number, first: number, last: number, loyalty: number): number => {
        let found = now;
        let fewest = Infinity;
        for (let index = first; index <= last; index++) {
            const value = from + index * by;
            const pixels = pixelsAt(value) + Math.abs(value - now) / span * loyalty;
            if (pixels < fewest) {
                fewest = pixels;
                found = value;
            }
        }
        return found;
    };
    const slid = (): number => {
        const by = pixelsAt(now + step) < pixelsAt(now - step) ? step : -step;
        let value = now;
        while (value + by >= least && value + by <= most && pixelsAt(value + by) < pixelsAt(value)) {
            value += by;
        }
        return value;
    };
    const near = (value: number): number => best(value, step / TRACK.searchFine, -TRACK.searchFine, TRACK.searchFine, steady ? 0 : TRACK.searchLoyalty);
    const along = near(slid());
    const anywhere = near(best(scale.min, step, -TRACK.searchOver, TRACK.searchSteps + TRACK.searchOver, TRACK.searchLoyalty));
    return pixelsAt(along) - pixelsAt(anywhere) < TRACK.searchHold ? along : anywhere;
}

export function valueAt(reach: TrackReach, x: number, y: number, side: TrackSide, now: number): number {
    const { course, scale, span, view } = reach;
    if (course.bent) {
        return valueOnBend(reach, x, y, side, now);
    }
    const start = course.pointAt(scale.min, side);
    const share = view.alongLine(x, y, start, subtract3(course.pointAt(scale.min + span, side), start));
    return share === undefined ? now : scale.min + clamped(share, -1, 2) * span;
}
