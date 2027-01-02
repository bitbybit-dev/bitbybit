import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { HALF_TURN, MOST_MOVING_JOINTS } from "../kinematics/kinematics.constants";
import { checkAbove, checkFields, checkFits, checkFrame, checkNamesOnce, checkNumbers, checkPair, checkPoint, checkSwitch, checkUnit, checkVersion, checkWithin, isName, recordsOf, say, within } from "./check-values";
import { checkAddOn, checkShape } from "./check-shapes";
import { checkBodyOf, checkStrength } from "./check-physics";
import { checkFingers } from "./fingers";
import { followersOf, roomOf } from "./joint-limits";
import type { Fields, Issues, JointType } from "./mechanism-types";
import { JOINT_INPUTS, JOINT_LIMITS, JOINT_VALUES, LIMIT_SLACK, STRENGTHS } from "./mechanisms.constants";
import { quoted } from "./wording";

const TYPES = Object.keys(JOINT_LIMITS);
const ONE_VALUE: readonly unknown[] = ["revolute", "slider"];

const isJointType = (value: unknown): value is JointType => typeof value === "string" && TYPES.includes(value);

const checkLimits = (issues: Issues, limits: unknown, type: JointType, path: string): void => {
    if (!isRecord(limits)) {
        say(issues, path, "must be an object with a least and a most for each value");
        return;
    }
    const allowed = JOINT_LIMITS[type];
    for (const [name, limit] of Object.entries(limits)) {
        if (limit === undefined) {
            continue;
        }
        if (!allowed.includes(name)) {
            say(issues, within(path, name), allowed.length === 0 ? `does not apply: a ${type} joint does not move` : `does not apply to a ${type} joint, which can limit ${allowed.join(", ")}`);
        } else if (name === "swing") {
            if (!isFiniteNumber(limit) || limit < 0 || limit > HALF_TURN) {
                say(issues, within(path, name), "must be a number of degrees from 0 to 180");
            }
        } else if (name === "speed") {
            checkAbove(issues, limit, within(path, name));
        } else {
            checkPair(issues, limit, within(path, name));
        }
    }
};

const checkFollows = (issues: Issues, joint: Fields, path: string): void => {
    const { follows } = joint;
    if (!isRecord(follows) || !isName(follows["joint"])) {
        say(issues, path, "must name the `joint` it follows");
        return;
    }
    checkFields(issues, follows, ["joint", "ratio", "shift"], path, "a joint that follows another");
    checkNumbers(issues, follows, ["ratio", "shift"], path);
    if (!ONE_VALUE.includes(joint["type"])) {
        say(issues, path, "only a revolute or slider joint can follow another");
    }
};

const checkFollowed = (issues: Issues, joint: Fields, joints: ReadonlyMap<string, Fields>, path: string): void => {
    const { follows } = joint;
    if (!isRecord(follows) || !isName(follows["joint"]) || !ONE_VALUE.includes(joint["type"]) || joint["closesLoop"] === true) {
        return;
    }
    const followed = joints.get(follows["joint"]);
    if (followed === undefined) {
        say(issues, path, `names \`${follows["joint"]}\`, which is no joint of the mechanism`);
    } else if (!ONE_VALUE.includes(followed["type"]) || followed["closesLoop"] === true) {
        say(issues, path, `names \`${follows["joint"]}\`, which has no single value to follow; name a revolute or slider joint that closes no loop`);
    } else if (followed["follows"] !== undefined) {
        say(issues, path, `names \`${follows["joint"]}\`, which follows a joint itself; name that one`);
    }
};

const USUAL_VALUES = ["angle", "offset"] as const;
const MODELLED_VALUES = [...USUAL_VALUES, "x", "y", "z", "turnX", "turnY", "turnZ"] as const;
const JOINT_FIELDS = ["name", "type", "parent", "child", "frame", "childFrame", ...MODELLED_VALUES, "limits", "follows", "closesLoop", "passive", ...STRENGTHS, "motor"];

const checkModelled = (issues: Issues, joint: Fields, type: JointType, path: string): void => {
    const own = JOINT_VALUES[type];
    const isLeftOut = (name: typeof MODELLED_VALUES[number]): boolean => joint[name] === undefined || (joint[name] === 0 && USUAL_VALUES.some(usual => usual === name));
    for (const name of MODELLED_VALUES) {
        if (!isLeftOut(name) && (joint["closesLoop"] === true || !own.includes(name))) {
            say(issues, within(path, name), joint["closesLoop"] === true ? "does not apply to a joint that closes a loop, which has no value of its own" : `does not apply to a ${type} joint, which ${own.length === 0 ? "does not move" : `moves by ${own.join(", ")}`}`);
        }
    }
};

const checkJoint = (issues: Issues, joint: Fields, path: string): void => {
    const { name, type, parent, child, childFrame, limits, follows, closesLoop, passive } = joint;
    checkFields(issues, joint, JOINT_FIELDS, path, "a joint");
    if (!isName(name)) {
        say(issues, within(path, "name"), "must be a name");
    }
    if (!isName(child)) {
        say(issues, within(path, "child"), "must name the link the joint moves");
    }
    if (parent !== undefined && !isName(parent)) {
        say(issues, within(path, "parent"), "must name the link that carries the joint, or be left out for the ground");
    } else if (parent !== undefined && parent === child) {
        say(issues, within(path, "parent"), "is the link the joint moves; a joint holds two different links together");
    }
    checkFrame(issues, joint["frame"], within(path, "frame"));
    checkNumbers(issues, joint, [...MODELLED_VALUES], path);
    checkSwitch(issues, joint, "closesLoop", path);
    checkSwitch(issues, joint, "passive", path);
    if (!isJointType(type)) {
        say(issues, within(path, "type"), `must be one of ${TYPES.join(", ")}`);
        return;
    }
    checkModelled(issues, joint, type, path);
    checkStrength(issues, joint, path);
    if (childFrame !== undefined) {
        checkFrame(issues, childFrame, within(path, "childFrame"));
        if (closesLoop !== true) {
            say(issues, within(path, "childFrame"), "does not apply to a joint that closes no loop: it holds its link where that is modelled");
        }
    }
    if (closesLoop === true) {
        for (const field of ["limits", "follows", "passive"].filter(given => joint[given] !== undefined)) {
            say(issues, within(path, field), "does not apply to a joint that closes a loop, which has no value of its own; give it to another joint of the loop");
        }
        return;
    }
    if (limits !== undefined) {
        checkLimits(issues, limits, type, within(path, "limits"));
    }
    if (follows !== undefined) {
        checkFollows(issues, joint, within(path, "follows"));
        if (passive === true) {
            say(issues, within(path, "passive"), "does not apply to a joint that follows another, which has no value of its own; give it to the joint that is followed");
        }
    }
};

const checkCarriers = (issues: Issues, joints: readonly Fields[], declared: ReadonlySet<unknown>): void => {
    const carriers = new Map<unknown, Fields>();
    joints.forEach((joint, at) => {
        const other = carriers.get(joint["child"]);
        if (joint["closesLoop"] === true || !isName(joint["child"])) {
            return;
        }
        if (other !== undefined) {
            say(issues, `joints[${at}].child`, `is \`${joint["child"]}\`, which the joint \`${String(other["name"])}\` moves already; mark the joint that closes the loop with \`closesLoop\``);
        }
        carriers.set(joint["child"], other ?? joint);
    });
    joints.forEach((joint, at) => {
        const { parent, child } = joint;
        if (isName(parent) && !carriers.has(parent) && !declared.has(parent)) {
            say(issues, `joints[${at}].parent`, `names \`${parent}\`, which no joint moves; leave \`parent\` out for a joint that stands on the ground, or list \`${parent}\` in \`links\``);
        }
        if (joint["closesLoop"] === true && isName(child) && !carriers.has(child)) {
            say(issues, `joints[${at}].child`, `is \`${child}\`, which no other joint moves, so there is no loop to close`);
        }
    });
    checkRings(issues, joints, carriers);
};

const checkRings = (issues: Issues, joints: readonly Fields[], carriers: ReadonlyMap<unknown, Fields>): void => {
    const standing = new Set<Fields>();
    for (const [at, joint] of joints.entries()) {
        const path: Fields[] = [];
        let next = joint["closesLoop"] === true ? undefined : joint;
        while (next !== undefined && !standing.has(next) && !path.includes(next)) {
            path.push(next);
            next = next["parent"] === next["child"] ? undefined : carriers.get(next["parent"]);
        }
        if (next !== undefined && path.includes(next)) {
            say(issues, `joints[${at}]`, `hangs on a ring of joints that nothing carries: ${path.slice(path.indexOf(next)).map(({ name }) => `\`${String(name)}\``).join(", ")}; one of them must stand on the ground or be marked with \`closesLoop\``);
            path.push(...joints);
        }
        path.forEach(item => standing.add(item));
    }
};

const checkConnector = (issues: Issues, connector: Fields, path: string): void => {
    const { fits, fingers } = connector;
    checkFields(issues, connector, ["name", "link", "frame", "fits", "width", "fingers", "holds", "sideways"], path, "a connector");
    if (!isName(connector["name"])) {
        say(issues, within(path, "name"), "must be a name");
    }
    if (!isName(connector["link"])) {
        say(issues, within(path, "link"), "must name the link the connector is on");
    }
    checkFrame(issues, connector["frame"], within(path, "frame"));
    checkSwitch(issues, connector, "holds", path);
    checkSwitch(issues, connector, "sideways", path);
    checkWithin(issues, connector, ["width"], [0, Infinity], path);
    checkFits(issues, fits, within(path, "fits"));
    if (fingers !== undefined) {
        checkFingers(issues, fingers, within(path, "fingers"));
    }
};

const checkFingerJoints = (issues: Issues, connectors: readonly Fields[], joints: ReadonlyMap<string, Fields>): void => {
    connectors.forEach(({ fingers }, at) => {
        if (!isRecord(fingers) || !isName(fingers["joint"])) {
            return;
        }
        const joint = joints.get(fingers["joint"]);
        if (joint === undefined || !ONE_VALUE.includes(joint["type"]) || joint["closesLoop"] === true || joint["follows"] !== undefined) {
            say(issues, `connectors[${at}].fingers.joint`, `names \`${fingers["joint"]}\`, which is no revolute or slider joint with a value of its own`);
        }
    });
};

const checkAddOns = (issues: Issues, links: readonly Fields[]): void => {
    const taken = new Set<unknown>();
    links.forEach(({ addOns }, link) => {
        const known = addOns === undefined ? [] : recordsOf(issues, addOns, `links[${link}].addOns`, "add-ons");
        known.forEach((addOn, at) => {
            const path = `links[${link}].addOns[${at}]`;
            checkAddOn(issues, addOn, path);
            if (isName(addOn["name"]) && taken.has(addOn["name"])) {
                say(issues, within(path, "name"), `is \`${addOn["name"]}\`, which another add-on has already`);
            }
            taken.add(addOn["name"]);
        });
    });
};

const checkLink = (issues: Issues, link: Fields, path: string): void => {
    const { name, mass, center, shape, addOns } = link;
    checkFields(issues, link, ["name", "mass", "center", "inertia", "friction", "shape", "contact", "addOns", "hidden"], path, "a link");
    if (!isName(name)) {
        say(issues, within(path, "name"), "must be the name the joints use for the link");
    }
    if (mass !== undefined && (!isFiniteNumber(mass) || mass < 0)) {
        say(issues, within(path, "mass"), "must be a finite number, 0 or more");
    }
    if (center !== undefined) {
        checkPoint(issues, center, within(path, "center"));
    } else if (mass !== undefined) {
        say(issues, within(path, "center"), "is missing: a link with a mass needs the middle of it");
    }
    if (shape !== undefined) {
        checkShape(issues, shape, within(path, "shape"));
    }
    checkSwitch(issues, link, "hidden", path);
    if (link["hidden"] === true && (shape !== undefined || (Array.isArray(addOns) && addOns.length > 0))) {
        say(issues, within(path, "hidden"), "does not apply to a link with a shape or an add-on, which would be neither drawn nor checked for collisions; leave it out");
    }
    checkBodyOf(issues, link, path);
};

const checkRooms = (issues: Issues, joints: readonly Simulation.MechanismJoint[]): void => {
    const following = followersOf(joints);
    joints.forEach((joint, at) => {
        const followers = following.filter(({ follows }) => follows?.joint === joint.name);
        const [least, most] = followers.length === 0 ? [0, 0] : roomOf(joint, JOINT_VALUES[joint.type][0]!, followers);
        const slack = Number.isFinite(most) ? LIMIT_SLACK * Math.max(1, Math.abs(most)) : 0;
        if (least > most + slack) {
            say(issues, `joints[${at}]`, `has no value at which the joints that follow it, ${quoted(followers.map(({ name }) => name))}, keep their limits too`);
        }
    });
};

const asGiven = ({ path, message }: Simulation.MechanismIssue, { limits }: Simulation.MechanismJoint): Simulation.MechanismIssue => {
    const property = path === "limits" ? `limits.${Object.keys(limits ?? {})[0]}` : path;
    return { path: JOINT_INPUTS[property] ?? path, message };
};

export const jointIssues = (joint: Simulation.MechanismJoint): Issues => {
    const issues: Issues = [];
    checkJoint(issues, { ...joint }, "");
    return issues.map(issue => asGiven(issue, joint));
};

export const connectorIssues = (connector: Simulation.MechanismConnector): Issues => {
    const issues: Issues = [];
    checkConnector(issues, { ...connector }, "");
    return issues;
};

export const linkIssues = (link: Simulation.MechanismLink): Issues => {
    const issues: Issues = [];
    checkLink(issues, { ...link }, "");
    return issues;
};

const isMechanism = (_value: unknown, issues: Issues): _value is Simulation.Mechanism => issues.length === 0;

export const mechanismIssues = (value: unknown): Issues => {
    const issues: Issues = [];
    if (!isRecord(value)) {
        return [{ path: "", message: "must be an object with a list of `joints`" }];
    }
    checkVersion(issues, value);
    if (issues.length > 0) {
        return issues;
    }
    checkFields(issues, value, ["schemaVersion", "joints", "connectors", "links", "unit", "model"], "", "a mechanism");
    if (value["unit"] !== undefined) {
        checkUnit(issues, value["unit"], "unit", ", or be left out");
    }
    if (value["model"] !== undefined && !isName(value["model"])) {
        say(issues, "model", "must be the name of a maker's robot or gripper, or be left out");
    }
    const joints = recordsOf(issues, value["joints"], "joints", "joints");
    const moving = joints.filter(({ type }) => type !== "fastened").length;
    if (moving > MOST_MOVING_JOINTS) {
        say(issues, "joints", `hold ${moving} that move; ${MOST_MOVING_JOINTS} are the most`);
        return issues;
    }
    const connectors = value["connectors"] === undefined ? [] : recordsOf(issues, value["connectors"], "connectors", "connectors");
    const links = value["links"] === undefined ? [] : recordsOf(issues, value["links"], "links", "links");
    const byName = new Map(joints.map(joint => [String(joint["name"]), joint]));
    joints.forEach((joint, at) => {
        checkJoint(issues, joint, `joints[${at}]`);
        checkFollowed(issues, joint, byName, `joints[${at}].follows.joint`);
    });
    links.forEach((link, at) => checkLink(issues, link, `links[${at}]`));
    checkAddOns(issues, links);
    connectors.forEach((connector, at) => checkConnector(issues, connector, `connectors[${at}]`));
    checkNamesOnce(issues, joints, "joints", "joint");
    checkNamesOnce(issues, links, "links", "link");
    checkNamesOnce(issues, connectors, "connectors", "connector");
    const declared = new Set(links.map(({ name }) => name));
    checkCarriers(issues, joints, declared);
    const known = new Set([...declared, ...joints.map(({ child }) => child)]);
    connectors.forEach(({ link }, at) => {
        if (isName(link) && !known.has(link)) {
            say(issues, `connectors[${at}].link`, `names \`${link}\`, which is no link of the mechanism`);
        }
    });
    checkFingerJoints(issues, connectors, byName);
    const named = new Set([...joints.flatMap(({ parent, child }) => [parent, child]), ...connectors.map(({ link }) => link)]);
    links.forEach(({ name }, at) => {
        if (isName(name) && !named.has(name)) {
            say(issues, `links[${at}].name`, `is \`${name}\`, which no joint and no connector names; a link that stands still is named by what it carries`);
        }
    });
    if (isMechanism(value, issues)) {
        checkRooms(issues, value.joints);
    }
    return issues;
};
