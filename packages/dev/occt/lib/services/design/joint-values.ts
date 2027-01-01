import type { JointType, JointValueName } from "./joint-values-types";

export const JOINT_VALUES = ["angle", "offset", "x", "y", "turnX", "turnY", "turnZ"] as const;

/**
 * The values each type of joint in a design document lets move, in the order they are set.
 */
export const JOINT_MOVES: Readonly<Record<JointType, readonly JointValueName[]>> = {
    fastened: [],
    revolute: ["angle"],
    slider: ["offset"],
    cylindrical: ["angle", "offset"],
    planar: ["x", "y", "angle"],
    ball: ["turnX", "turnY", "turnZ"],
};

/**
 * The values each type of joint in a design document may be given: the ones it lets move, and those that
 * place it, such as the offset of a hinge.
 */
export const JOINT_TAKES: Readonly<Record<JointType, readonly JointValueName[]>> = {
    fastened: ["angle", "offset"],
    revolute: ["angle", "offset"],
    slider: ["angle", "offset"],
    cylindrical: ["angle", "offset"],
    planar: ["x", "y", "angle", "offset"],
    ball: ["turnX", "turnY", "turnZ", "offset"],
};

export const RANGED_VALUES = ["angle", "offset", "x", "y"] as const;

export const MOST_SWING = 180;
