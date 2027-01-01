import type { Base } from "@bitbybit-dev/base";
import { counted, InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, distanceOf, inRadians, turnFrom } from "../kinematics/geometry";
import { inputOf } from "../mechanisms/check-values";
import { SHOWN_DIGITS } from "../mechanisms/mechanisms.constants";
import type { PathArm, PathCorner, PathLeg, PathStation } from "./motion-types";
import { MOST_STATIONS, PATH_STATIONS, STATION_SHARE, SURE_DIGITS } from "./motion.constants";

const { math, point, transforms, vector } = base;

const radiansTurned = (from: PathCorner, to: PathCorner): number =>
    (from.turn === undefined || to.turn === undefined ? 0 : inRadians(transforms.quaternionToAxisAngle({ quaternion: turnFrom(from.turn, to.turn) }).angle));

export const cornerBetween = (from: PathCorner, to: PathCorner, fraction: number): PathCorner => ({
    origin: vector.lerp({ first: to.origin, second: from.origin, fraction }) as Base.Point3,
    turn: from.turn === undefined || to.turn === undefined ? undefined : transforms.quaternionBlend({ start: from.turn, end: to.turn, fraction }),
});

const legsOf = (corners: readonly PathCorner[], linkLength: number): PathLeg[] => corners.slice(1).map((to, at) => {
    const from = corners[at]!;
    const turned = radiansTurned(from, to);
    return { from, to, turned, length: Math.max(distanceOf(from.origin, to.origin), turned * linkLength) };
});

export const pathLength = (corners: readonly PathCorner[], linkLength: number): number => vector.sum({ vector: legsOf(corners, linkLength).map(({ length }) => length) });

const ownPieces = (corners: readonly PathCorner[], whole: number, size: number): (leg: PathLeg) => number => {
    const { min, max } = point.boundingBoxOfPoints({ points: corners.map(({ origin }) => origin) });
    const turning = Math.max(size, distanceOf(min, max) / 2);
    return ({ length, turned }) => Math.max(length * PATH_STATIONS / whole, length / turning / STATION_SHARE, turned / STATION_SHARE);
};

export const pathStations = (corners: readonly PathCorner[], { linkLength, size }: PathArm, spacing: number | undefined, property: string): PathStation[] => {
    const legs = legsOf(corners, linkLength);
    const whole = pathLength(corners, linkLength);
    if (whole === 0) {
        throw new InputError(`\`${property}\` needs at least two places that differ.`, inputOf(property));
    }
    const piecesOf = spacing === undefined ? ownPieces(corners, whole, size) : ({ length }: PathLeg): number => length / spacing;
    const counts = legs.map(leg => Math.max(1, Math.ceil(math.roundToSignificantDigits({ number: piecesOf(leg), digits: SURE_DIGITS }))));
    if (vector.sum({ vector: counts }) >= MOST_STATIONS) {
        const divided = spacing === undefined ? property : "spacing";
        throw new InputError(`\`${divided}\` divides the path into ${vector.sum({ vector: counts })} pieces; ${MOST_STATIONS - 1} are the most.`, inputOf(divided));
    }
    let done = 0;
    return [{ ...corners[0]!, share: 0 }, ...legs.flatMap(({ from, to, length }, leg) => {
        const start = done;
        done += length;
        return Array.from({ length: counts[leg]! }, (_, at) => {
            const fraction = (at + 1) / counts[leg]!;
            return { ...cornerBetween(from, to, fraction), share: math.clamp({ number: (start + length * fraction) / whole, min: 0, max: 1 }) };
        });
    })];
};

export const pathMessage = (places: number, misses: readonly Simulation.PathMiss[]): string => {
    const [first] = misses;
    return first === undefined
        ? "Every place on the path is reached."
        : `${misses.length} of ${counted(places, "place")} on the path ${misses.length === 1 ? "is" : "are"} not reached. The first is at ${counted(math.roundToSignificantDigits({ number: first.time, digits: SHOWN_DIGITS }), "second")}: ${first.message}`;
};
