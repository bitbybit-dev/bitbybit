import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import { isInertiaOfABody } from "../../mechanisms/check-physics";
import { filesOf } from "./urdf-shapes";
import { knownJoints } from "./urdf-tree";
import type { UrdfFollows, UrdfJoint, UrdfLink, UrdfRobot } from "./urdf-types";
import { SAME_LIMIT } from "./urdf.constants";

const isTakenPast = ({ limits }: UrdfJoint, leader: UrdfJoint, { multiplier, offset }: UrdfFollows): boolean => {
    if (limits === undefined || multiplier === 0) {
        return false;
    }
    const [least, most] = limits;
    const ends = (leader.limits ?? [-Infinity, Infinity]).map(end => end * multiplier + offset);
    const slack = SAME_LIMIT * (most - least);
    return Math.min(...ends) < least - slack || Math.max(...ends) > most + slack;
};

const isHurried = ({ speed = Infinity }: UrdfJoint, leader: UrdfJoint, { multiplier }: UrdfFollows): boolean => (leader.speed ?? Infinity) * Math.abs(multiplier) > speed * (1 + SAME_LIMIT);

const limitNotes = (joints: readonly UrdfJoint[]): string[] => {
    const { byName, leaders } = knownJoints(joints);
    return joints.flatMap(joint => {
        const follows = leaders.get(joint.name);
        if (follows === undefined) {
            return [];
        }
        const leader = byName.get(follows.joint)!;
        const told = (how: string): string => `\`joint "${joint.name}"\` follows "${leader.name}" ${how}, which ${how.endsWith("s") ? "are" : "is"} not kept.`;
        return [...(isTakenPast(joint, leader, follows) ? [told("past its own limits")] : []), ...(isHurried(joint, leader, follows) ? [told("faster than its own speed limit")] : [])];
    });
};

export const isUsable = (inertia: Base.InertiaTensor): boolean => Math.max(inertia.xx, inertia.yy, inertia.zz) > 0 && isInertiaOfABody(inertia);

const inertiaNotes = (links: readonly UrdfLink[]): string[] =>
    links.filter(({ mass, inertia }) => mass !== undefined && inertia !== undefined && !isUsable(inertia)).map(({ name }) => `\`link "${name}"\` has an inertia that no body has; physics works it out from its shape.`);

export const infoOf = ({ name, links, joints }: UrdfRobot): Simulation.UrdfInfo => {
    const { files, notes } = filesOf(links);
    return { name, links: links.map(link => link.name), joints: joints.map(joint => joint.name), files, notes: [...notes, ...limitNotes(joints), ...inertiaNotes(links)] };
};
