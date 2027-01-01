import type { Base } from "@bitbybit-dev/base";
import type { MeasuredPath } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { measuredPath, pathLength3, placeAlongPath } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/paths";
import { clamped, interpolated, roundedToStep, wrapped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, average3, cross3, distance3, dot3, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneRailCurve, SceneRailPath } from "./scene-kinds-types";
import { spanOf } from "./scene-numbers";
import { scaleOf } from "./scene-number-info";
import type { NumberLimitsInfo, NumberScale } from "./scene-numbers-types";
import type { SceneView } from "./scene-view";
import type { TrackCourse, TrackLine } from "./track-types";
import { CORNER_SLACK, LINE_SAMPLES, LOOP_SLACK, MOST_BEYOND, MOST_CORNERS, STRAIGHT_TURN } from "./track.constants";

const thinned = (values: readonly number[]): readonly number[] => {
    const every = Math.ceil(values.length / MOST_CORNERS);
    return every > 1 ? values.filter((_, index) => index % every === 0) : values;
};

const turnOf = (points: readonly Base.Point3[]): Base.Vector3 => {
    const middle = average3(points);
    return points.slice(1).reduce<Base.Vector3>((sum, point, index) => add3(sum, cross3(subtract3(points[index]!, middle), subtract3(point, points[index]!))), [0, 0, 0]);
};

const bendOf = (points: readonly Base.Point3[], length: number): Pick<TrackLine, "turn" | "middle"> => ({ turn: scale3(turnOf(points), 1 / length ** 2), middle: average3(points) });

const lengthBeyond = (over: number, whole: number): number => clamped(over, -whole * MOST_BEYOND, whole * MOST_BEYOND);

const isAlmost = (value: number, wanted: number): boolean => Math.abs(value - wanted) <= wanted * LOOP_SLACK;

export const pathOfPoints = ({ points, closed }: SceneRailPath): MeasuredPath | undefined => measuredPath(points, closed === true);

function mostOf({ total }: MeasuredPath, { scale = 1 }: SceneRailPath, { min = 0, step = 1 }: NumberLimitsInfo): number {
    const length = total / scale;
    const round = roundedToStep(length, step, min);
    return isAlmost(round, length) ? round : length;
}

function scaleUpTo(most: number, info: NumberLimitsInfo): NumberScale {
    const { min = 0, max = most } = info;
    return scaleOf({ ...info, min: clamped(min, 0, most), max: isAlmost(max, most) ? most : clamped(max, 0, most) });
}

export function scaleOfPoints(place: SceneRailPath, info: NumberLimitsInfo): NumberScale {
    const path = place.stretched ? undefined : pathOfPoints(place);
    return path ? scaleUpTo(mostOf(path, place, info), info) : scaleOf(info);
}

function lineAlong(path: MeasuredPath, scale: NumberScale, origin: number, lengthPerValue: number, loops: boolean): TrackLine {
    const { points, lengths, total, closed } = path;
    return {
        ...bendOf(points, total), scale, loops, unitsPerValue: lengthPerValue, corners: thinned(lengths.map((length) => origin + length / lengthPerValue)),
        placeAt: (value) => {
            const length = (value - origin) * lengthPerValue;
            const { point, direction } = placeAlongPath(path, length);
            const over = closed ? 0 : lengthBeyond(length - clamped(length, 0, total), total);
            return { point: add3(point, scale3(direction, over)), direction };
        },
    };
}

export function lineOfPoints(place: SceneRailPath, info: NumberLimitsInfo): TrackLine | undefined {
    const path = pathOfPoints(place);
    if (!path) {
        return undefined;
    }
    if (place.stretched) {
        const scale = scaleOf(info);
        return lineAlong(path, scale, scale.min, path.total / spanOf(scale), path.closed);
    }
    const most = mostOf(path, place, info);
    const scale = scaleUpTo(most, info);
    return lineAlong(path, scale, 0, place.scale ?? 1, path.closed && scale.min === 0 && scale.max === most);
}

export function lineOfCurve({ at, closed = false }: SceneRailCurve, info: NumberLimitsInfo): TrackLine | undefined {
    const scale = scaleOf(info);
    const { min, max } = scale;
    const values = Array.from({ length: LINE_SAMPLES + 1 }, (_, index) => clamped(interpolated(min, max, index / LINE_SAMPLES), min, max));
    const samples = values.map((value) => at(value));
    const known = new Map(values.map((value, index) => [value, samples[index]!]));
    const kept = samples.map((point, index) => index === 0 || distance3(point, samples[index - 1]!) > 0);
    const points = samples.filter((_, index) => kept[index]);
    const corners = values.filter((_, index) => kept[index]);
    const length = pathLength3(points);
    if (!(length > 0 && length < Infinity)) {
        return undefined;
    }
    const path: MeasuredPath = { points, lengths: corners.map((value) => value - min), total: max - min, closed };
    const unitsPerValue = length / (max - min);
    return {
        ...bendOf(points, length), scale, loops: closed, unitsPerValue, corners: thinned(corners),
        placeAt: (value) => {
            const asked = clamped(closed ? wrapped(value, min, max) : value, min, max);
            const { direction } = placeAlongPath(path, asked - min);
            const over = closed ? 0 : lengthBeyond((value - asked) * unitsPerValue, length);
            return { point: add3(known.get(asked) ?? at(asked), scale3(direction, over)), direction };
        },
    };
}

export function outwardsAt({ turn, middle }: TrackLine, way: Base.Vector3, at: Base.Point3, view: SceneView): Base.Vector3 | undefined {
    const side = dot3(turn, view.towardsEye(middle));
    const outwards = unitOf(cross3(way, view.towardsEye(at)));
    return outwards && Math.abs(side) > STRAIGHT_TURN ? scale3(outwards, Math.sign(side)) : undefined;
}

export function valuesBetween({ corners }: TrackCourse, from: number, to: number, count: number): number[] {
    const even = Array.from({ length: count + 1 }, (_, index) => interpolated(from, to, index / count));
    const room = Math.abs(to - from) * CORNER_SLACK;
    const between = corners.filter((corner) => corner > Math.min(from, to) + room && corner < Math.max(from, to) - room);
    return between.length > 0 ? [...even, ...between].sort((first, second) => (first - second) * Math.sign(to - from)) : even;
}
