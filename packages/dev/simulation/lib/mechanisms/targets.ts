import { InputError, isFiniteNumber, isRecord, plural } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { axesAlong, axesOf } from "../kinematics/geometry";
import type { Axes, MechanismTask } from "../kinematics/kinematics-types";
import { checkDirection, checkFields, checkFrame, checkNumbers, checkPoint, checkSwitch, inputOf, isName, say, within } from "./check-values";
import type { CompiledMechanism, Fields, Issues, NamedAxes, TargetType } from "./mechanism-types";
import { JOINT_VALUES, TARGET_GOALS } from "./mechanisms.constants";

type Target = Simulation.MechanismTarget;

const TYPES = Object.keys(TARGET_GOALS);
const KINDS: readonly unknown[] = [...new Set(Object.values(JOINT_VALUES).flat())];

const isTargetType = (value: unknown): value is TargetType => typeof value === "string" && TYPES.includes(value);

const checkGoal = (issues: Issues, target: Fields, type: TargetType, path: string): void => {
    const goals = TARGET_GOALS[type];
    if (goals.includes("point")) {
        checkPoint(issues, target["point"], within(path, "point"));
    }
    if (goals.includes("direction")) {
        checkDirection(issues, target["direction"], within(path, "direction"));
    }
    if (type === "frame") {
        checkFrame(issues, target["frame"], within(path, "frame"));
    }
    if (type === "value") {
        if (target["value"] === undefined) {
            say(issues, within(path, "value"), "must be the value the joint goes to");
        }
        checkNumbers(issues, target, ["value"], path);
        if (target["kind"] !== undefined && !KINDS.includes(target["kind"])) {
            say(issues, within(path, "kind"), `must be one of ${KINDS.join(", ")}`);
        }
    }
};

const checkTarget = (issues: Issues, target: unknown, path: string): void => {
    if (!isRecord(target)) {
        say(issues, path, "must be an object");
        return;
    }
    const { type, weight } = target;
    if (!isTargetType(type)) {
        say(issues, within(path, "type"), `must be one of ${TYPES.join(", ")}`);
        return;
    }
    const subject = type === "value" ? "joint" : "connector";
    checkFields(issues, target, ["type", subject, ...TARGET_GOALS[type], "weight", "must"], path, `a target of type ${type}`);
    if (!isName(target[subject])) {
        say(issues, within(path, subject), `must name a ${subject}`);
    }
    checkGoal(issues, target, type, path);
    if (weight !== undefined && (!isFiniteNumber(weight) || weight <= 0)) {
        say(issues, within(path, "weight"), "must be a finite number above 0; leave out a target that counts for nothing");
    }
    checkSwitch(issues, target, "must", path);
};

export const targetIssues = (target: Target): Issues => {
    const issues: Issues = [];
    checkTarget(issues, target, "");
    return issues;
};

export const targetsIssues = (targets: unknown): Issues => {
    const issues: Issues = [];
    if (!Array.isArray(targets)) {
        return [{ path: "targets", message: "must be a list of targets" }];
    }
    targets.forEach((target, at) => checkTarget(issues, target, `targets[${at}]`));
    return issues;
};

const listed = (names: readonly string[]): string => names.map(name => `\`${name}\``).join(", ");

const foundConnector = <T extends Pick<NamedAxes, "name">>(connectors: readonly T[], name: string, property: string): T => {
    const found = connectors.find(connector => connector.name === name);
    if (found === undefined) {
        const known = connectors.length === 0 ? "it has none; add one to `connectors`" : `it has ${listed(connectors.map(connector => connector.name))}`;
        throw new InputError(`\`${property}\` names \`${name}\`, which is no connector of the mechanism: ${known}.`, inputOf(property));
    }
    return found;
};

export const connectorOf = ({ connectors }: CompiledMechanism, name: string, property: string): NamedAxes => foundConnector(connectors, name, property);

export const connectorNamed = ({ connectors = [] }: Simulation.Mechanism, name: string, property: string): Simulation.MechanismConnector => foundConnector(connectors, name, property);

const goalOf = (target: Exclude<Target, Simulation.ValueTarget>): Axes => {
    switch (target.type) {
        case "frame": return axesOf(target.frame);
        case "point": return axesAlong(target.point, [0, 0, 1]);
        case "axis": return axesAlong(target.point, target.direction);
        case "direction": return axesAlong([0, 0, 0], target.direction);
    }
};

const valueAt = ({ values }: CompiledMechanism, { joint, kind }: Simulation.ValueTarget, path: string): number => {
    const at = values.findIndex(own => own.joint === joint && (kind === undefined || own.kind === kind));
    if (at === -1) {
        const known = values.map(own => `\`${own.joint}\` ${own.kind}`);
        const all = known.length === 0 ? "it has none" : `its ${plural(known.length, "value is", "values are")} ${known.join(", ")}`;
        throw new InputError(`\`${path}.joint\` names \`${joint}\`${kind === undefined ? "" : ` and its \`${kind}\``}, which is no joint value of the mechanism: ${all}.`, inputOf(path));
    }
    return at;
};

export const tasksOf = (own: CompiledMechanism, targets: readonly Target[]): MechanismTask[] => {
    const heaviestOf = (isKept: boolean): number => Math.max(...targets.map(({ weight = 1, must = false }) => (must === isKept ? weight : 0)));
    const [heaviest, heaviestKept] = [heaviestOf(false), heaviestOf(true)];
    return targets.map((target, at): MechanismTask => {
        const { weight = 1, must: isKept = false } = target;
        const counted = { weight: weight / (isKept ? heaviestKept : heaviest), isKept };
        if (target.type === "value") {
            return { task: "value", value: valueAt(own, target, `targets[${at}]`), goal: target.value, ...counted };
        }
        const { link, axes } = connectorOf(own, target.connector, `targets[${at}].connector`);
        return { task: target.type, link, axes, goal: goalOf(target), ...counted };
    });
};
