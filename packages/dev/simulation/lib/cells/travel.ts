import type { Base } from "@bitbybit-dev/base";
import { Inputs } from "@bitbybit-dev/base";
import { base, distanceOf, inRadians, summed, times, turnFrom } from "../kinematics/geometry";
import type { Axes } from "../kinematics/kinematics-types";
import type { OwnValue } from "../mechanisms/mechanism-types";
import { ANGLES } from "../mechanisms/mechanisms.constants";
import { valuesAt } from "../motion/motion-at";
import type { PathArm, PathCorner } from "../motion/motion-types";
import { STATION_SHARE } from "../motion/motion.constants";
import { cornerBetween, pathLength, pathStations } from "../motion/path";
import type { Paces, Station, TimedRow } from "./cell-types";
import { EASED_STATIONS, MOST_STRAIGHT_STATIONS, PEAK_OF_EASED } from "./cells.constants";

const { math, transforms } = base;

type Values = readonly number[];

const easedShares = (count: number): number[] =>
    Array.from({ length: count }, (_, at) => math.ease({ x: (at + 1) / count, min: 0, max: 1, ease: Inputs.Math.easeEnum.easeInOutSine }));

export const secondsBetween = (own: readonly OwnValue[], from: Values, to: Values, { speed, turnSpeed }: Paces): number => {
    const needed = own.map(({ kind, fastest }, at) => Math.abs(to[at]! - from[at]!) / Math.min(ANGLES.has(kind) ? turnSpeed : speed, fastest));
    return Math.max(0, ...needed.filter((_, at) => !own[at]!.isPassive)) || Math.max(0, ...needed);
};

export const jointSeconds = (own: readonly OwnValue[], from: Values, to: Values, paces: Paces): number => PEAK_OF_EASED * secondsBetween(own, from, to, paces);

export const easedValues = (from: number, to: number): number[] => easedShares(EASED_STATIONS).map(share => math.lerp({ start: from, end: to, t: share }));

export const jointRows = (own: readonly OwnValue[], from: Values, to: Values, seconds: number): TimedRow[] =>
    easedShares(EASED_STATIONS).map((share, at) => ({
        seconds: seconds / EASED_STATIONS,
        values: at === EASED_STATIONS - 1 ? to : valuesAt(own, { times: [0, 1], values: [[...from], [...to]] }, share),
    }));

export const cornerOf = ({ origin, turn }: Axes): PathCorner => ({ origin, turn });

export const straightStations = (from: Axes, to: Axes, size: number, { speed, turnSpeed }: Paces): Station[] => {
    const length = distanceOf(from.origin, to.origin);
    const { angle } = transforms.quaternionToAxisAngle({ quaternion: turnFrom(from.turn, to.turn) });
    const seconds = PEAK_OF_EASED * Math.max(length / speed, angle / turnSpeed);
    const count = math.clamp({ number: Math.ceil(Math.max(length / size, inRadians(angle)) / STATION_SHARE), min: EASED_STATIONS, max: MOST_STRAIGHT_STATIONS });
    return seconds === 0 ? [] : easedShares(count).map(share => ({ seconds: seconds / count, at: cornerBetween(cornerOf(from), cornerOf(to), share) }));
};

export const workingStations = (frames: readonly Axes[], arm: PathArm, speed: number, property: string): Station[] => {
    const corners = frames.map(cornerOf);
    const seconds = pathLength(corners, arm.linkLength) / speed;
    const stations = pathStations(corners, arm, undefined, property);
    return stations.slice(1).map((at, before) => ({ seconds: (at.share - stations[before]!.share) * seconds, at }));
};

export const pointAlong = ({ origin }: Axes, direction: Base.Vector3, distance: number): Base.Point3 => summed(origin, times(direction, distance));
