import type { Base } from "@bitbybit-dev/base";
import { axesAlong } from "../geometry";
import type { Axes, JointMotion, LinkMass, MechanismModel, SupportSide, TreeJoint } from "../kinematics-types";
import { joint, modelOf } from "./mechanisms";

type Vec3 = Base.Vector3;
type Range = readonly [number, number];

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const ANYWHERE: Range = [-Infinity, Infinity];
const BALL_VALUES = 3;

interface Part {
    readonly name: string;
    readonly on: string;
    readonly motion: JointMotion;
    readonly origin: Vec3;
    readonly axis: Vec3;
    readonly limits: readonly Range[];
    readonly mass: number;
    readonly center: Vec3;
}

const part = (name: string, on: string, motion: JointMotion, origin: Vec3, axis: Vec3, limits: readonly Range[], mass: number, center: Vec3): Part => ({ name, on, motion, origin, axis, limits, mass, center });

const side = (sign: 1 | -1, name: string): Part[] => {
    const at = (x: number, y: number, z: number): Vec3 => [x * sign, y, z];
    return [
        part(`${name} upper arm`, "chest", "ball", at(0.2, 1.4, 0), Z, [[-100, 170], [-90, 90], [-170, 100]], 2, at(0.2, 1.25, 0)),
        part(`${name} forearm`, `${name} upper arm`, "revolute", at(0.2, 1.1, 0), [-1, 0, 0], [[0, 145]], 1.2, at(0.2, 0.98, 0)),
        part(`${name} forearm turn`, `${name} forearm`, "revolute", at(0.2, 1, 0), Y, [[-85, 85]], 0.2, at(0.2, 0.9, 0)),
        part(`${name} wrist`, `${name} forearm turn`, "revolute", at(0.2, 0.86, 0), X, [[-70, 70]], 0.1, at(0.2, 0.85, 0)),
        part(`${name} hand`, `${name} wrist`, "revolute", at(0.2, 0.86, 0), Z, [[-25, 25]], 0.4, at(0.2, 0.8, 0)),
        part(`${name} thigh`, "pelvis", "ball", at(0.1, 0.9, 0), Z, [[-120, 30], [-45, 45], [-45, 45]], 7, at(0.1, 0.72, 0)),
        part(`${name} shin`, `${name} thigh`, "revolute", at(0.1, 0.5, 0), X, [[0, 150]], 3.5, at(0.1, 0.32, 0)),
        part(`${name} ankle`, `${name} shin`, "revolute", at(0.1, 0.08, 0), X, [[-50, 30]], 0.2, at(0.1, 0.08, 0)),
        part(`${name} foot`, `${name} ankle`, "revolute", at(0.1, 0.08, 0), Z, [[-20, 20]], 1, at(0.1, 0.03, 0.05)),
    ];
};

const PARTS: readonly Part[] = [
    part("pelvis", "", "free", [0, 0.95, 0], Z, Array.from({ length: 6 }, () => ANYWHERE), 10, [0, 0.95, 0]),
    part("chest", "pelvis", "ball", [0, 1.05, 0], Z, [[-30, 60], [-45, 45], [-30, 30]], 20, [0, 1.25, 0]),
    part("neck", "chest", "revolute", [0, 1.5, 0], Y, [[-80, 80]], 0.5, [0, 1.52, 0]),
    part("head", "neck", "revolute", [0, 1.55, 0], X, [[-40, 40]], 4.5, [0, 1.62, 0.02]),
    ...side(1, "left"),
    ...side(-1, "right"),
];

const linkOf = (name: string): number => PARTS.findIndex(({ name: own }) => own === name);
const joints: readonly TreeJoint[] = PARTS.map(({ motion, on, origin, axis }, link) => joint(motion, linkOf(on), link, origin, axis));
const masses: readonly LinkMass[] = PARTS.map(({ mass, center }, link) => ({ link, mass, center }));
const SOLE = 0.12;
const HALF_STANCE = 0.14;
const BEHIND = 0.04;

export const HUMANOID: MechanismModel = (() => {
    const model = modelOf({ joints, links: PARTS.length, size: 1.7, masses });
    const ranges = model.tree.steps.flatMap(({ joint: { child, motion }, values }) => {
        const { limits } = PARTS[child]!;
        return motion === "free" || values.length === BALL_VALUES || values.length === 1 ? limits : [];
    });
    return {
        ...model,
        least: ranges.map(([low]) => low),
        most: ranges.map(([, high]) => high),
    };
})();

export const HUMANOID_LINKS = { leftHand: linkOf("left hand"), rightHand: linkOf("right hand"), leftFoot: linkOf("left foot"), rightFoot: linkOf("right foot"), head: linkOf("head") };

export const HUMANOID_FRAMES: Readonly<Record<keyof typeof HUMANOID_LINKS, Axes>> = {
    leftHand: axesAlong([0.2, 0.75, 0], Z),
    rightHand: axesAlong([-0.2, 0.75, 0], Z),
    leftFoot: axesAlong([0.1, 0, 0], Y),
    rightFoot: axesAlong([-0.1, 0, 0], Y),
    head: axesAlong([0, 1.7, 0], Z),
};

export const HUMANOID_SUPPORT: readonly SupportSide[] = [
    { normal: [1, 0, 0], offset: -HALF_STANCE },
    { normal: [-1, 0, 0], offset: -HALF_STANCE },
    { normal: [0, 0, 1], offset: -BEHIND },
    { normal: [0, 0, -1], offset: -SOLE },
];
