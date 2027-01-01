import type { Base } from "@bitbybit-dev/base";
import type { JointType, JointValueName, TargetType } from "./mechanism-types";

export const JOINT_VALUES: Readonly<Record<JointType, readonly JointValueName[]>> = {
    fastened: [],
    revolute: ["angle"],
    slider: ["offset"],
    cylindrical: ["angle", "offset"],
    planar: ["x", "y", "angle"],
    ball: ["turnX", "turnY", "turnZ"],
    free: ["x", "y", "z", "turnX", "turnY", "turnZ"],
};

export const JOINT_LIMITS: Readonly<Record<JointType, readonly string[]>> = {
    fastened: [],
    revolute: ["angle", "speed"],
    slider: ["offset", "speed"],
    cylindrical: ["angle", "offset"],
    planar: ["x", "y", "angle"],
    ball: ["swing"],
    free: ["x", "y", "z", "swing"],
};

export const JOINT_INPUTS: Readonly<Record<string, string>> = {
    "limits.angle": "angleLimits",
    "limits.offset": "offsetLimits",
    "limits.speed": "speedLimit",
    "limits.x": "xLimits",
    "limits.y": "yLimits",
    "limits.z": "zLimits",
    "limits.swing": "swingLimit",
    "follows.joint": "follows",
    "follows.ratio": "ratio",
    "follows.shift": "shift",
    "motor.force": "motorForce",
    "motor.give": "motorGive",
};

export const TARGET_GOALS: Readonly<Record<TargetType, readonly string[]>> = {
    point: ["point"],
    direction: ["direction"],
    axis: ["point", "direction"],
    frame: ["frame"],
    value: ["value", "kind"],
};

export const ANGLES: ReadonlySet<JointValueName> = new Set(["angle", "turnX", "turnY", "turnZ"]);
export const SLIDING: ReadonlySet<JointType> = new Set(["slider", "cylindrical", "planar"]);
export const OWN_FRAME: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
export const FORMAT_VERSION = 1;
export const TRIPLE = 3;
export const FARTHEST = 1e100;
export const MOST_ISSUES = 100;
export const ISSUES_IN_MESSAGE = 5;
export const NAMES_TOLD = 3;
export const LIMIT_SLACK = 1e-9;
export const SHOWN_DIGITS = 3;
export const SHOWN_DIRECTION_DECIMALS = 2;
export const CLOSE_MARGIN = 0.02;
export const LOST_MARGIN = 1e-6;
export const MOST_ATTEMPTS = 1000;
export const MOST_PASSES = 1000;
export const BRANCH_SHARE = 0.6;
export const SAME_PLACE = 1e-9;
export const FEWEST_SIDES = 3;
export const MOST_SEGMENTS = 1000;
export const QUARTER_SEGMENTS = 8;
export const MOST_TWIST_PIECES = 10000;
export const SCALE_DIGITS = 12;
export const LENGTH_LIMITS = ["offset", "x", "y", "z"] as const;
const LOOK_FIELDS = ["color", "metallic", "roughness", "frames"];
export const BODY_FIELDS = {
    revolved: ["type", "profile", "rounding", "segments", ...LOOK_FIELDS],
    extruded: ["type", "outline", "holes", "depth", "cornerRadius", "rounding", "twist", "scales", "segments", ...LOOK_FIELDS],
    mesh: ["type", "mesh", ...LOOK_FIELDS],
} as const;

export const STRENGTHS = ["damping", "friction"] as const;
export const DRIVEN_TYPES: readonly unknown[] = ["revolute", "slider", "ball"];
export const INERTIA_ENTRIES = ["xx", "yy", "zz", "xy", "xz", "yz"] as const;
export const INERTIA_SLACK = 1e-6;

export const TOOL_POINTS = ["tcp", "tool"] as const;
