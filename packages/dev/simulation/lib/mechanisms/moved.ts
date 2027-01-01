import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { base } from "../kinematics/geometry";
import { isUnit } from "./units";

type Mechanism = Simulation.Mechanism;
type MovedParts = Resolved.Simulation.CreateMechanismDto;

const { frame: frames, mesh } = base;

export const ON_THE_GROUND: Base.Frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };

const kept = (name: string): string => name;

const statedUnit = (...mechanisms: Mechanism[]): Pick<MovedParts, "unit"> => {
    const unit = mechanisms.map(({ unit: own }) => own).find(isUnit);
    return unit === undefined ? {} : { unit };
};

export const movedMechanism = (mechanism: Mechanism, from: Base.Frame, to: Base.Frame, named: (name: string) => string = kept): MovedParts => {
    const { joints, connectors = [], links = [] } = mechanism;
    const placed = (child: Base.Frame): Base.Frame => frames.frameToWorld({ child: frames.frameToLocal({ child, parent: from }), parent: to });
    const placedPoint = (point: Base.Point3): Base.Point3 => frames.pointToWorld({ frame: to, point: frames.pointToLocal({ frame: from, point }) });
    const turned = (inertia: Base.InertiaTensor): Base.InertiaTensor => mesh.transformMassProperties({ properties: { volume: 0, mass: 0, center: [0, 0, 0], inertia }, transformation: frames.matrixFromTo({ from, to }) }).inertia;
    const placedShape = <Shape extends Simulation.LinkShape>(shape: Shape): Shape => ({ ...shape, frame: placed(shape.frame) });
    return {
        joints: joints.map(joint => ({
            ...joint, name: named(joint.name), child: named(joint.child), frame: placed(joint.frame),
            ...(joint.childFrame === undefined ? {} : { childFrame: placed(joint.childFrame) }),
            ...(joint.parent === undefined ? {} : { parent: named(joint.parent) }),
            ...(joint.follows === undefined ? {} : { follows: { ...joint.follows, joint: named(joint.follows.joint) } }),
        })),
        connectors: connectors.map(({ name, link, frame, fingers, ...connector }) => ({
            name: named(name), link: named(link), frame: placed(frame), ...connector, ...(fingers === undefined ? {} : { fingers: { ...fingers, joint: named(fingers.joint) } }),
        })),
        links: links.map(link => ({
            ...link, name: named(link.name),
            ...(link.center === undefined ? {} : { center: placedPoint(link.center) }),
            ...(link.inertia === undefined ? {} : { inertia: turned(link.inertia) }),
            ...(link.shape === undefined ? {} : { shape: placedShape(link.shape) }),
            ...(link.contact === undefined ? {} : { contact: link.contact.map(placedShape) }),
            ...(link.addOns === undefined ? {} : { addOns: link.addOns.map(addOn => ({ ...placedShape(addOn), name: named(addOn.name) })) }),
        })),
        ...statedUnit(mechanism),
    };
};

export const areFitting = ({ fits }: Simulation.MechanismConnector, { fits: other }: Simulation.MechanismConnector): boolean => fits === undefined || other === undefined || fits === other;

const refuseSame = (what: string, own: readonly string[], added: readonly string[]): void => {
    const same = added.find(name => own.includes(name));
    if (same !== undefined) {
        throw new InputError(`\`mechanism\` and \`mounted\` both have ${what} named \`${same}\`; give a \`prefix\` that sets the names of \`mounted\` apart.`, "prefix");
    }
};

export const linksOf = ({ joints, connectors = [], links = [] }: Mechanism): string[] => [...new Set([
    ...joints.flatMap(({ parent, child }) => (parent === undefined ? [child] : [parent, child])), ...connectors.map(({ link }) => link), ...links.map(({ name }) => name),
])];

export const addOnsOf = ({ links = [] }: Mechanism): string[] => links.flatMap(({ addOns = [] }) => addOns.map(({ name }) => name));

export const movedLinks = ({ joints }: Mechanism): ReadonlySet<string> => new Set(joints.filter(({ closesLoop }) => closesLoop !== true).map(({ child }) => child));

export const isLooseJoint = ({ type, parent }: Simulation.MechanismJoint): boolean => type === "free" && parent === undefined;

export const looseLinks = ({ joints }: Mechanism): ReadonlySet<string> => new Set(joints.filter(isLooseJoint).map(({ child }) => child));

export const mountedMechanism = (mechanism: Mechanism, on: Simulation.MechanismConnector, mounted: Mechanism, by: Simulation.MechanismConnector, prefix: string): MovedParts => {
    const named = (name: string): string => `${prefix}${name}`;
    const moving = movedLinks(mounted);
    if (moving.has(by.link)) {
        throw new InputError(`\`by\` names \`${by.name}\`, which is on \`${by.link}\`, a link that moves; choose a connector on a link of \`mounted\` that stands still.`, "by");
    }
    if (!areFitting(on, by)) {
        throw new InputError(`\`${by.name}\` of \`mounted\` fits \`${by.fits}\`, and \`${on.name}\` of \`mechanism\` fits \`${on.fits}\`: they do not go together.`, "mounted");
    }
    const { joints, connectors, links } = movedMechanism(mounted, by.frame, on.frame, named);
    const still = linksOf(mounted).filter(link => !moving.has(link)).map((link): Simulation.MechanismJoint => ({ name: named(`${link} mount`), type: "fastened", parent: on.link, child: named(link), frame: on.frame }));
    const added = [...still, ...joints.map(joint => ({ ...joint, parent: joint.parent ?? on.link }))];
    const carried = connectors.filter(({ name }) => name !== named(by.name));
    const isTakenOver = carried.some(({ name }) => name === on.name);
    const own = mechanism.connectors!.filter(({ name }) => !(isTakenOver && name === on.name));
    refuseSame("a joint", mechanism.joints.map(({ name }) => name), added.map(({ name }) => name));
    refuseSame("a link", linksOf(mechanism), linksOf(mounted).map(named));
    refuseSame("a connector", own.map(({ name }) => name), carried.map(({ name }) => name));
    refuseSame("an add-on", addOnsOf(mechanism), addOnsOf(mounted).map(named));
    return { joints: [...mechanism.joints, ...added], connectors: [...own, ...carried], links: [...(mechanism.links ?? []), ...links], ...statedUnit(mechanism, mounted) };
};
