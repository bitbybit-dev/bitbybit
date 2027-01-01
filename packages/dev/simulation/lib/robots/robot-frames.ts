import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { base } from "../kinematics/geometry";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { movedMechanism, ON_THE_GROUND } from "../mechanisms/moved";

type Joint = Simulation.MechanismJoint;

export const FRONT: Base.Vector3 = [1, 0, 0];
export const LEFT: Base.Vector3 = [0, 1, 0];
export const RIGHT: Base.Vector3 = [0, -1, 0];
export const UP: Base.Vector3 = [0, 0, 1];
export const DOWN: Base.Vector3 = [0, 0, -1];

export const SIDEWAYS = [LEFT, RIGHT] as const;

export const ENDS = [-1, 1] as const;

export const SIDES = [["left", 1], ["right", -1]] as const;

export const frameAt = (origin: Base.Point3, normal: Base.Vector3, direction: Base.Vector3): Base.Frame => ({ origin, normal, direction });

const TURNED_OVER: ReadonlySet<Joint["type"]> = new Set(["revolute", "ball", "planar"]);
const TURNED_AROUND: ReadonlySet<Joint["type"]> = new Set(["revolute", "ball"]);
const OTHER_WAY: Readonly<Partial<Record<Joint["type"], readonly ("angle" | "y" | "turnX" | "turnZ")[]>>> = { cylindrical: ["angle"], free: ["y", "turnX", "turnZ"] };

const across = ([x, y, z]: Base.Vector3): Base.Vector3 => [x, -y, z];

const opposite = (vector: Base.Vector3): Base.Vector3 => base.vector.neg({ vector }) as Base.Vector3;

export const mirroredFrame = ({ origin, normal, direction }: Base.Frame): Base.Frame => frameAt(across(origin), across(normal), across(direction));

const mirroredJointFrame = (type: Joint["type"], frame: Base.Frame): Base.Frame => {
    const { origin, normal, direction } = mirroredFrame(frame);
    return frameAt(origin, TURNED_OVER.has(type) ? opposite(normal) : normal, TURNED_AROUND.has(type) ? opposite(direction) : direction);
};

const negated = (value: number): number => (value === 0 ? 0 : -value);

const mirroredValues = ({ limits, ...joint }: Joint): Partial<Joint> => {
    const names = OTHER_WAY[joint.type] ?? [];
    const ranges = names.flatMap(name => (name === "turnX" || name === "turnZ" || limits?.[name] === undefined ? [] : [[name, [negated(limits[name][1]), negated(limits[name][0])]] as const]));
    return {
        ...Object.fromEntries(names.flatMap(name => (joint[name] === undefined ? [] : [[name, negated(joint[name])]]))),
        ...(limits === undefined ? {} : { limits: { ...limits, ...Object.fromEntries(ranges) } }),
    };
};

const mirroredJoint = (joint: Joint): Joint => ({
    ...joint, frame: mirroredJointFrame(joint.type, joint.frame), ...mirroredValues(joint),
    ...(joint.childFrame === undefined ? {} : { childFrame: mirroredJointFrame(joint.type, joint.childFrame) }),
});

const mirroredShape = <Shape extends Simulation.LinkShape>(shape: Shape): Shape => ({ ...shape, frame: mirroredFrame(shape.frame), mirrored: shape.mirrored !== true });

const mirroredRobot = ({ joints, connectors = [], links = [], ...robot }: Simulation.Mechanism): Simulation.Mechanism => ({
    ...robot,
    joints: joints.map(mirroredJoint),
    connectors: connectors.map(connector => ({ ...connector, frame: mirroredFrame(connector.frame) })),
    links: links.map(({ center, inertia, shape, contact, addOns, ...link }) => ({
        ...link,
        ...(center === undefined ? {} : { center: across(center) }),
        ...(inertia === undefined ? {} : { inertia: { ...inertia, xy: negated(inertia.xy), yz: negated(inertia.yz) } }),
        ...(shape === undefined ? {} : { shape: mirroredShape(shape) }),
        ...(contact === undefined ? {} : { contact: contact.map(mirroredShape) }),
        ...(addOns === undefined ? {} : { addOns: addOns.map(mirroredShape) }),
    })),
});

export const ownOf = (stood: Simulation.Mechanism): Resolved.Simulation.CreateMechanismDto => movedMechanism(stood, ON_THE_GROUND, OWN_FRAME);

export const standing = (robot: Simulation.Mechanism, frame: Base.Frame = ON_THE_GROUND, isMirrored = false): Resolved.Simulation.CreateMechanismDto =>
    movedMechanism(isMirrored ? mirroredRobot(robot) : robot, OWN_FRAME, frame);
