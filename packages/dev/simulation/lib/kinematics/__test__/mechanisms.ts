import type { Base } from "@bitbybit-dev/base";
import { axesAlong, placedAxes } from "../geometry";
import type { Axes, FollowedValue, JointMotion, LinkMass, LinkTask, MechanismModel, SpinLimit, TreeJoint } from "../kinematics-types";
import { linkPlace, mechanismTree, placedMechanism } from "../tree";

type Vec3 = Base.Vector3;
type Limits = readonly (readonly [number, number])[];

export const VALUES_OF: Readonly<Record<JointMotion, number>> = { fastened: 0, revolute: 1, slider: 1, cylindrical: 2, planar: 3, ball: 3, free: 6 };

const TURN = Math.PI / 180;
const HALF_TURN = 180;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];

export interface Arm {
    readonly name: string;
    readonly model: MechanismModel;
    readonly tool: Axes;
    readonly limits: Limits;
}

export interface ModelParts {
    readonly joints: readonly TreeJoint[];
    readonly links: number;
    readonly size: number;
    readonly limits?: Limits;
    readonly loops?: readonly TreeJoint[];
    readonly follows?: readonly FollowedValue[];
    readonly values?: number;
    readonly driven?: readonly number[];
    readonly spinLimits?: readonly SpinLimit[];
    readonly masses?: readonly LinkMass[];
}

export const seeded = (seed: number): (() => number) => {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
};

export const joint = (motion: JointMotion, parent: number, child: number, origin: Vec3, axis: Vec3 = Z): TreeJoint => ({ motion, parent, child, axes: axesAlong(origin, axis) });

export const modelOf = ({ joints, links, size, limits, loops = [], driven = [], follows, values, spinLimits = [], masses = [] }: ModelParts): MechanismModel => {
    const tree = mechanismTree(links, joints);
    const own = values ?? tree.values;
    const parts = tree.steps.flatMap(step => step.values.map(value => value.part));
    const followed = follows ?? parts.map((_, source) => ({ source, ratio: 1, shift: 0 }));
    return {
        tree, follows: followed, values: own, loops, driven, spinLimits, masses, size, farthest: 0,
        least: Array.from({ length: own }, (_, at) => limits?.[at]?.[0] ?? -Infinity),
        most: Array.from({ length: own }, (_, at) => limits?.[at]?.[1] ?? Infinity),
        paces: Array.from({ length: own }, (_, at) => (parts[followed.findIndex(({ source }) => source === at)] === "slide" ? size : 1 / TURN)),
    };
};

const armOf = (name: string, axes: readonly (readonly [Vec3, Vec3, JointMotion?])[], tool: Vec3, limits: Limits): Arm => {
    const joints = axes.map(([axis, origin, motion = "revolute"], at) => joint(motion, at - 1, at, origin, axis));
    return { name, limits, tool: axesAlong(tool, Z), model: modelOf({ joints, links: joints.length, size: 1.5, limits }) };
};

const WRIST: Vec3 = [-0.035, 0, 2.075];
const STANDARD_AXES: readonly (readonly [Vec3, Vec3])[] = [[Z, [0, 0, 0]], [Y, [0.1, 0, 0.615]], [Y, [0.1, 0, 1.32]], [Z, WRIST], [Y, WRIST], [Z, WRIST]];
const STANDARD_TOOL: Vec3 = [-0.035, 0, 2.16];
const STANDARD_LIMITS: Limits = [[-180, 180], [-100, 110], [-60, 65], [-200, 200], [-120, 120], [-400, 400]];

export const STANDARD_ARM = armOf("a standard arm", STANDARD_AXES, STANDARD_TOOL, STANDARD_LIMITS);

export const COLLABORATIVE_ARM = armOf("a collaborative arm",
    [[Z, [0, 0, 0]], [Y, [0, 0.136, 0.089]], [Y, [0, 0.0165, 0.514]], [Y, [0, 0.0165, 0.906]], [Z, [0, 0.109, 0.906]], [Y, [0, 0.109, 1.001]]],
    [0, 0.191, 1.001], Array.from({ length: 6 }, () => [-360, 360] as const));

export const SEVEN_AXIS_ARM = armOf("a seven-axis arm",
    [[Z, [0, 0, 0]], [Y, [0, 0, 0.36]], [Z, [0, 0, 0.36]], [Y, [0, 0, 0.78]], [Z, [0, 0, 0.78]], [Y, [0, 0, 1.18]], [Z, [0, 0, 1.18]]],
    [0, 0, 1.306], [170, 120, 170, 120, 170, 120, 175].map(most => [-most, most] as const));

export const ARM_ON_A_RAIL = armOf("an arm on a rail", [[X, [0, 0, 0], "slider"], ...STANDARD_AXES], STANDARD_TOOL, [[-2.5, 2.5], ...STANDARD_LIMITS]);

export const ARMS: readonly Arm[] = [STANDARD_ARM, COLLABORATIVE_ARM, SEVEN_AXIS_ARM, ARM_ON_A_RAIL];

export const toolAt = ({ model, tool }: Arm, values: readonly number[]): Axes => placedAxes(linkPlace(placedMechanism(model, values), model.tree.links - 1), tool);

export const toolTask = ({ model, tool }: Arm, goal: Axes): LinkTask => ({ task: "frame", link: model.tree.links - 1, axes: tool, goal, weight: 1, isKept: false });

export const valuesWithin = (limits: Limits, random: () => number): number[] =>
    limits.map(([low, high]) => Math.max(low, -HALF_TURN) + random() * (Math.min(high, HALF_TURN) - Math.max(low, -HALF_TURN)));

const CRANK = 1;
const GROUND_BAR = 4;
const COUPLER = 3.5;
const ROCKER = 3;

const COUPLER_END: Vec3 = (() => {
    const base = GROUND_BAR - CRANK;
    const along = (COUPLER * COUPLER - ROCKER * ROCKER + base * base) / (2 * base);
    return [CRANK + along, Math.sqrt(COUPLER * COUPLER - along * along), 0];
})();

export const FOUR_BAR = modelOf({
    links: 3, size: 8,
    joints: [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [CRANK, 0, 0]), joint("revolute", -1, 2, [GROUND_BAR, 0, 0])],
    loops: [joint("revolute", 1, 2, COUPLER_END)],
});

export const FOUR_BAR_SIZES = { crank: CRANK, ground: GROUND_BAR, coupler: COUPLER, rocker: ROCKER };

const LEGS = 6;
const legPoint = (leg: number, radius: number, spread: number, height: number): Vec3 => {
    const angle = (Math.floor(leg / 2) * 120 + (leg % 2 === 0 ? -spread : spread)) * TURN;
    return [radius * Math.cos(angle), radius * Math.sin(angle), height];
};

export const SIX_LEG_PLATFORM: MechanismModel = (() => {
    const legs = Array.from({ length: LEGS }, (_, leg) => ({ foot: legPoint(leg, 1, 15, 0), top: legPoint(leg, 0.6, 45, 1) }));
    const along = ({ foot, top }: { foot: Vec3, top: Vec3 }): Vec3 => [top[0] - foot[0], top[1] - foot[1], top[2] - foot[2]];
    return modelOf({
        links: 1 + 2 * LEGS, size: 2,
        joints: [
            joint("free", -1, 0, [0, 0, 1]),
            ...legs.flatMap((leg, at) => [joint("ball", -1, 1 + 2 * at, leg.foot), joint("slider", 1 + 2 * at, 2 + 2 * at, leg.foot, along(leg))]),
        ],
        loops: legs.map((leg, at) => joint("ball", 2 + 2 * at, 0, leg.top)),
    });
})();

export const LEG_VALUES = Array.from({ length: LEGS }, (_, leg) => 6 + leg * 4 + 3);
