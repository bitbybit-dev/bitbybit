import type { Base } from "@bitbybit-dev/base";
import type { ValuesNow } from "../cells/cell-types";
import { after, along, AT_REST, gapOf, inDegrees, lengthOf, placedPoint, summed, times, turnAbout, turnedBy, turnVectorOf } from "../kinematics/geometry";
import type { LinkPlace, TreeStep } from "../kinematics/kinematics-types";
import { standardOf } from "./motors";
import { turnBack } from "./places";
import type { Motor, PhysicalScene } from "./physics-types";

type Vec3 = Base.Vector3;

const STILL: Vec3 = [0, 0, 0];

const turnOf = (turned: Vec3): Base.Quaternion => (lengthOf(turned) === 0 ? AT_REST.turn : turnAbout(turned, lengthOf(turned)));

const spinOf = ({ values }: TreeStep, of: (at: number) => number): Vec3 => values.reduce((turned, { part, axis }, at) => (part === "spin" ? summed(turned, times(axis, of(at))) : turned), STILL);

const zeroTurn = ({ unspun = AT_REST.turn }: TreeStep): Base.Quaternion => unspun;

export const unturnedPlace = (step: TreeStep): LinkPlace => {
    const { joint: { axes: { origin } }, unspun } = step;
    return unspun === undefined ? AT_REST : { turn: unspun, move: gapOf(origin, turnedBy(unspun, origin)) };
};

export const ballTurn = (step: TreeStep, now: readonly number[]): Base.Quaternion => {
    const zero = zeroTurn(step);
    return after(turnBack(zero), after(turnOf(spinOf(step, at => now[at]!)), zero));
};

const spinValues = (step: TreeStep, relative: Base.Quaternion): number[] => {
    const turned = turnVectorOf(after(relative, turnBack(zeroTurn(step))));
    return step.values.flatMap(({ part, axis }) => (part === "spin" ? [inDegrees(along(turned, axis))] : []));
};

export const ballValues = (step: TreeStep, turn: Base.Quaternion): number[] => spinValues(step, after(zeroTurn(step), turn));

export const freeValues = (step: TreeStep, relative: LinkPlace): number[] => {
    const { origin } = step.joint.axes;
    const moved = gapOf(placedPoint(relative, origin), origin);
    return [...step.values.flatMap(({ part, axis, modelled }) => (part === "slide" ? [along(moved, axis) + modelled] : [])), ...spinValues(step, relative.turn)];
};

export const controlsOf = ({ nodes, pieces, perMeter }: PhysicalScene, motors: readonly Motor[], values: ValuesNow): number[] => motors.map(({ object, value, node, kind }) => {
    const { joint } = nodes[node]!;
    const now = values.get(object)!;
    if (joint!.axes.type !== "ball") {
        return now[value]! * standardOf(kind, perMeter);
    }
    const { step } = joint!;
    const first = pieces.get(object)!.own.model.follows[step.firstValue]!.source;
    return along(turnVectorOf(ballTurn(step, step.values.map((_, at) => now[first + at]!))), step.values[value - first]!.axis);
});
