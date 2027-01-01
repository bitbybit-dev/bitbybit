import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import { AT_REST, axesAlong, base, frameOf, inDegrees, placeAfter, placeMatrix, times, turnAbout, turnedBy } from "../../kinematics/geometry";
import type { LinkPlace } from "../../kinematics/kinematics-types";
import type { KnownJoints, PlacedUrdf, PlacedUrdfJoint, UrdfJoint, UrdfLink, UrdfMotion, UrdfRobot } from "./urdf-types";
import { TOOL_ENDS } from "./urdf.constants";
import { isUsable } from "./urdf-info";
import { bodiesOf, frameOfPlace, shapesOf } from "./urdf-shapes";
import { jointsUnder, knownJoints } from "./urdf-tree";

type Joint = Simulation.MechanismJoint;

const TYPES: Readonly<Record<UrdfMotion, Joint["type"]>> = { turns: "revolute", slides: "slider", plane: "planar", ball: "ball", free: "free", none: "fastened" };

const TURNS_ANY_WAY: ReadonlySet<UrdfMotion> = new Set(["none", "ball", "free"]);

const inOwnUnit = ({ motion }: UrdfJoint, value: number): number => (motion === "turns" ? inDegrees(value) : value);

const ownValue = ({ limits: [least, most] = [-Infinity, Infinity] }: UrdfJoint): number => base.math.clamp({ number: 0, min: least, max: most });

const valueOf = ({ byName, leaders }: KnownJoints, joint: UrdfJoint): number => {
    const followed = leaders.get(joint.name);
    return followed === undefined ? ownValue(joint) : ownValue(byName.get(followed.joint)!) * followed.multiplier + followed.offset;
};

const movedBy = ({ motion, axis }: UrdfJoint, value: number): LinkPlace => {
    if (value === 0 || (motion !== "turns" && motion !== "slides")) {
        return AT_REST;
    }
    return motion === "turns" ? { ...AT_REST, turn: turnAbout(axis, inDegrees(value)) } : { ...AT_REST, move: times(base.vector.normalized({ vector: axis }) as Base.Vector3, value) };
};

const placed = ({ links, joints }: UrdfRobot, known: KnownJoints): PlacedUrdf => {
    const carried = new Set(joints.map(({ child }) => child));
    const under = jointsUnder(joints);
    const root = links.find(({ name }) => !carried.has(name))!.name;
    const places = new Map<string, LinkPlace>([[root, AT_REST]]);
    const stood: PlacedUrdfJoint[] = [];
    for (const [link, place] of places) {
        under.get(link)?.forEach(joint => {
            const [stands, value] = [placeAfter(place, joint.place), valueOf(known, joint)];
            stood.push({ ...joint, stands, value });
            places.set(joint.child, placeAfter(stands, movedBy(joint, value)));
        });
    }
    return { root, links: places, joints: stood };
};

const limitsOf = (joint: UrdfJoint): Pick<Joint, "limits"> => {
    const { motion, limits, speed, follows } = joint;
    const range = limits === undefined || follows !== undefined ? {} : { [motion === "turns" ? "angle" : "offset"]: limits.map(limit => inOwnUnit(joint, limit)) };
    const fastest = speed === undefined || follows !== undefined || (motion !== "turns" && motion !== "slides") ? {} : { speed: inOwnUnit(joint, speed) };
    const both = { ...range, ...fastest };
    return Object.keys(both).length === 0 ? {} : { limits: both };
};

const followsOf = (joint: UrdfJoint, { byName, leaders }: KnownJoints): Pick<Joint, "follows"> => {
    const followed = leaders.get(joint.name);
    if (followed === undefined) {
        return {};
    }
    const ratio = followed.multiplier * inOwnUnit(joint, 1) / inOwnUnit(byName.get(followed.joint)!, 1);
    return { follows: { joint: followed.joint, ratio, ...(followed.offset === 0 ? {} : { shift: inOwnUnit(joint, followed.offset) }) } };
};

const strengthOf = ({ motion, effort, damping, friction }: UrdfJoint, follows: boolean): Pick<Joint, "motor" | "damping" | "friction"> => (motion !== "turns" && motion !== "slides" ? {} : {
    ...(effort === undefined || follows ? {} : { motor: { force: effort } }), ...(damping === undefined ? {} : { damping }), ...(friction === undefined ? {} : { friction }),
});

const jointOf = (joint: PlacedUrdfJoint, known: KnownJoints): Joint => {
    const { name, motion, parent, child, axis, stands, value } = joint;
    const frame = TURNS_ANY_WAY.has(motion) ? frameOfPlace(stands) : frameOf(axesAlong(stands.move, turnedBy(stands.turn, axis)));
    return {
        name, type: TYPES[motion], parent, child, frame,
        ...(value === 0 || (motion !== "turns" && motion !== "slides") ? {} : { [motion === "turns" ? "angle" : "offset"]: inOwnUnit(joint, value) }), ...limitsOf(joint), ...followsOf(joint, known),
        ...strengthOf(joint, joint.follows !== undefined),
    };
};

const isCalled = (link: string, end: string): boolean => link === end || link.endsWith(`_${end}`) || link.endsWith(`-${end}`);

const toolOf = (ends: readonly string[], tip: string | undefined): string | undefined =>
    tip ?? TOOL_ENDS.map(end => ends.find(link => isCalled(link, end))).find(link => link !== undefined) ?? (ends.length === 1 ? ends[0] : undefined);

const connectorsOf = ({ root, links, joints }: PlacedUrdf, tip: string | undefined): Simulation.MechanismConnector[] => {
    const carrying = new Set(joints.map(({ parent }) => parent));
    const ends = [...links.keys()].filter(link => !carrying.has(link));
    const tool = toolOf(ends, tip);
    const at = (name: string, link: string): Simulation.MechanismConnector => ({ name, link, frame: frameOfPlace(links.get(link)!) });
    return [at("base", root), ...(tool === undefined ? [] : [at("tool", tool)]), ...ends.filter(link => link !== tool && link !== "base" && link !== "tool").map(link => at(link, link))];
};

const weightOf = ({ mass, middle, inertia }: UrdfLink, place: LinkPlace): Partial<Simulation.MechanismLink> => {
    if (mass === undefined) {
        return {};
    }
    const at = placeAfter(place, middle);
    const isKnown = inertia !== undefined && isUsable(inertia);
    return { mass, center: at.move, ...(isKnown ? { inertia: base.mesh.transformMassProperties({ properties: { volume: 0, mass, center: [0, 0, 0], inertia }, transformation: [placeMatrix(at)] }).inertia } : {}) };
};

const contactOf = ({ collisions }: UrdfLink, place: LinkPlace, isContactSaid: boolean): Pick<Simulation.MechanismLink, "contact"> => {
    const bodies = bodiesOf(collisions);
    return !isContactSaid || bodies.length !== collisions.length ? {} : { contact: bodies.length === 0 ? [] : [{ bodies, frame: frameOfPlace(place) }] };
};

const isBare = ({ shape, addOns }: Pick<Simulation.MechanismLink, "shape" | "addOns">): boolean => shape === undefined && addOns === undefined;

export const urdfMechanism = (robot: UrdfRobot, folder: string | undefined, tip: string | undefined): Simulation.Mechanism => {
    const known = knownJoints(robot.joints);
    const stood = placed(robot, known);
    const shaped = robot.links.map(link => ({ link, place: stood.links.get(link.name)!, shapes: shapesOf(link, stood.links.get(link.name)!, folder) }));
    const isShaped = shaped.some(({ shapes }) => !isBare(shapes));
    const isContactSaid = robot.links.some(({ collisions }) => collisions.length > 0);
    return {
        joints: stood.joints.map(joint => jointOf(joint, known)),
        connectors: connectorsOf(stood, tip),
        links: shaped.map(({ link, place, shapes }) => ({
            name: link.name, ...weightOf(link, place), ...shapes, ...contactOf(link, place, isContactSaid),
            ...(isShaped && isBare(shapes) && [...link.visuals, ...link.collisions].every(({ isHidden }) => isHidden) ? { hidden: true } : {}),
        })),
    };
};
