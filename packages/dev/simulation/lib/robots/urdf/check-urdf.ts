import { englishList, InputError } from "@bitbybit-dev/base";
import { MOST_MOVING_JOINTS } from "../../kinematics/kinematics.constants";
import { refuseInputs, refuseIssues, say } from "../../mechanisms/check-values";
import type { Issues } from "../../mechanisms/mechanism-types";
import { NAMES_TOLD } from "../../mechanisms/mechanisms.constants";
import { readUrdf } from "./read-urdf";
import { jointsUnder, knownJoints } from "./urdf-tree";
import type { UrdfAsked, UrdfJoint, UrdfRobot } from "./urdf-types";

const quoted = (names: readonly string[]): string => englishList([...names.slice(0, NAMES_TOLD).map(name => `"${name}"`), ...(names.length > NAMES_TOLD ? ["others"] : [])]);

const repeated = (names: readonly string[]): string[] => {
    const seen = new Set<string>();
    return [...new Set(names.filter(name => seen.size === seen.add(name).size))];
};

const rootsOf = ({ links, joints }: UrdfRobot): string[] => {
    const carried = new Set(joints.map(({ child }) => child));
    return links.map(({ name }) => name).filter(name => !carried.has(name));
};

const checkTree = (issues: Issues, robot: UrdfRobot): void => {
    const names = new Set(robot.links.map(({ name }) => name));
    robot.joints.forEach(({ name, parent, child }) => {
        [parent, child].filter(link => !names.has(link)).forEach(link => { say(issues, `joint "${name}"`, `names the link "${link}", which the robot does not have`); });
    });
    const shared = repeated(robot.joints.map(({ child }) => child));
    shared.forEach(child => { say(issues, `link "${child}"`, "is the child of two joints; one joint carries each link"); });
    const roots = rootsOf(robot);
    if (roots.length !== 1) {
        say(issues, "robot", roots.length === 0 ? "has no link that stands on the ground: its joints go round in a loop" : `has ${roots.length} links that no joint carries, ${quoted(roots)}; only one can stand on the ground`);
        return;
    }
    if (shared.length > 0) {
        return;
    }
    const under = jointsUnder(robot.joints);
    const reached = new Set(roots);
    for (const link of reached) {
        under.get(link)?.forEach(({ child }) => { reached.add(child); });
    }
    const loose = [...names].filter(name => !reached.has(name));
    if (loose.length > 0) {
        say(issues, "robot", `has links that hold only each other, ${quoted(loose)}`);
    }
};

const hasOneValue = ({ motion }: UrdfJoint): boolean => motion === "turns" || motion === "slides";

const checkFollowing = (issues: Issues, joints: readonly UrdfJoint[]): void => {
    const { byName, leaders } = knownJoints(joints);
    joints.filter(({ follows }) => follows !== undefined).forEach(joint => {
        const [where, follows, followed] = [`joint "${joint.name}"`, joint.follows!, leaders.get(joint.name)];
        const target = byName.get(followed?.joint ?? "");
        if (!hasOneValue(joint)) {
            say(issues, where, "has a <mimic>, and no single value that could follow another joint");
        } else if (followed === undefined) {
            say(issues, where, `follows "${follows.joint}", which follows it in turn`);
        } else if (target === undefined || !hasOneValue(target)) {
            say(issues, where, `follows "${followed.joint}", which is no joint of the robot that turns or slides`);
        }
    });
};

const checkUrdf = (issues: Issues, robot: UrdfRobot): void => {
    if (robot.links.length === 0 || robot.joints.length === 0) {
        say(issues, "robot", `has no <${robot.links.length === 0 ? "link" : "joint"}>`);
        return;
    }
    const [links, joints] = [repeated(robot.links.map(({ name }) => name)), repeated(robot.joints.map(({ name }) => name))];
    [["link", links] as const, ["joint", joints] as const].forEach(([noun, names]) => { names.forEach(name => { say(issues, `${noun} "${name}"`, "is there twice; each name is used once"); }); });
    checkTree(issues, robot);
    checkFollowing(issues, robot.joints);
    const moving = robot.joints.filter(({ motion }) => motion !== "none").length;
    if (moving > MOST_MOVING_JOINTS) {
        say(issues, "robot", `has ${moving} joints that move; ${MOST_MOVING_JOINTS} are the most`);
    }
};

const checkTexts = (issues: Issues, { folder, tip }: Pick<UrdfAsked, "folder" | "tip">, { links }: UrdfRobot): void => {
    if (folder !== undefined && (typeof folder !== "string" || folder.trim() === "")) {
        say(issues, "folder", "must be the web address of a folder, or be left out");
    }
    if (tip !== undefined && !links.some(({ name }) => name === tip)) {
        say(issues, "tip", `must be a link of the robot; it has ${quoted(links.map(({ name }) => name))}`);
    }
};

export const checkedUrdf = (inputs: UrdfAsked, more?: (issues: Issues) => void): UrdfRobot => {
    const { urdf } = inputs;
    if (typeof urdf !== "string") {
        throw new InputError("`urdf` must be the text of a URDF file.", "urdf");
    }
    const inFile: Issues = [];
    const robot = readUrdf(urdf, inFile);
    if (inFile.length === 0) {
        checkUrdf(inFile, robot);
    }
    refuseIssues(inFile, "urdf");
    const asked: Issues = [];
    checkTexts(asked, inputs, robot);
    more?.(asked);
    refuseInputs(asked);
    return robot;
};
