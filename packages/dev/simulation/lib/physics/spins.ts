import type { Base } from "@bitbybit-dev/base";
import { base, crossed, gapOf, lengthOf, summed, times, turnedBy } from "../kinematics/geometry";
import type { LooseSpin, SpinSpread } from "./physics-types";
import { MOST_SPIN_ROUNDS, SAME_SPIN, SLOWEST_SPIN, STEP } from "./physics.constants";
import { turnBack } from "./places";

type Vec3 = Base.Vector3;

const NOTHING: Vec3 = [0, 0, 0];

const taken = (point: Vec3, transformation: Base.TransformMatrixes): Vec3 => base.point.transformPoint({ point, transformation });

const wobble = ({ momentum }: SpinSpread, spin: Vec3): Vec3 => crossed(spin, taken(spin, momentum));

const nextSpin = (spread: SpinSpread, spin: Vec3, turning: Vec3): Vec3 => {
    const kept = gapOf(taken(spin, spread.momentum), times(turning, STEP / 2));
    const near = SAME_SPIN * lengthOf(spin);
    let found = spin;
    for (let round = 0; round < MOST_SPIN_ROUNDS; round++) {
        const better = taken(gapOf(kept, times(wobble(spread, found), STEP / 2)), spread.spin);
        const change = lengthOf(gapOf(better, found));
        found = better;
        if (change < near) {
            break;
        }
    }
    return found;
};

export const spreadOf = (spread: Vec3): SpinSpread => ({
    momentum: base.transforms.scaleXYZ({ scaleXyz: spread }),
    spin: base.transforms.scaleXYZ({ scaleXyz: spread.map(share => 1 / share) as Vec3 }),
});

export const spinTorque = ({ spread, turn }: Pick<LooseSpin, "spread" | "turn">, spin: Vec3): Vec3 => {
    if (lengthOf(spin) < SLOWEST_SPIN) {
        return NOTHING;
    }
    const own = turnedBy(turnBack(turn), spin);
    const turning = wobble(spread, own);
    const change = gapOf(nextSpin(spread, own, turning), own);
    return turnedBy(turn, summed(times(taken(change, spread.momentum), 1 / STEP), turning));
};
