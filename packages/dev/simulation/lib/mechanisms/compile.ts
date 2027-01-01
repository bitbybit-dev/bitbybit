import type { Simulation } from "../api/inputs/simulation-inputs";
import { axesOf, base, distanceOf } from "../kinematics/geometry";
import { GROUND, HALF_TURN } from "../kinematics/kinematics.constants";
import { heldBack } from "../kinematics/held-back";
import type { FollowedValue, MechanismModel, MechanismTask, ReachSettings, TreeJoint } from "../kinematics/kinematics-types";
import { mechanismTree } from "../kinematics/tree";
import { mechanismIssues } from "./check";
import { refuseIssues } from "./check-values";
import { fastestOf, followersOf, roomOf } from "./joint-limits";
import type { CompiledMechanism, ConnectorAxes, JointAxes, JointValueName, LinkLook, NamedAxes, OwnValue, SwingLimit } from "./mechanism-types";
import { ANGLES, JOINT_VALUES } from "./mechanisms.constants";

type Joint = Simulation.MechanismJoint;

const TURN_PACE = base.math.radToDeg({ number: 1 });

const modelledAt = (joint: Joint, name: JointValueName): number => joint[name] ?? 0;

const hasOwnValues = ({ follows, closesLoop }: Joint): boolean => follows === undefined && closesLoop !== true;

const ownValuesOf = (joints: readonly Joint[]): OwnValue[] => {
    const followers = followersOf(joints);
    return joints.filter(hasOwnValues).flatMap(joint => JOINT_VALUES[joint.type].map((kind): OwnValue => {
        const [least, most] = roomOf(joint, kind, followers);
        return { joint: joint.name, kind, modelled: modelledAt(joint, kind), isPassive: joint.passive === true, least: Math.min(least, most), most, fastest: fastestOf(joint, followers) };
    }));
};

const drivenOf = (values: readonly OwnValue[]): number[] =>
    (values.some(({ isPassive }) => isPassive) ? values.flatMap(({ isPassive }, at) => (isPassive ? [] : [at])) : []);

const firstValues = (values: readonly OwnValue[]): ReadonlyMap<string, number> => {
    const first = new Map<string, number>();
    values.forEach(({ joint }, at) => first.set(joint, first.get(joint) ?? at));
    return first;
};

const followedValue = ({ name, follows }: Joint, at: number, first: ReadonlyMap<string, number>): FollowedValue => {
    const source = first.get(follows?.joint ?? name)!;
    return follows === undefined ? { source: source + at, ratio: 1, shift: 0 } : { source, ratio: follows.ratio ?? 1, shift: follows.shift ?? 0 };
};

const reachOf = (places: readonly NamedAxes[]): Pick<MechanismModel, "size" | "farthest"> => {
    if (places.length === 0) {
        return { size: 0, farthest: 0 };
    }
    const { min, max } = base.point.boundingBoxOfPoints({ points: places.map(({ axes }) => axes.origin) });
    return { size: distanceOf(min, max), farthest: Math.max(...min.map(Math.abs), ...max.map(Math.abs)) };
};

export const turningSize = ({ model: { tree, size }, joints, connectors }: CompiledMechanism): number => {
    const isTurn = tree.steps.flatMap(({ values }) => values.map(({ part }) => part !== "slide"));
    const isTurned = (link: number): boolean => link !== GROUND && tree.movedBy[link]!.some(value => isTurn[value]);
    return isTurn.includes(true) ? reachOf([...joints.filter(({ child }) => isTurned(child)), ...connectors.filter(({ link }) => isTurned(link))]).size || size : Infinity;
};

export const compiled = (mechanism: Simulation.Mechanism): CompiledMechanism => {
    refuseIssues(mechanismIssues(mechanism), "mechanism");
    return compiledSound(mechanism);
};

export const compiledSound = (mechanism: Simulation.Mechanism): CompiledMechanism => {
    const { joints: given, connectors: named = [], links: weighed = [], unit } = mechanism;
    const links = [...new Set([...given.map(({ child }) => child), ...weighed.map(({ name }) => name)])];
    const indexOf = new Map(links.map((name, at) => [name, at]));
    const byTreeJoint = new Map<TreeJoint, Joint>();
    const loops: TreeJoint[] = [];
    const joints = given.map((joint): JointAxes => {
        const axes = axesOf(joint.frame);
        const parent = joint.parent === undefined ? GROUND : indexOf.get(joint.parent)!;
        const child = indexOf.get(joint.child)!;
        const closesLoop = joint.closesLoop === true;
        const childAxes = joint.childFrame === undefined ? axes : axesOf(joint.childFrame);
        const treeJoint: TreeJoint = { motion: joint.type, parent, child, axes, childAxes, modelled: JOINT_VALUES[joint.type].map(name => modelledAt(joint, name)) };
        if (closesLoop) {
            loops.push(treeJoint);
        } else {
            byTreeJoint.set(treeJoint, joint);
        }
        return { name: joint.name, type: joint.type, link: parent, child, closesLoop, axes, childAxes, isPassive: joint.passive === true };
    });
    const connectors = named.map(({ name, link, frame, fingers, sideways }): ConnectorAxes => ({ name, link: indexOf.get(link)!, axes: axesOf(frame), ...(fingers === undefined ? {} : { fingers: fingers.joint }), ...(sideways === undefined ? {} : { sideways }) }));
    const tree = mechanismTree(links.length, [...byTreeJoint.keys()]);
    const values = ownValuesOf(given);
    const first = firstValues(values);
    const follows = tree.steps.flatMap(({ joint }) => {
        const own = byTreeJoint.get(joint)!;
        return JOINT_VALUES[own.type].map((_, at) => followedValue(own, at, first));
    });
    const swings = tree.steps.flatMap(({ joint, firstValue }): SwingLimit[] => {
        const { name, type, limits } = byTreeJoint.get(joint)!;
        const firstTurn = firstValue + JOINT_VALUES[type].indexOf("turnX");
        return limits?.swing === undefined || limits.swing >= HALF_TURN ? [] : [{ joint: name, most: limits.swing, firstValue: firstTurn, values: ["turnX", "turnY", "turnZ"].map((_, at) => follows[firstTurn + at]!.source) }];
    });
    const { size: spread, farthest } = reachOf([...joints.filter(({ type, closesLoop }) => type !== "fastened" || closesLoop), ...connectors]);
    const size = spread || 1;
    return {
        links, values, connectors, joints, swings, ...(unit === undefined ? {} : { unit }),
        hidden: new Set(weighed.filter(({ hidden }) => hidden).map(({ name }) => name)),
        looks: new Map(weighed.filter(({ hidden }) => !hidden).map(({ name, shape, addOns = [] }): [string, LinkLook] => [name, { ...(shape === undefined ? {} : { shape }), ...(addOns.length === 0 ? {} : { addOns }) }])),
        model: {
            tree, follows, values: values.length, loops, driven: drivenOf(values), spinLimits: swings, size, farthest,
            least: values.map(({ least }) => least), most: values.map(({ most }) => most),
            paces: values.map(({ kind }) => (ANGLES.has(kind) ? TURN_PACE : size)),
            masses: weighed.flatMap(({ name, mass = 0, center }) => (mass > 0 && center !== undefined ? [{ link: indexOf.get(name)!, mass, center }] : [])),
        },
    };
};

const swungTo = ({ values }: SwingLimit, found: readonly number[]): number => base.vector.norm({ vector: values.map(at => found[at]!) });

export const atLimits = (own: CompiledMechanism, found: readonly number[], slack: number): string[] => {
    const { model: { paces }, values, swings } = own;
    const isAt = (at: number, end: number): boolean => Math.abs(found[at]! - end) <= slack * paces[at]!;
    const ended = values.filter(({ least, most }, at) => isAt(at, least) || isAt(at, most)).map(({ joint }) => joint);
    const swung = swings.filter(swing => swungTo(swing, found) >= swing.most - slack * TURN_PACE).map(({ joint }) => joint);
    return [...new Set([...ended, ...swung])];
};

export const beyondLimits = ({ model: { paces }, values, swings }: CompiledMechanism, asked: readonly number[], slack: number): string[] => {
    const further = values.filter(({ least, most }, at) => Math.max(least - asked[at]!, asked[at]! - most) > slack * paces[at]!).map(({ joint }) => joint);
    const swung = swings.filter(swing => swungTo(swing, asked) > swing.most + slack * TURN_PACE).map(({ joint }) => joint);
    return [...new Set([...further, ...swung])];
};

export const stoppedJoints = ({ model, values, swings }: CompiledMechanism, tasks: readonly MechanismTask[], found: readonly number[], support?: ReachSettings["support"]): string[] => {
    const held = heldBack(model, tasks, found, support);
    return [...new Set([...held.values.map(at => values[at]!.joint), ...held.swings.map(at => swings[at]!.joint)])];
};
