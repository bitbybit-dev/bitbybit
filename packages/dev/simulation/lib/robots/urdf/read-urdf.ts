import type { Base, Inputs } from "@bitbybit-dev/base";
import { InputError, isFiniteNumber } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import { AT_REST, base, inDegrees, lengthOf } from "../../kinematics/geometry";
import type { LinkPlace } from "../../kinematics/kinematics-types";
import { say } from "../../mechanisms/check-values";
import type { Issues } from "../../mechanisms/mechanism-types";
import { TRIPLE } from "../../mechanisms/mechanisms.constants";
import type { UrdfFollows, UrdfJoint, UrdfLink, UrdfPiece, UrdfRobot } from "./urdf-types";
import { boxBody, capsuleBody, cylinderBody } from "./urdf-bodies";
import { BRIGHTEST, MOTIONS, RGBA } from "./urdf.constants";

type Element = Inputs.Text.XmlElement;
type Vec3 = Base.Vector3;
type Look = Pick<UrdfPiece, "color" | "isHidden">;
type Colors = ReadonlyMap<string, Look>;

const ALONG_X: Vec3 = [1, 0, 0];
const PLAIN: Look = { color: undefined, isHidden: false };

const childOf = (element: Element | undefined, name: string): Element | undefined => element?.children.find(child => child.name === name);

const childrenOf = ({ children }: Element, name: string): Element[] => children.filter(child => child.name === name);

const nameOf = (issues: Issues, element: Element | undefined, attribute: string, where: string): string => {
    const name = element?.attributes[attribute]?.trim() ?? "";
    if (name === "") {
        say(issues, where, `has no \`${attribute}\``);
    }
    return name;
};

const numbersIn = (issues: Issues, element: Element | undefined, attribute: string, count: number, where: string): number[] | undefined => {
    const written = element?.attributes[attribute]?.trim();
    if (written === undefined || written === "") {
        return undefined;
    }
    const parts = written.split(/[\s,]+/);
    const numbers = parts.map(Number);
    if (numbers.length !== count || parts.includes("") || !numbers.every(isFiniteNumber)) {
        say(issues, where, `has \`${attribute}="${written}"\` in <${element!.name}>, where ${count === 1 ? "a number" : `${count} numbers`} should be`);
        return undefined;
    }
    return numbers;
};

const numberIn = (issues: Issues, element: Element | undefined, attribute: string, where: string): number | undefined => numbersIn(issues, element, attribute, 1, where)?.[0];

const placeIn = (issues: Issues, element: Element | undefined, where: string): LinkPlace => {
    const origin = childOf(element, "origin");
    const [move = [0, 0, 0], turns = [0, 0, 0]] = [numbersIn(issues, origin, "xyz", TRIPLE, where), numbersIn(issues, origin, "rpy", TRIPLE, where)];
    return { move: move as Vec3, turn: turns.every(turn => turn === 0) ? AT_REST.turn : base.transforms.quaternionFromEuler({ angles: turns.map(inDegrees) as Vec3 }) };
};

const lookIn = (issues: Issues, material: Element | undefined, where: string): Look => {
    const channels = numbersIn(issues, childOf(material, "color"), "rgba", RGBA, where);
    if (channels === undefined) {
        return PLAIN;
    }
    const [r, g, b, alpha] = channels as [number, number, number, number];
    return alpha <= 0 ? { ...PLAIN, isHidden: true } : { color: base.color.rgbToHex({ r, g, b, min: 0, max: Math.max(r, g, b) > 1 ? BRIGHTEST : 1 }), isHidden: false };
};

const sizeIn = (issues: Issues, element: Element, attribute: string, where: string): number => {
    const size = numberIn(issues, element, attribute, where) ?? 0;
    if (size <= 0) {
        say(issues, where, `has a <${element.name}> without a \`${attribute}\` above 0`);
    }
    return size;
};

const bodyIn = (issues: Issues, geometry: Element, where: string): Simulation.ShapeBody | undefined => {
    const [solid] = geometry.children;
    if (solid?.name === "box") {
        const size = numbersIn(issues, solid, "size", TRIPLE, where) ?? [0, 0, 0];
        if (size.some(length => length <= 0)) {
            say(issues, where, "has a <box> without three sizes above 0");
        }
        return boxBody(size as Vec3);
    }
    if (solid?.name === "sphere") {
        return capsuleBody(sizeIn(issues, solid, "radius", where), 0);
    }
    if (solid?.name === "cylinder" || solid?.name === "capsule") {
        const [radius, length] = [sizeIn(issues, solid, "radius", where), sizeIn(issues, solid, "length", where)];
        return solid.name === "capsule" ? capsuleBody(radius, length) : cylinderBody(radius, length);
    }
    say(issues, where, `has ${solid === undefined ? "an empty <geometry>" : `a <${solid.name}> in its <geometry>`}, where a <box>, <cylinder>, <sphere>, <capsule> or <mesh> should be`);
    return undefined;
};

const pieceIn = (issues: Issues, element: Element, colors: Colors, where: string): UrdfPiece => {
    const material = childOf(element, "material");
    const own = childOf(material, "color") === undefined ? colors.get(material?.attributes["name"] ?? "") ?? PLAIN : lookIn(issues, material, where);
    const look = { place: placeIn(issues, element, where), ...own };
    const geometry = childOf(element, "geometry");
    const mesh = childOf(geometry, "mesh");
    if (geometry === undefined) {
        say(issues, where, `has a <${element.name}> without a <geometry>`);
        return look;
    }
    if (mesh === undefined) {
        return { ...look, body: bodyIn(issues, geometry, where) };
    }
    return { ...look, file: { written: nameOf(issues, mesh, "filename", where), scale: (numbersIn(issues, mesh, "scale", TRIPLE, where) ?? [1, 1, 1]) as Vec3 } };
};

const INERTIA_NAMES = Object.entries({ xx: "ixx", yy: "iyy", zz: "izz", xy: "ixy", xz: "ixz", yz: "iyz" } satisfies Record<keyof Base.InertiaTensor, string>);

const inertiaIn = (issues: Issues, inertial: Element | undefined, where: string): Base.InertiaTensor | undefined => {
    const inertia = childOf(inertial, "inertia");
    return inertia === undefined ? undefined : Object.fromEntries(INERTIA_NAMES.map(([entry, name]) => [entry, numberIn(issues, inertia, name, where) ?? 0])) as Record<keyof Base.InertiaTensor, number>;
};

const aboveNone = (value: number | undefined): number | undefined => (value !== undefined && value > 0 ? value : undefined);

const linkIn = (issues: Issues, element: Element, colors: Colors, at: number): UrdfLink => {
    const name = nameOf(issues, element, "name", `link ${at + 1}`);
    const where = `link "${name}"`;
    const inertial = childOf(element, "inertial");
    const mass = aboveNone(numberIn(issues, childOf(inertial, "mass"), "value", where));
    const piecesIn = (kind: string): UrdfPiece[] => childrenOf(element, kind).map(piece => pieceIn(issues, piece, colors, where));
    return { name, mass, middle: placeIn(issues, inertial, where), inertia: inertiaIn(issues, inertial, where), visuals: piecesIn("visual"), collisions: piecesIn("collision") };
};

const followsIn = (issues: Issues, mimic: Element | undefined, where: string): UrdfFollows | undefined => (mimic === undefined ? undefined : {
    joint: nameOf(issues, mimic, "joint", where), multiplier: numberIn(issues, mimic, "multiplier", where) ?? 1, offset: numberIn(issues, mimic, "offset", where) ?? 0,
});

const jointIn = (issues: Issues, element: Element, at: number): UrdfJoint => {
    const name = nameOf(issues, element, "name", `joint ${at + 1}`);
    const where = `joint "${name}"`;
    const { type = "" } = element.attributes;
    const motion = MOTIONS.get(type);
    if (motion === undefined) {
        say(issues, where, `has the type "${type}"; URDF has ${[...MOTIONS.keys()].join(", ")}`);
    }
    const axis = (numbersIn(issues, childOf(element, "axis"), "xyz", TRIPLE, where) ?? ALONG_X) as Vec3;
    if ((motion === "turns" || motion === "slides" || motion === "plane") && lengthOf(axis) === 0) {
        say(issues, where, "has an <axis> without a direction");
    }
    const limit = childOf(element, "limit");
    const [least, most] = [numberIn(issues, limit, "lower", where) ?? 0, numberIn(issues, limit, "upper", where) ?? 0];
    const isLimited = limit !== undefined && (type === "revolute" || type === "prismatic");
    if (isLimited && least > most) {
        say(issues, where, `goes from ${least} to ${most}: its \`lower\` limit must not be above its \`upper\` one`);
    }
    const dynamics = childOf(element, "dynamics");
    const [speed, effort] = ["velocity", "effort"].map(name => aboveNone(numberIn(issues, limit, name, where)));
    const [damping, friction] = ["damping", "friction"].map(name => aboveNone(numberIn(issues, dynamics, name, where)));
    return {
        name, motion: motion ?? "none", parent: nameOf(issues, childOf(element, "parent"), "link", where), child: nameOf(issues, childOf(element, "child"), "link", where),
        place: placeIn(issues, element, where), axis, limits: isLimited ? [least, most] : undefined, speed, effort, damping, friction, follows: followsIn(issues, childOf(element, "mimic"), where),
    };
};

const rootOf = (urdf: string): Element => {
    const root = ((): Element => {
        try {
            return base.textService.readXml({ text: urdf });
        } catch (error) {
            throw error instanceof InputError ? new InputError(`\`urdf\` cannot be read. ${error.message}`, "urdf") : error;
        }
    })();
    if (root.name !== "robot") {
        throw new InputError(`\`urdf\` must be the text of a URDF file, whose outermost element is <robot>; this one starts with <${root.name}>.`, "urdf");
    }
    const isUnfinished = (element: Element): boolean => element.name.startsWith("xacro:") || Object.values(element.attributes).some(value => value.includes("${") || value.includes("$(")) || element.children.some(isUnfinished);
    if (isUnfinished(root)) {
        throw new InputError("`urdf` is a xacro file, from which a URDF is still to be made. Run `xacro robot.urdf.xacro > robot.urdf` where ROS is installed and hand over the text of the new file.", "urdf");
    }
    return root;
};

export const readUrdf = (urdf: string, issues: Issues): UrdfRobot => {
    const root = rootOf(urdf);
    const colors: Colors = new Map(childrenOf(root, "material").map(material => [material.attributes["name"] ?? "", lookIn(issues, material, `material "${material.attributes["name"] ?? ""}"`)]));
    const named = childrenOf(root, "link").flatMap(link => childrenOf(link, "visual")).flatMap(visual => childOf(visual, "material") ?? []).filter(material => childOf(material, "color") !== undefined);
    const known: Colors = new Map([...named.map((material): [string, Look] => [material.attributes["name"] ?? "", lookIn([], material, "")]), ...colors].filter(([name]) => name !== ""));
    return {
        name: root.attributes["name"] ?? "",
        links: childrenOf(root, "link").map((link, at) => linkIn(issues, link, known, at)),
        joints: childrenOf(root, "joint").map((joint, at) => jointIn(issues, joint, at)),
    };
};
