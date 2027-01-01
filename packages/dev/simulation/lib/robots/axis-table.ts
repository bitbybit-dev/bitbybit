import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber } from "@bitbybit-dev/base";
import * as Inputs from "../api/inputs";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { checkAbove, checkFields, checkNamesOnce, checkNumbers, checkPair, checkPoint, checkSwitch, isName, recordsOf, say, within } from "../mechanisms/check-values";
import type { Fields, Issues } from "../mechanisms/mechanism-types";
import { frameAt, FRONT, UP } from "./robot-frames";
import { HALF_TURN } from "../kinematics/kinematics.constants";
import { AXIS_FIELDS, AXIS_NUMBERS, FOOT_LINK } from "./robots.constants";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";

type RobotAxis = Simulation.RobotAxis;

const TURNED_OVER = { name: "tool", alpha: HALF_TURN } as const;

export const checkAxis = (issues: Issues, axis: Fields, path: string): void => {
    checkFields(issues, axis, AXIS_FIELDS, path, "an axis");
    if (!isName(axis["name"])) {
        say(issues, within(path, "name"), "must be a name");
    }
    checkNumbers(issues, axis, AXIS_NUMBERS, path);
    checkSwitch(issues, axis, "slides", path);
    if (axis["speed"] !== undefined) {
        checkAbove(issues, axis["speed"], within(path, "speed"));
    }
    if (axis["mass"] !== undefined && !(isFiniteNumber(axis["mass"]) && axis["mass"] >= 0)) {
        say(issues, within(path, "mass"), "must be a finite number, 0 or above");
    }
    if (axis["center"] !== undefined) {
        checkPoint(issues, axis["center"], within(path, "center"));
    }
    (["motorForce", "motorGive"] as const).filter(name => axis[name] !== undefined).forEach(name => { checkAbove(issues, axis[name], within(path, name)); });
    [["center", "mass"], ["motorGive", "motorForce"]].filter(([name, needed]) => axis[name!] !== undefined && axis[needed!] === undefined)
        .forEach(([name, needed]) => { say(issues, within(path, name!), `needs \`${needed}\``); });
    if (axis["limits"] !== undefined) {
        checkPair(issues, axis["limits"], within(path, "limits"));
    }
};

export const checkAxes = (issues: Issues, value: unknown): void => {
    const axes = recordsOf(issues, value, "axes", "axes");
    if (Array.isArray(value) && value.length === 0) {
        say(issues, "axes", "is empty: a robot has at least one axis");
    }
    axes.forEach((axis, at) => checkAxis(issues, axis, `axes[${at}]`));
    checkNamesOnce(issues, axes, "axes", "axis");
};

const turned = (axis: Base.Frame, angle: number): Base.Frame => base.frame.rotate({ frame: axis, angle });

const raised = (axis: Base.Frame, distance: number): Base.Frame => base.frame.offset({ frame: axis, distance });

const across = (parent: Base.Frame, { a = 0, alpha = 0 }: RobotAxis): Base.Frame =>
    base.frame.rotate({ frame: base.frame.frameToWorld({ parent, child: frameAt([a, 0, 0], UP, FRONT) }), axis: Inputs.Frame.frameAxisEnum.x, angle: alpha });

const placedIn = (parent: Base.Frame, center: Base.Point3): Base.Point3 => base.frame.frameToWorld({ parent, child: frameAt(center, UP, FRONT) }).origin;

const limitsOf = ({ limits, speed, slides = false }: RobotAxis): Pick<Simulation.MechanismJoint, "limits"> => {
    if (limits === undefined && speed === undefined) {
        return {};
    }
    return { limits: { ...(limits === undefined ? {} : slides ? { offset: limits } : { angle: limits }), ...(speed === undefined ? {} : { speed }) } };
};

const standsAt = ({ value = 0, slides = false }: RobotAxis): Pick<Simulation.MechanismJoint, "angle" | "offset"> => {
    if (value === 0) {
        return {};
    }
    return slides ? { offset: value } : { angle: value };
};

const motorOf = ({ motorForce: force, motorGive: give }: RobotAxis): Pick<Simulation.MechanismJoint, "motor"> => (force === undefined ? {} : { motor: { force, ...(give === undefined ? {} : { give }) } });

const facingOut = (tool: Base.Frame): Base.Frame => turned(across(tool, TURNED_OVER), HALF_TURN);

export const tableRobot = (axes: readonly RobotAxis[], isModified: boolean, isToolTurned = false): Simulation.Mechanism => {
    const joints: Simulation.MechanismJoint[] = [];
    const ends: Base.Frame[] = [];
    let reached = OWN_FRAME;
    for (const [at, axis] of axes.entries()) {
        const { name, d = 0, theta = 0, value = 0, slides = false } = axis;
        const frame = turned(isModified ? across(reached, axis) : reached, slides ? theta : theta + value);
        const end = raised(frame, slides ? d + value : d);
        joints.push({
            name, type: slides ? "slider" : "revolute", parent: at === 0 ? FOOT_LINK : `link ${at}`, child: `link ${at + 1}`, frame,
            ...standsAt(axis), ...limitsOf(axis), ...motorOf(axis),
        });
        reached = isModified ? end : across(end, axis);
        ends.push(reached);
    }
    const weighed = axes.flatMap(({ mass, center }, at): Simulation.MechanismLink[] => {
        const halfway = base.point.averagePoint({ points: [joints[at]!.frame.origin, (joints[at + 1]?.frame ?? reached).origin] });
        return mass === undefined ? [] : [{ name: joints[at]!.child, mass, center: center === undefined ? halfway : placedIn(ends[at]!, center) }];
    });
    return {
        joints,
        links: [{ name: FOOT_LINK }, ...weighed],
        connectors: [{ name: "base", link: FOOT_LINK, frame: OWN_FRAME }, { name: "tool", link: `link ${axes.length}`, frame: isToolTurned ? facingOut(reached) : reached }],
    };
};
