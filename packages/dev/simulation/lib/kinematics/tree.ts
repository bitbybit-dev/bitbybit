import type { Base } from "@bitbybit-dev/base";
import { after, along, AT_REST, crossed, gapOf, inRadians, lengthOf, placeAfter, placedPoint, summed, times, turnAbout, turnedBy } from "./geometry";
import { GROUND } from "./kinematics.constants";
import type { AxisName, JointMotion, JointValue, LinkPlace, MechanismModel, MechanismTree, Placement, TreeJoint, TreeStep, ValueMove, ValuePart } from "./kinematics-types";

type Vec3 = Base.Vector3;

const STILL: Vec3 = [0, 0, 0];
const RADIANS_IN_A_DEGREE = inRadians(1);
const PARTS: Readonly<Record<JointMotion, readonly (readonly [ValuePart, AxisName])[]>> = {
    fastened: [],
    revolute: [["turn", "z"]],
    slider: [["slide", "z"]],
    cylindrical: [["turn", "z"], ["slide", "z"]],
    planar: [["slide", "x"], ["slide", "y"], ["turn", "z"]],
    ball: [["spin", "x"], ["spin", "y"], ["spin", "z"]],
    free: [["slide", "x"], ["slide", "y"], ["slide", "z"], ["spin", "x"], ["spin", "y"], ["spin", "z"]],
};

export const linkPlace = ({ links, ground = AT_REST }: Placement, link: number): LinkPlace => (link === GROUND ? ground : links[link]!);

export const movedPlacement = (placement: Placement, by: LinkPlace): Placement => ({ ...placement, ground: by, links: placement.links.map(place => placeAfter(by, place)) });

const unspunOf = (parts: readonly JointValue[]): Base.Quaternion | undefined => {
    const spin = parts.filter(({ part }) => part === "spin").reduce((turn, { axis, modelled }) => summed(turn, times(axis, modelled)), STILL);
    const angle = lengthOf(spin);
    return angle === 0 ? undefined : turnAbout(spin, -angle);
};

export const mechanismTree = (links: number, joints: readonly TreeJoint[]): MechanismTree => {
    const steps: TreeStep[] = [];
    const movedBy: (readonly number[])[] = Array.from({ length: links }, () => []);
    const moved = new Set(joints.map(({ child }) => child));
    const isPlaced = Array.from({ length: links }, (_, link) => !moved.has(link));
    let values = 0;
    const waiting = new Set(joints);
    for (let hasFound = true; hasFound;) {
        hasFound = false;
        for (const joint of waiting) {
            if (joint.parent === GROUND || isPlaced[joint.parent] === true) {
                const parts = PARTS[joint.motion].map(([part, axis], at): JointValue => ({ part, axis: joint.axes[axis], modelled: joint.modelled?.[at] ?? 0 }));
                steps.push({ joint, firstValue: values, values: parts, unspun: unspunOf(parts) });
                const carried = joint.parent === GROUND ? [] : movedBy[joint.parent]!;
                movedBy[joint.child] = parts.length === 0 ? carried : [...carried, ...parts.map((_, at) => values + at)];
                values += parts.length;
                isPlaced[joint.child] = true;
                waiting.delete(joint);
                hasFound = true;
            }
        }
    }
    return { links, values, steps, movedBy };
};

const turnRate = (turn: Vec3, angle: number, axis: Vec3): Vec3 => {
    if (angle === 0) {
        return axis;
    }
    const about = times(turn, 1 / angle);
    const radians = inRadians(angle);
    const across = crossed(about, axis);
    const half = Math.sin(radians / 2);
    return summed(summed(axis, times(across, 2 * half * half / radians)), times(crossed(about, across), 1 - Math.sin(radians) / radians));
};

const placeStep = ({ joint, firstValue, values: parts, unspun }: TreeStep, values: readonly number[], { links, moves }: Placement, parent: LinkPlace): void => {
    let center = joint.axes.origin;
    let turn = STILL;
    const turning: number[] = [];
    parts.forEach(({ part, axis, modelled }, at) => {
        const moved = times(axis, values[firstValue + at]! - (part === "spin" ? 0 : modelled));
        if (part === "slide") {
            center = summed(center, moved);
            moves[firstValue + at] = { turning: STILL, moving: turnedBy(parent.turn, axis) };
        } else {
            turn = summed(turn, moved);
            turning.push(at);
        }
    });
    const world = placedPoint(parent, center);
    const angle = lengthOf(turn);
    for (const at of turning) {
        const { axis } = parts[at]!;
        const rate = times(turnedBy(parent.turn, turning.length === 1 ? axis : turnRate(turn, angle, axis)), RADIANS_IN_A_DEGREE);
        moves[firstValue + at] = { turning: rate, moving: crossed(world, rate) };
    }
    const turned = angle === 0 ? parent.turn : after(parent.turn, turnAbout(turn, angle));
    const now = unspun === undefined ? turned : after(turned, unspun);
    links[joint.child] = { turn: now, move: gapOf(world, turnedBy(now, joint.axes.origin)) };
};

const standsAsBefore = ({ joint, firstValue, values: parts }: TreeStep, placement: Placement, before: Placement): boolean =>
    linkPlace(placement, joint.parent) === linkPlace(before, joint.parent) && parts.every((_, at) => placement.treeValues[firstValue + at] === before.treeValues[firstValue + at]);

export const placedTree = (tree: MechanismTree, treeValues: readonly number[], values: readonly number[], before?: Placement): Placement => {
    const moves = new Array<ValueMove>(tree.values);
    const placement: Placement = { values, treeValues, links: Array.from({ length: tree.links }, () => AT_REST), moves };
    for (const step of tree.steps) {
        const { joint: { parent, child }, firstValue, values: parts } = step;
        if (before !== undefined && standsAsBefore(step, placement, before)) {
            placement.links[child] = before.links[child]!;
            parts.forEach((_, at) => {
                moves[firstValue + at] = before.moves[firstValue + at]!;
            });
        } else {
            placeStep(step, treeValues, placement, linkPlace(placement, parent));
        }
    }
    return placement;
};

export const placedMechanism = ({ tree, follows }: MechanismModel, values: readonly number[], before?: Placement): Placement =>
    placedTree(tree, follows.map(({ source, ratio, shift }) => values[source]! * ratio + shift), values, before);

export const addMoveSlopes = ({ tree, follows }: MechanismModel, { moves }: Placement, link: number, turning: Vec3, moving: Vec3 | undefined, share: number, row: number[]): void => {
    for (const value of link === GROUND ? [] : tree.movedBy[link]!) {
        const { source, ratio } = follows[value]!;
        const move = moves[value]!;
        row[source] = row[source]! + share * ratio * (along(move.turning, turning) + (moving === undefined ? 0 : along(move.moving, moving)));
    }
};
