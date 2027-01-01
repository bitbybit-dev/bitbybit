import type { BaseBitByBit } from "@bitbybit-dev/base";
import type * as Simulation from "@bitbybit-dev/simulation/lib/api/inputs";
import type * as Inputs from "../../api/inputs";
import type { CarriedComponent, MechanismSource } from "./assembly-mechanism-types";
import type { StandingJoint } from "./joint-placement-types";
import { JOINT_MOVES } from "./joint-values";
import type { JointValueName, JointValues } from "./joint-values-types";
import { meetingFrame } from "./placement";

type Mechanism = Simulation.Simulation.Mechanism;
type MechanismJoint = Simulation.Simulation.MechanismJoint;
type MechanismLink = Simulation.Simulation.MechanismLink;

const closesLoop = ({ joint }: StandingJoint): boolean => joint.closesLoop === true;

const carrierOf = ({ targetOn, parent }: StandingJoint): string | undefined => targetOn ?? parent;

function heldJoints(components: readonly CarriedComponent[], movedBy: ReadonlyMap<string, StandingJoint>): ReadonlySet<StandingJoint> {
    const parents = new Map(components.map(({ path, parent }) => [path, parent]));
    const held = new Set<StandingJoint>();
    for (const { joint: { component }, connectorOn } of movedBy.values()) {
        let path: string | undefined = connectorOn;
        while (path !== undefined && path !== component) {
            const joint = movedBy.get(path);
            if (joint !== undefined) {
                held.add(joint);
            }
            path = joint === undefined ? parents.get(path) : carrierOf(joint);
        }
    }
    return held;
}

const isTurnedWithItsJoint = ({ type }: StandingJoint["joint"]): boolean => type !== "planar" && type !== "ball";

const pivotOf = ({ joint, target }: StandingJoint, base: BaseBitByBit): Inputs.Base.Frame => {
    const { angle, offset, x = 0, y = 0 } = joint;
    return meetingFrame(target, { offset, x, y, angle: isTurnedWithItsJoint(joint) ? angle : 0 }, base);
};

const carriedBy = (carrier: string | undefined): Pick<MechanismJoint, "parent"> => (carrier === undefined ? {} : { parent: carrier });

const valuesOf = ({ joint }: StandingJoint): Partial<JointValues> =>
    Object.fromEntries(JOINT_MOVES[joint.type].flatMap((name): [JointValueName, number][] => (joint[name] === undefined || joint[name] === 0 ? [] : [[name, joint[name]]])));

const waysOf = (standing: StandingJoint): Partial<MechanismJoint> => {
    const { joint: { limits, passive } } = standing;
    return { ...valuesOf(standing), ...(Object.keys(limits).length === 0 ? {} : { limits }), ...(passive === true ? { passive } : {}) };
};

const inPlace = (component: string): string => `${component} in place`;

const treeJoint = (standing: StandingJoint, isHeld: boolean, base: BaseBitByBit): MechanismJoint => {
    const { path, type, component } = standing.joint;
    const own = { name: standing.isReplica === true ? inPlace(component) : path, ...carriedBy(carrierOf(standing)), child: component, frame: pivotOf(standing, base) };
    return isHeld ? { ...own, type: "fastened" } : { ...own, type, ...waysOf(standing) };
};

const standingJoint = ({ path, parent, matrix }: CarriedComponent, base: BaseBitByBit): MechanismJoint =>
    ({ name: inPlace(path), type: "fastened", ...carriedBy(parent), child: path, frame: base.frame.fromMatrix({ transformation: [matrix] }) });

const closingJoint = (standing: StandingJoint): MechanismJoint => {
    const { joint: { path, type }, connectorOn } = standing;
    const { frame, childFrame, isOpen } = standing.closing!;
    return { name: path, type, ...carriedBy(carrierOf(standing)), child: connectorOn, frame, closesLoop: true, ...(isOpen ? { childFrame } : {}) };
};

const knownLinks = (components: readonly CarriedComponent[]): MechanismLink[] =>
    components.flatMap(({ path, weight, isGroup }) => (weight === undefined && isGroup !== true ? [] : [{ name: path, ...weight, ...(isGroup === true ? { hidden: true } : {}) }]));

export function assemblyMechanism({ components, joints, connectors = [], unit }: MechanismSource, base: BaseBitByBit): Mechanism {
    const movedBy = new Map(joints.filter(joint => !closesLoop(joint)).map(joint => [joint.joint.component, joint]));
    const held = heldJoints(components, movedBy);
    const links = knownLinks(components);
    const named = connectors.map(({ name, on, frame }) => ({ name, link: on, frame }));
    return {
        joints: [
            ...components.filter(({ path }) => !movedBy.has(path)).map(component => standingJoint(component, base)),
            ...[...movedBy.values()].map(joint => treeJoint(joint, held.has(joint), base)),
            ...joints.filter(closesLoop).map(closingJoint),
        ],
        ...(named.length === 0 ? {} : { connectors: named }),
        ...(links.length === 0 ? {} : { links }),
        ...(unit === undefined ? {} : { unit }),
    };
}
