import type { Base } from "@bitbybit-dev/base";
import { after, along, axesAlong, base, crossed, distanceOf, gapOf, inDegrees, lengthOf, placedPoint, summed, times, turnAbout, turnedBy, turnFrom, turnOver, turnVectorOf } from "./geometry";
import { ARM_JOINTS, FLAT_SINE, LAST_THREE_JOINTS, OVERREACH } from "./kinematics.constants";
import type { ArmAngles, ArmAxes, JointLine, LinkPlace } from "./kinematics-types";

type Vec3 = Base.Vector3;

const { line, math } = base;
const [FOURTH, FIFTH, SIXTH] = LAST_THREE_JOINTS;

class RestingAngles {
    areAsked = false;

    constructor(private readonly near: readonly number[]) { }

    of(joint: number): () => number {
        return () => {
            this.areAsked = true;
            return this.near[joint]!;
        };
    }
}

const opposite = (turn: Base.Quaternion): Base.Quaternion => turnFrom(turn, [0, 0, 0, 1]);

const joined = (first: LinkPlace, second: LinkPlace): LinkPlace => ({ turn: after(first.turn, second.turn), move: placedPoint(first, second.move) });

const undone = ({ turn, move }: LinkPlace): LinkPlace => {
    const back = opposite(turn);
    return { turn: back, move: times(turnedBy(back, move), -1) };
};

const turnedOn = ({ origin, along: axis }: JointLine, angle: number): LinkPlace => {
    const turn = turnAbout(axis, angle);
    return { turn, move: gapOf(origin, turnedBy(turn, origin)) };
};

const angleOnto = (axis: Vec3, from: Vec3, to: Vec3, whenFree: () => number): number => turnOver(axis, from, to) ?? whenFree();

const anglesWhere = (axis: Vec3, moved: Vec3, seenAlong: Vec3, wanted: number, whenFree: () => number): readonly number[] => {
    const still = along(axis, moved) * along(axis, seenAlong);
    const sine = along(seenAlong, crossed(axis, moved));
    const cosine = along(seenAlong, moved) - still;
    const most = Math.hypot(sine, cosine);
    const scale = lengthOf(moved) * lengthOf(seenAlong);
    if (most <= FLAT_SINE * scale) {
        return Math.abs(wanted - still) <= OVERREACH * scale ? [whenFree()] : [];
    }
    const share = (wanted - still) / most;
    if (Math.abs(share) > 1 + OVERREACH) {
        return [];
    }
    const middle = inDegrees(Math.atan2(sine, cosine));
    const apart = inDegrees(Math.acos(math.clamp({ number: share, min: -1, max: 1 })));
    return apart === 0 ? [middle] : [middle + apart, middle - apart];
};

const spinLeft = (joint: JointLine, left: LinkPlace, whenFree: () => number): number => {
    const across = axesAlong(joint.origin, joint.along).x;
    return angleOnto(joint.along, across, turnedBy(left.turn, across), whenFree);
};

const lineOf = ({ origin, along: axis }: JointLine): Base.Line3 => ({ start: origin, end: summed(origin, axis) });

export const meetingPoint = ([first, ...others]: readonly JointLine[], slack: number): Vec3 | undefined => {
    const crossing = others.find(({ along: axis }) => lengthOf(crossed(first!.along, axis)) > FLAT_SINE);
    if (first === undefined || crossing === undefined) {
        return undefined;
    }
    const nearest = line.closestPointsOfLines({ line1: lineOf(first), line2: lineOf(crossing) });
    const isOn = ({ origin, along: axis }: JointLine): boolean => lengthOf(crossed(gapOf(nearest!.start, origin), axis)) <= slack;
    return nearest !== undefined && others.every(isOn) ? nearest.start : undefined;
};

const anglesOfTwoBars = (upper: JointLine, lower: JointLine, end: Vec3, wanted: Vec3, resting: readonly [() => number, () => number]): (readonly [number, number])[] => {
    const bar = gapOf(lower.origin, upper.origin);
    const hung = gapOf(end, lower.origin);
    const reach = distanceOf(wanted, upper.origin);
    const alongBar = (reach * reach - along(hung, hung) - along(bar, bar)) / 2;
    return anglesWhere(lower.along, hung, bar, alongBar, resting[1]).map(bend => {
        const bent = placedPoint(turnedOn(lower, bend), end);
        return [angleOnto(upper.along, gapOf(bent, upper.origin), gapOf(wanted, upper.origin), resting[0]), bend] as const;
    });
};

const turnsOfBase = ([lowest, shoulder]: ArmAxes, point: Vec3, wanted: Vec3, whenFree: () => number): readonly number[] =>
    anglesWhere(lowest.along, gapOf(wanted, lowest.origin), shoulder.along, along(shoulder.along, gapOf(point, lowest.origin)), () => -whenFree()).map(angle => -angle);

const withWristPoint = (axes: ArmAxes, wrist: Vec3, wanted: LinkPlace, resting: RestingAngles): number[][] => {
    const [lowest, shoulder, elbow, fourth, fifth, sixth] = axes;
    return turnsOfBase(axes, wrist, placedPoint(wanted, wrist), resting.of(0)).flatMap(q1 => {
        const afterBase = joined(undone(turnedOn(lowest, q1)), wanted);
        return anglesOfTwoBars(shoulder, elbow, wrist, placedPoint(afterBase, wrist), [resting.of(1), resting.of(2)]).flatMap(([q2, q3]) => {
            const left = joined(undone(joined(turnedOn(shoulder, q2), turnedOn(elbow, q3))), afterBase);
            const pointing = turnedBy(left.turn, sixth.along);
            return anglesWhere(fifth.along, sixth.along, fourth.along, along(fourth.along, pointing), resting.of(FIFTH)).map(q5 => {
                const bent = turnedOn(fifth, q5);
                const q4 = angleOnto(fourth.along, turnedBy(bent.turn, sixth.along), pointing, resting.of(FOURTH));
                const last = joined(undone(joined(turnedOn(fourth, q4), bent)), left);
                return [q1, q2, q3, q4, q5, spinLeft(sixth, last, resting.of(SIXTH))];
            });
        });
    });
};

const withThreeParallel = (axes: ArmAxes, wrist: Vec3, wanted: LinkPlace, resting: RestingAngles): number[][] => {
    const [lowest, shoulder, elbow, fourth, fifth, sixth] = axes;
    return turnsOfBase(axes, wrist, placedPoint(wanted, wrist), resting.of(0)).flatMap(q1 => {
        const afterBase = joined(undone(turnedOn(lowest, q1)), wanted);
        const pointing = turnedBy(afterBase.turn, sixth.along);
        const across = turnedBy(opposite(afterBase.turn), shoulder.along);
        return anglesWhere(fifth.along, sixth.along, shoulder.along, along(shoulder.along, pointing), resting.of(FIFTH)).flatMap(q5 => {
            const bent = turnedOn(fifth, q5);
            const q6 = angleOnto(sixth.along, across, turnedBy(opposite(bent.turn), shoulder.along), resting.of(SIXTH));
            const held = joined(afterBase, undone(joined(bent, turnedOn(sixth, q6))));
            return anglesOfTwoBars(shoulder, elbow, fourth.origin, placedPoint(held, fourth.origin), [resting.of(1), resting.of(2)]).map(([q2, q3]) => {
                const last = joined(undone(joined(turnedOn(shoulder, q2), turnedOn(elbow, q3))), held);
                return [q1, q2, q3, spinLeft(fourth, last, resting.of(FOURTH)), q5, q6];
            });
        });
    });
};

const isArm = (axes: readonly JointLine[]): axes is ArmAxes => axes.length === ARM_JOINTS;

const areParallel = (first: JointLine, second: JointLine): boolean => lengthOf(crossed(first.along, second.along)) <= FLAT_SINE;

export const armAngles = (axes: readonly JointLine[], wanted: LinkPlace, near: readonly number[], slack: number): ArmAngles | undefined => {
    if (!isArm(axes)) {
        return undefined;
    }
    const [, shoulder, elbow, fourth, fifth, sixth] = axes;
    if (!areParallel(shoulder, elbow)) {
        return undefined;
    }
    const wrist = meetingPoint([fourth, fifth, sixth], slack);
    const lastTwo = meetingPoint([fifth, sixth], slack);
    const isThreeParallel = areParallel(elbow, fourth);
    if (isThreeParallel ? lastTwo === undefined : wrist === undefined) {
        return undefined;
    }
    const resting = new RestingAngles(near);
    const tried = isThreeParallel ? withThreeParallel(axes, lastTwo!, wanted, resting) : withWristPoint(axes, wrist!, wanted, resting);
    const found = tried.filter(angles => {
        const [first, ...later] = angles.map((angle, at) => turnedOn(axes[at]!, angle));
        const place = later.reduce(joined, first!);
        return distanceOf(place.move, wanted.move) <= ARM_JOINTS * slack && lengthOf(turnVectorOf(turnFrom(place.turn, wanted.turn))) <= OVERREACH * ARM_JOINTS;
    });
    return { found, areAllFound: !resting.areAsked && found.length === tried.length };
};
