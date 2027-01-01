import type { Simulation } from "../api/inputs/simulation-inputs";
import type { JointValueName, Room } from "./mechanism-types";
import { JOINT_VALUES } from "./mechanisms.constants";

type Joint = Simulation.MechanismJoint;

const limitsOf = ({ limits }: Joint, name: JointValueName): Room => {
    const limit = name === "angle" || name === "offset" || name === "x" || name === "y" || name === "z" ? limits?.[name] : undefined;
    return limit ?? [-Infinity, Infinity];
};

const roomForFollower = (follower: Joint): Room => {
    const { ratio = 1, shift = 0 } = follower.follows!;
    const [least, most] = limitsOf(follower, JOINT_VALUES[follower.type][0]!);
    if (ratio === 0) {
        return shift < least || shift > most ? [Infinity, -Infinity] : [-Infinity, Infinity];
    }
    const [first, second] = [(least - shift) / ratio, (most - shift) / ratio];
    return ratio > 0 ? [first, second] : [second, first];
};

export const followersOf = (joints: readonly Joint[]): Joint[] => joints.filter(({ follows }) => follows !== undefined);

export const roomOf = (joint: Joint, name: JointValueName, followers: readonly Joint[]): Room => {
    const rooms = [limitsOf(joint, name), ...followers.filter(({ follows }) => follows?.joint === joint.name).map(roomForFollower)];
    return [Math.max(...rooms.map(([least]) => least)), Math.min(...rooms.map(([, most]) => most))];
};

export const fastestOf = ({ name, limits }: Joint, followers: readonly Joint[]): number =>
    Math.min(limits?.speed ?? Infinity, ...followers.filter(({ follows }) => follows?.joint === name).map(({ limits: own, follows }) => (own?.speed ?? Infinity) / Math.abs(follows?.ratio ?? 1)));
