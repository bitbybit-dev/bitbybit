import type { Base } from "@bitbybit-dev/base";
import { axesAlong, isTriple, unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { clamped, radiansOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between3, cross3, distance3, dot3, polar2, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneDialPlace, SceneRailCurve, SceneRailMeasure, SceneRailPath, SceneRailSpan, SceneRepeatPlace } from "./scene-kinds-types";
import { isSize, scaleOf } from "./scene-number-info";
import type { NumberLimitsInfo, NumberScale } from "./scene-numbers-types";
import type { SceneView } from "./scene-view";
import { lineOfCurve, lineOfPoints, outwardsAt, pathOfPoints, scaleOfPoints } from "./track-path";
import type { TrackCourse, TrackLine, TrackOptions, TrackPlace, TrackPlaced } from "./track-types";
import { FULL_TURN, LOOP_SLACK, STRAIGHT, TICKS_LEAN } from "./track.constants";

const isBent = (place: TrackPlace): place is SceneRailPath | SceneRailCurve => "points" in place || "at" in place;

const wayOf = (place: SceneRailSpan): Base.Vector3 => subtract3(place.end, place.start);

function directionsOf(place: TrackPlace): [what: string, vector: Base.Vector3 | undefined][] {
    if ("axis" in place) {
        return [["axis of a dial", place.axis], ["zero direction of a dial", place.zero], ["facing of a dial", place.facing]];
    }
    const turns: [what: string, vector: Base.Vector3 | undefined][] = [["ticks direction of a rail", place.ticks], ["facing of a rail", place.facing]];
    if (isBent(place)) {
        return turns;
    }
    const way: [what: string, vector: Base.Vector3] = "from" in place ? ["direction of a rail", place.direction] : ["way from start to end of a rail", wayOf(place)];
    return [way, ...turns];
}

const isLost = ([, vector]: [what: string, vector: Base.Vector3 | undefined]): boolean => vector !== undefined && !unitOf(vector);

function sizesOf(place: TrackPlace): [what: string, size: number | undefined][] {
    if ("size" in place) {
        return [["size of a module", place.size]];
    }
    if ("axis" in place) {
        return [["scale of a dial", place.scale], ["radius of a dial", place.radius]];
    }
    return "from" in place ? [["scale of a rail", place.scale]] : [];
}

function startOf(place: TrackPlace): [what: string, point: Base.Point3] | undefined {
    if ("axis" in place) {
        return ["dial", place.center];
    }
    return "from" in place ? ["rail", place.from] : undefined;
}

function mistakeIn(place: TrackPlace): string | undefined {
    if ("points" in place && !place.stretched && !((place.scale ?? 1) > 0)) {
        return "The scale of a rail along points must be above 0.";
    }
    const [kind, start] = startOf(place) ?? [];
    if (start && !isTriple(start)) {
        return `The place of a ${String(kind)} needs three finite numbers.`;
    }
    const lost = directionsOf(place).find(isLost);
    const empty = sizesOf(place).find(([, size]) => size !== undefined && !isSize(size));
    return lost ? `The ${lost[0]} has no direction: [${lost[1]!.join(", ")}].` : empty && `The ${empty[0]} must not be 0.`;
}

export function placeMistake({ place }: TrackOptions): string | undefined {
    if (typeof place === "function") {
        return undefined;
    }
    return "points" in place && !pathOfPoints(place) ? "The points of a rail need to be two or more, in different places." : mistakeIn(place);
}

const facingOf = (facing: Base.Vector3 | undefined): Base.Vector3 | undefined => facing && unitOf(facing);

function ticksOf(given: Base.Vector3 | undefined, direction: Base.Vector3, at: Base.Point3, view: SceneView): Base.Vector3 {
    if (given) {
        return unitOf(given)!;
    }
    const { right, up } = view.pose;
    const ticks = unitOf(cross3(direction, view.towardsEye(at))) ?? up;
    return dot3(ticks, up) + dot3(ticks, right) * TICKS_LEAN > 0 ? scale3(ticks, -1) : ticks;
}

function measuredCourse(place: SceneRailMeasure, scale: NumberScale, view: SceneView): TrackCourse {
    const direction = unitOf(place.direction)!;
    const centered = place.centered ?? false;
    const unitsPerValue = (place.scale ?? 1) / (centered ? 2 : 1);
    const way = scale3(direction, Math.sign(unitsPerValue));
    const ticks = ticksOf(place.ticks, direction, place.from, view);
    return {
        ...STRAIGHT, scale, centered, origin: 0, unitsPerValue: Math.abs(unitsPerValue), facing: facingOf(place.facing),
        pointAt: (value, side) => add3(place.from, scale3(direction, side * value * unitsPerValue)),
        wayAt: (_, side) => scale3(way, side),
        ticksAt: () => ticks,
    };
}

function spannedCourse(place: SceneRailSpan, scale: NumberScale, view: SceneView): TrackCourse {
    const span = scale.max - scale.min || 1;
    const way = unitOf(wayOf(place))!;
    const ticks = ticksOf(place.ticks, way, place.start, view);
    return {
        ...STRAIGHT, scale, centered: false, origin: scale.min, unitsPerValue: distance3(place.start, place.end) / span, facing: facingOf(place.facing),
        pointAt: (value) => between3(place.start, place.end, (value - scale.min) / span),
        wayAt: () => way,
        ticksAt: () => ticks,
    };
}

function bentCourse(line: TrackLine, { ticks, facing }: SceneRailPath | SceneRailCurve, view: SceneView): TrackCourse {
    const { corners, scale, loops, unitsPerValue } = line;
    return {
        arc: undefined, bent: true, corners, scale, centered: false, loops, origin: clamped(0, scale.min, scale.max), unitsPerValue, facing: facingOf(facing),
        pointAt: (value) => line.placeAt(value).point,
        wayAt: (value) => line.placeAt(value).direction,
        ticksAt: (value) => {
            const { point, direction } = line.placeAt(value);
            return (ticks ? undefined : outwardsAt(line, direction, point, view)) ?? ticksOf(ticks, direction, point, view);
        },
    };
}

function dialCourse(place: SceneDialPlace, scale: NumberScale, view: SceneView): TrackCourse {
    const { min, max } = scale;
    const radius = place.radius * (place.inPixels === true ? view.unitsPerPixel(place.center) : 1);
    const axis = unitOf(place.axis)!;
    const zero = unitOf(place.zero)!;
    const along = unitOf(cross3(axis, zero)) ?? axesAlong(place.center, axis)!.x;
    const across = cross3(along, axis);
    const radians = radiansOf(place.scale ?? 1);
    const outwards = (value: number): Base.Vector3 => {
        const [x, y] = polar2(1, value * radians);
        return add3(scale3(across, x), scale3(along, y));
    };
    return {
        arc: { center: place.center, across, along, radius, radiansOf: (value) => value * radians },
        bent: true, corners: [], scale, centered: false, loops: Math.abs(Math.abs(radians) * (max - min) - FULL_TURN) < LOOP_SLACK, origin: clamped(0, min, max), unitsPerValue: Math.abs(radians) * radius, facing: facingOf(place.facing),
        pointAt: (value) => add3(place.center, scale3(outwards(value), radius)),
        wayAt: (value) => scale3(cross3(axis, outwards(value)), Math.sign(radians)),
        ticksAt: outwards,
    };
}

export const trackPlaceOf = ({ place }: TrackPlaced): TrackPlace => (typeof place === "function" ? place() : place);

const rowOf = ({ from, direction, size, ticks, facing }: SceneRepeatPlace): SceneRailMeasure => ({ from, direction, scale: size, ticks, facing });

export const trackScaleOf = (place: TrackPlace | undefined, info: NumberLimitsInfo): NumberScale => (place && "points" in place ? scaleOfPoints(place, info) : scaleOf(info));

export function trackCourseOf(options: TrackPlaced, info: NumberLimitsInfo, view: SceneView): TrackCourse | undefined {
    const now = trackPlaceOf(options);
    if (mistakeIn(now) !== undefined) {
        return undefined;
    }
    if (isBent(now)) {
        const line = "at" in now ? lineOfCurve(now, info) : lineOfPoints(now, info);
        return line && bentCourse(line, now, view);
    }
    const scale = scaleOf(info);
    if ("size" in now) {
        return measuredCourse(rowOf(now), scale, view);
    }
    if ("axis" in now) {
        return dialCourse(now, scale, view);
    }
    return "from" in now ? measuredCourse(now, scale, view) : spannedCourse(now, scale, view);
}
