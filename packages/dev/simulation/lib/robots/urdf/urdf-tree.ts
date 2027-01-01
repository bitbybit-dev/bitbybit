import type { KnownJoints, UrdfFollows, UrdfJoint } from "./urdf-types";

export const jointsUnder = (joints: readonly UrdfJoint[]): ReadonlyMap<string, readonly UrdfJoint[]> => {
    const under = new Map<string, UrdfJoint[]>();
    joints.forEach(joint => {
        const known = under.get(joint.parent) ?? [];
        under.set(joint.parent, known);
        known.push(joint);
    });
    return under;
};

const followersFrom = (joint: UrdfJoint, { byName, leaders }: KnownJoints): UrdfJoint[] => {
    const chain = new Set<UrdfJoint>();
    let at: UrdfJoint | undefined = joint;
    while (at?.follows !== undefined && !leaders.has(at.name) && !chain.has(at)) {
        chain.add(at);
        at = byName.get(at.follows.joint);
    }
    return [...chain].reverse();
};

const through = ({ multiplier, offset }: UrdfFollows, beyond: UrdfFollows | undefined): UrdfFollows | undefined =>
    (beyond === undefined ? undefined : { joint: beyond.joint, multiplier: multiplier * beyond.multiplier, offset: offset + multiplier * beyond.offset });

export const knownJoints = (joints: readonly UrdfJoint[]): KnownJoints => {
    const byName = new Map(joints.map(joint => [joint.name, joint]));
    const leaders = new Map<string, UrdfFollows | undefined>();
    joints.forEach(joint => {
        followersFrom(joint, { byName, leaders }).forEach(({ name, follows }) => {
            leaders.set(name, byName.get(follows!.joint)?.follows === undefined ? follows : through(follows!, leaders.get(follows!.joint)));
        });
    });
    return { byName, leaders };
};
