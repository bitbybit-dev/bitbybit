import { isFiniteNumber } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { checkAbove, checkFields, checkFrame, checkUnit, isName, recordsOf, refuseInputs, say, within } from "../mechanisms/check-values";
import type { Fields, Issues } from "../mechanisms/mechanism-types";

type StepType = Simulation.CellStep["type"];

const POINTED = ["on", "place", "object", "connector"];

const FIELDS: Readonly<Record<StepType, readonly string[]>> = {
    take: ["object", "by", "hand", "distance", "unit"],
    put: ["object", "on", "place", "by", "distance", "unit"],
    move: ["frame", "values", "travel", ...POINTED],
    follow: ["frames", "speed", "distance", "unit", ...POINTED],
    set: ["object", "joint", "value", "seconds"],
    wait: ["seconds"],
};

const NAMES = ["object", "by", "hand", "on", "place", "connector", "joint"];
const ABOVE = ["distance", "speed", "seconds"];
const TRAVELS: readonly unknown[] = ["joints", "straight"];

const isStepType = (value: unknown): value is StepType => Object.keys(FIELDS).some(name => name === value);

const NEEDED: Readonly<Record<StepType, readonly string[]>> = { take: ["object"], put: ["object", "on"], move: [], follow: [], set: ["object", "joint"], wait: ["seconds"] };

const checkMove = (issues: Issues, step: Fields, path: string): void => {
    const { frame, values, travel } = step;
    if ((frame === undefined) === (values === undefined)) {
        say(issues, within(path, "frame"), frame === undefined ? "is missing: a move goes to a `frame` or to joint `values`" : "and `values` are both given: a move goes to one of them");
    } else if (frame !== undefined) {
        checkFrame(issues, frame, within(path, "frame"));
    }
    if (travel !== undefined && !TRAVELS.includes(travel)) {
        say(issues, within(path, "travel"), "must be `joints` or `straight`");
    }
    if (values !== undefined) {
        POINTED.filter(name => step[name] !== undefined).forEach(name => { say(issues, within(path, name), "does not go with joint `values`, which are the robot's own; give a `frame`"); });
        if (travel === "straight") {
            say(issues, within(path, "travel"), "cannot be `straight` with joint `values`; give a `frame`");
        }
    }
};

const checkFrames = (issues: Issues, frames: unknown, path: string): void => {
    if (!Array.isArray(frames) || frames.length < 2) {
        say(issues, path, "must be a list of at least two frames");
        return;
    }
    frames.forEach((frame: unknown, at) => { checkFrame(issues, frame, `${path}[${at}]`); });
};

const checkStep = (issues: Issues, step: Fields, path: string): void => {
    const { type } = step;
    if (!isStepType(type)) {
        say(issues, within(path, "type"), `must be one of ${Object.keys(FIELDS).join(", ")}`);
        return;
    }
    checkFields(issues, step, ["type", ...FIELDS[type]], path, `a step of type ${type}`);
    NEEDED[type].filter(name => step[name] === undefined).forEach(name => { say(issues, within(path, name), "is missing"); });
    NAMES.filter(name => step[name] !== undefined && !isName(step[name])).forEach(name => { say(issues, within(path, name), "must be a name"); });
    ABOVE.filter(name => step[name] !== undefined).forEach(name => { checkAbove(issues, step[name], within(path, name)); });
    if ("unit" in step && step["unit"] !== undefined && FIELDS[type].includes("unit")) {
        checkUnit(issues, step["unit"], within(path, "unit"));
    }
    if (type === "move") {
        checkMove(issues, step, path);
    } else if (type === "follow") {
        checkFrames(issues, step["frames"], within(path, "frames"));
    } else if (type === "set" && !isFiniteNumber(step["value"])) {
        say(issues, within(path, "value"), "must be a finite number");
    }
};

export const checkedStep = <Step extends Simulation.CellStep>(step: Step): Step => {
    const issues: Issues = [];
    const stated = { ...step };
    (Object.keys(stated) as (keyof Step)[]).filter(name => stated[name] === undefined).forEach(name => { delete stated[name]; });
    checkStep(issues, { ...stated }, "");
    refuseInputs(issues);
    return stated;
};

export const checkSteps = (issues: Issues, steps: unknown): void => {
    const known = recordsOf(issues, steps, "steps", "steps");
    if (known.length === 0 && issues.length === 0) {
        say(issues, "steps", "is empty; a program has at least one step");
    }
    known.forEach((step, at) => { checkStep(issues, step, `steps[${at}]`); });
};
