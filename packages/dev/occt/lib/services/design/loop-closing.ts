import type { BaseBitByBit } from "@bitbybit-dev/base";
import { englishList } from "@bitbybit-dev/base";
import type * as Simulation from "@bitbybit-dev/simulation/lib/api/inputs";
import { SimulationMechanisms } from "@bitbybit-dev/simulation/lib/api/services/mechanisms";
import type * as Inputs from "../../api/inputs";
import { assemblyMechanism } from "./assembly-mechanism";
import { moved, heldConnector, jointStandOf, targetOf } from "./joint-placement";
import type { Placing, StandingJoint } from "./joint-placement-types";
import { JOINT_MOVES } from "./joint-values";
import type { JointValueName, JointValues } from "./joint-values-types";
import { jointsBetween, linkedWith } from "./loop-chains";
import type { Apart, ClosedLoops, PlacedLevel, StandingValue } from "./loop-closing-types";
import { facingFrame, meetingFrame, movedFrame, tripleOf } from "./placement";
import type { Matrix } from "./placement";
import { DesignProblem, pointer } from "./problems";
import { formatNumber } from "./values";

type Reached = Simulation.Simulation.MechanismReach;
type Pose = Simulation.Simulation.MechanismPose;
type JointPose = Simulation.Simulation.JointPose;
type MechanismValue = Simulation.Simulation.MechanismValue;
type Target = Simulation.Simulation.MechanismTarget;

const mechanisms = new SimulationMechanisms();

const STARTS = 24;
const SHOWN_DIGITS = 4;
const SEEN_TURN = 1e-4;
const SEEN_SHARE = 1e-7;

const X_AXIS: Inputs.Base.Vector3 = [1, 0, 0];
const Z_AXIS: Inputs.Base.Vector3 = [0, 0, 1];

function valuesBetween(target: Inputs.Base.Frame, facing: Inputs.Base.Frame, names: readonly JointValueName[], base: BaseBitByBit): Partial<JointValues> {
    const seen = base.frame.frameToLocal({ parent: target, child: facing });
    const [x, y, offset] = seen.origin;
    const { axis, angle: turned } = base.transforms.quaternionToAxisAngle({ quaternion: base.transforms.quaternionFromFrame({ frame: seen }) });
    const [turnX, turnY, turnZ] = tripleOf(base.vector.mul({ vector: axis, scalar: turned }));
    const angle = base.vector.angleAroundAxis({ first: X_AXIS, second: seen.direction, axis: Z_AXIS }) ?? 0;
    const all: JointValues = { angle, offset, x, y, turnX, turnY, turnZ };
    return Object.fromEntries(names.map(name => [name, all[name]]));
}

function standingClosing(placing: Placing, level: PlacedLevel): StandingJoint | undefined {
    const { joint, path } = placing;
    const { placed, parameters, base, prefix, parent } = level;
    const ends = [{ component: joint.component, connector: joint.connector }, ...("component" in joint.to ? [joint.to] : [])];
    if (ends.some(({ component, connector }) => level.isLeftOut(component, connector))) {
        return undefined;
    }
    const own = heldConnector(placing, placed.get(joint.component)!);
    const { target, targetOn } = targetOf(placing, placed, parameters, base);
    const { values, limits } = jointStandOf(placing, parameters, base);
    const to = "component" in joint.to ? { to: `${prefix}${joint.to.component}` } : {};
    return {
        joint: { path: `${prefix}${joint.id}`, type: joint.type, component: `${prefix}${joint.component}`, ...to, ...values, limits, closesLoop: true },
        target, ...(targetOn === undefined ? {} : { targetOn }), connectorOn: own.on, ...(parent === undefined ? {} : { parent }), declaredAt: path,
        closing: { frame: meetingFrame(target, values, base), childFrame: facingFrame(own.frame, joint.flip === true, base), isOpen: true },
    };
}

const onOwnLevel = ({ parent, ...standing }: StandingJoint): StandingJoint => ({ ...standing, connectorOn: standing.joint.component, ...(standing.joint.to === undefined ? {} : { targetOn: standing.joint.to }) });

const shown = (value: number, base: BaseBitByBit): string => formatNumber(base.math.roundToSignificantDigits({ number: value, digits: SHOWN_DIGITS }));

function heldBackBy(standing: Iterable<StandingJoint>, { loops, reached }: ClosedLoops, { prefix }: PlacedLevel): string {
    const linked = new Set([...linkedWith(standing, loops)].map(({ joint }) => joint.path));
    const stopped = reached.stopped.filter(name => linked.has(name)).map(name => `"${name.slice(prefix.length)}"`);
    return stopped.length === 0 ? "" : `, with ${englishList(stopped)} at ${stopped.length === 1 ? "its limit" : "their limits"}`;
}

function apartOf({ frame, moved: held }: JointPose, type: StandingJoint["joint"]["type"], base: BaseBitByBit): Apart {
    const free = new Set<JointValueName>(JOINT_MOVES[type]);
    const { x = 0, y = 0, offset = 0, turnX = 0, turnY = 0, turnZ = 0 } = valuesBetween(frame, held, ["x", "y", "offset", "turnX", "turnY", "turnZ"], base);
    const leaning = base.vector.angleBetween({ first: frame.normal, second: held.normal });
    return {
        distance: base.vector.length({ vector: [free.has("x") ? 0 : x, free.has("y") ? 0 : y, free.has("offset") ? 0 : offset] }),
        angle: free.has("turnX") ? 0 : free.has("angle") ? leaning : base.vector.length({ vector: [turnX, turnY, turnZ] }),
    };
}

function reportOpen(level: PlacedLevel, closed: ClosedLoops): void {
    const { base } = level;
    const { closing, loops, pose } = closed;
    const poses = new Map(pose.joints.map(joint => [joint.name, joint]));
    const seen = SEEN_SHARE * pose.linkLength;
    closing.forEach(({ joint, declaredAt }, at) => {
        const stands = poses.get(joint.path);
        if (stands === undefined) {
            return;
        }
        const { distance, angle } = apartOf(stands, joint.type, base);
        const parts = [...(distance > seen ? [`${shown(distance, base)} apart`] : []), ...(angle > SEEN_TURN ? [`turned ${shown(angle, base)} degrees off`] : [])];
        if (parts.length > 0) {
            level.problem(declaredAt, `the loop does not close: its two sides stay ${parts.join(" and ")}${heldBackBy(loops[at]!, closed, level)}`);
        }
    });
}

function reportMoved(level: PlacedLevel, closed: ClosedLoops): void {
    const { values, reached } = closed;
    const standing = new Map(level.joints.map(joint => [joint.joint.path, joint]));
    const missed = values.flatMap((value, at) => (value.passive ? [] : [{ ...value, stands: reached.values[at]! }])).filter((_, at) => !reached.targets[at]!.reached);
    missed.forEach(({ joint, kind, modelled, stands }) => {
        const moved = standing.get(joint)!;
        level.problem(pointer(moved.declaredAt, kind), `the loops let "${joint.slice(level.prefix.length)}" stand at ${shown(stands, level.base)}, not at ${formatNumber(modelled)}${heldBackBy([moved], closed, level)}`);
    });
}

function standingValues(values: readonly MechanismValue[], reached: Reached, pose: Pose): StandingValue[] {
    const kept = new Set(values.filter(({ passive }) => !passive).filter((_, at) => reached.targets[at]!.reached));
    return values.map((value, at) => ({ ...value, stands: kept.has(value) ? value.modelled : pose.values[at]! }));
}

function settle(level: PlacedLevel, closing: readonly StandingJoint[], values: readonly StandingValue[], pose: Pose): void {
    const { base, components, joints, placed, prefix } = level;
    const places = new Map(pose.links.map(({ link, matrix }) => [link, matrix]));
    const isAsWritten = values.every(({ modelled, stands }) => modelled === stands);
    const moveOf = (component: string | undefined): Matrix | undefined => (isAsWritten || component === undefined ? undefined : places.get(component));
    const movedWith = (component: string | undefined, frame: Inputs.Base.Frame): Inputs.Base.Frame => {
        const move = moveOf(component);
        return move === undefined ? frame : movedFrame(move, frame, base);
    };
    components.forEach(component => {
        const move = moveOf(component.path);
        component.matrix = move === undefined ? component.matrix : base.transforms.combine({ transformation: [component.matrix, move] })[0]!;
    });
    [...placed].forEach(([id, connectors]) => {
        const move = moveOf(`${prefix}${id}`);
        placed.set(id, move === undefined ? connectors : moved(move, connectors, base));
    });
    joints.forEach(standing => {
        const own = values.flatMap(({ joint, kind, stands }): [string, number][] => (joint === standing.joint.path ? [[kind, stands]] : []));
        standing.joint = { ...standing.joint, ...Object.fromEntries(own) };
        standing.target = movedWith(standing.joint.to, standing.target);
    });
    closing.forEach(standing => {
        const { joint, closing: frames } = standing;
        const childFrame = movedWith(joint.component, frames!.childFrame);
        standing.target = movedWith(joint.to, standing.target);
        standing.closing = { frame: movedWith(joint.to, frames!.frame), childFrame, isOpen: !pose.closed };
        standing.joint = { ...joint, ...valuesBetween(standing.target, childFrame, JOINT_MOVES[joint.type], base) };
    });
}

function closingOn(placings: readonly Placing[], level: PlacedLevel): StandingJoint[] {
    return placings.flatMap(placing => {
        try {
            const standing = standingClosing(placing, level);
            return standing === undefined ? [] : [standing];
        } catch (error) {
            if (!(error instanceof DesignProblem)) {
                throw error;
            }
            level.problem(error.path, error.message);
            return [];
        }
    });
}

export function closeLoops(placings: readonly Placing[], level: PlacedLevel): StandingJoint[] {
    const { base } = level;
    const closing = closingOn(placings, level);
    if (closing.length === 0) {
        return closing;
    }
    const joints = [...level.joints, ...closing].map(onOwnLevel);
    const components = level.components.map(({ path, matrix }) => ({ path, matrix }));
    const mechanism = assemblyMechanism({ components, joints }, base);
    const { values } = mechanisms.inspect({ mechanism });
    const targets = values.flatMap(({ joint, kind, modelled, passive }): Target[] => (passive ? [] : [{ type: "value", joint, kind, value: modelled }]));
    const reached = mechanisms.reach({ mechanism, targets, attempts: STARTS });
    const pose = mechanisms.pose({ mechanism, values: reached.values });
    const movedBy = new Map(level.joints.map(joint => [joint.joint.component, joint]));
    const loops = closing.map(({ joint }) => jointsBetween(joint.component, joint.to, movedBy, standing => standing.joint.to));
    const closed = { closing, loops, values, reached, pose };
    if (!pose.closed) {
        reportOpen(level, closed);
    }
    reportMoved(level, closed);
    settle(level, closing, standingValues(values, reached, pose), pose);
    return closing;
}
