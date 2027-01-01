import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, leftOf2, scale2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { pathBetween } from "./track-look-tools";
import type { TrackFrame, TrackSide } from "./track-types";
import { pixelsBetween } from "./scene-view";
import { DIMENSION } from "./track.constants";

const middleValue = ({ course, value }: TrackFrame): number => (course.centered ? 0 : (course.origin + value) / 2);

export const dimensionMiddle = (frame: TrackFrame): Base.Point3 => frame.course.pointAt(middleValue(frame), 1);

function pixelsAlong({ course, view }: TrackFrame, from: number, to: number): number {
    const start = course.pointAt(from, 1);
    return course.bent ? Math.abs(to - from) * course.unitsPerValue / view.unitsPerPixel(start) : pixelsBetween(view.project(start), view.project(course.pointAt(to, 1)));
}

export function dimensionShift(frame: TrackFrame): Base.Vector2 {
    const { course, view, value } = frame;
    const middle = dimensionMiddle(frame);
    const pixels = pixelsAlong(frame, course.centered ? -value : course.origin, value);
    const outwards = view.wayOf(middle, course.ticksAt(middleValue(frame)));
    return pixels < DIMENSION.leastPixels && outwards ? scale2(outwards, DIMENSION.outside + (DIMENSION.leastPixels - pixels) / 2) : [0, 0];
}

function openShare(frame: TrackFrame, clearance: Base.Vector2): number {
    const { course, view, value } = frame;
    const middle = dimensionMiddle(frame);
    const way = view.wayOf(middle, course.wayAt(middleValue(frame), 1));
    const [across, above] = dimensionShift(frame);
    if (!way || across !== 0 || above !== 0 || clearance[0] <= 0) {
        return 0;
    }
    const pixels = Math.min(...clearance.map((size, axis) => (size / 2 + DIMENSION.clearance) / Math.abs(way[axis]!)));
    return Math.min(1, pixels / pixelsAlong(frame, middleValue(frame), value));
}

function dimensionPaths(frame: TrackFrame, clearance: Base.Vector2): Base.Point3[][] {
    const { course, value } = frame;
    const share = openShare(frame, clearance);
    const middle = middleValue(frame);
    const start = middle - (value - middle) * share;
    const end = middle + (value - middle) * share;
    if (share >= 1) {
        return [];
    }
    if (course.centered) {
        const [first, second] = [course.pointAt(value, -1), course.pointAt(value, 1)];
        return share > 0 ? [[first, course.pointAt(end, -1)], [course.pointAt(end, 1), second]] : [[first, second]];
    }
    return share > 0 ? [pathBetween(frame, course.origin, start, 1), pathBetween(frame, end, value, 1)] : [pathBetween(frame, course.origin, value, 1)];
}

function drawEnd(frame: TrackFrame, value: number, side: TrackSide, alpha: number): void {
    const { course, view, surface, theme } = frame;
    const point = course.pointAt(value, side);
    const way = view.wayOf(point, course.wayAt(value, side));
    if (way) {
        const across = scale2(leftOf2(way), DIMENSION.bar);
        surface.flat(point, [scale2(across, -1), across], DIMENSION.line, { color: theme.ink, alpha });
    }
    const inwards = add3(point, scale3(course.ticksAt(value), -DIMENSION.extension * view.unitsPerPixel(point)));
    surface.line([point, inwards], 1, { color: theme.ink, alpha: (share) => DIMENSION.extensionAlpha * (1 - share) * alpha });
}

export function drawDimension(frame: TrackFrame, visible: number, clearance: Base.Vector2): void {
    const { course, value, sides, surface, front, theme, open, coarse } = frame;
    const awake = clamped(open, 0, 1);
    const alpha = DIMENSION.alpha * (1 - DIMENSION.awake * awake) * visible;
    for (const path of dimensionPaths(frame, clearance)) {
        surface.line(path, DIMENSION.halo, { color: theme.paper, alpha: DIMENSION.haloAlpha * visible });
        surface.line(path, DIMENSION.line, { color: theme.ink, alpha });
    }
    if (!course.centered) {
        drawEnd(frame, course.origin, 1, alpha);
    }
    for (const side of sides) {
        drawEnd(frame, value, side, alpha * (1 - awake));
        const point = course.pointAt(value, side);
        front.dot(point, coarse ? DIMENSION.paperCoarse : DIMENSION.paper, theme.paper, (1 - awake) * visible);
        front.dot(point, coarse ? DIMENSION.dotCoarse : DIMENSION.dot, theme.accent, (1 - awake) * visible);
    }
}
