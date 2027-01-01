import { InputError, isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Base } from "@bitbybit-dev/base";
import { base } from "../kinematics/geometry";
import type { Fields, Issues, Room } from "./mechanism-types";
import { FARTHEST, FORMAT_VERSION, ISSUES_IN_MESSAGE, MOST_ISSUES, TRIPLE } from "./mechanisms.constants";
import { isUnit, UNITS } from "./units";

const FRAME_FAULTS: Readonly<Record<string, string>> = {
    normal: "has no length, so it points nowhere",
    direction: "runs along the normal or has no length, so it fixes no X axis",
};

export const say = (issues: Issues, path: string, message: string): void => {
    if (issues.length < MOST_ISSUES) {
        issues.push({ path, message });
    }
};

export const within = (path: string, name: string): string => (path === "" ? name : `${path}.${name}`);

export const isName = (value: unknown): value is string => typeof value === "string" && value !== "";

const isTriple = (value: unknown): value is Base.Point3 => Array.isArray(value) && value.length === TRIPLE && value.every(isFiniteNumber);

const checkNear = (issues: Issues, point: Base.Point3, path: string): void => {
    if (point.some(part => Math.abs(part) > FARTHEST)) {
        say(issues, path, `lies too far away: no number of it may be beyond ${FARTHEST}`);
    }
};

const refusedInput = (make: () => unknown): string | undefined => {
    try {
        make();
        return undefined;
    } catch (thrown) {
        if (thrown instanceof InputError && thrown.property !== undefined) {
            return thrown.property;
        }
        throw thrown;
    }
};

export const checkFields = (issues: Issues, fields: Fields, known: readonly string[], path: string, noun: string): void => {
    for (const field of Object.keys(fields)) {
        if (!known.includes(field)) {
            say(issues, within(path, field), `is not a property of ${noun}, which has ${known.join(", ")}`);
        }
    }
};

export const checkNumbers = (issues: Issues, fields: Fields, names: readonly string[], path: string): void => {
    for (const name of names) {
        if (fields[name] !== undefined && !isFiniteNumber(fields[name])) {
            say(issues, within(path, name), "must be a finite number");
        }
    }
};

export const checkWithin = (issues: Issues, fields: Fields, names: readonly string[], [least, most]: Room, path: string): void => {
    for (const name of names) {
        const value = fields[name];
        if (value !== undefined && (!isFiniteNumber(value) || value < least || value > most)) {
            say(issues, within(path, name), Number.isFinite(most) ? `must be a number from ${least} to ${most}` : `must be a finite number, ${least} or more`);
        }
    }
};

export const checkFits = (issues: Issues, value: unknown, path = "fits"): void => {
    if (value !== undefined && !isName(value)) {
        say(issues, path, "must be the name of what it fits, or be left out");
    }
};

export const checkFitsGiven = (issues: Issues, value: unknown): void => {
    if (value !== "") {
        checkFits(issues, value);
    }
};

export const checkColor = (issues: Issues, value: unknown, path: string): void => {
    if (value !== undefined && !isName(value)) {
        say(issues, path, "must be a color, such as `#c0c4c8`");
    }
};

export const checkPair = (issues: Issues, value: unknown, path: string): void => {
    if (!Array.isArray(value) || value.length !== 2 || !isFiniteNumber(value[0]) || !isFiniteNumber(value[1]) || value[0] > value[1]) {
        say(issues, path, "must be the least and the most it may be, two finite numbers in that order");
    }
};

export const recordsOf = (issues: Issues, value: unknown, path: string, noun: string): Fields[] => {
    if (!Array.isArray(value)) {
        say(issues, path, `must be a list of ${noun}`);
        return [];
    }
    const faulty = value.findIndex(item => !isRecord(item));
    if (faulty !== -1) {
        say(issues, `${path}[${faulty}]`, "must be an object");
        return [];
    }
    return value as Fields[];
};

export const checkNamesOnce = (issues: Issues, items: readonly Fields[], path: string, noun: string): void => {
    const seen = new Set<unknown>();
    items.forEach(({ name }, at) => {
        if (isName(name) && seen.has(name)) {
            say(issues, `${path}[${at}].name`, `is \`${name}\`, which another ${noun} has already`);
        }
        seen.add(name);
    });
};

export const checkSwitch = (issues: Issues, fields: Fields, name: string, path: string): void => {
    if (fields[name] !== undefined && typeof fields[name] !== "boolean") {
        say(issues, within(path, name), "must be true or false");
    }
};

export const checkWhole = (issues: Issues, value: unknown, most: number, path: string): void => {
    if (!isFiniteNumber(value) || !Number.isInteger(value) || value < 1 || value > most) {
        say(issues, path, `must be a whole number from 1 to ${most}`);
    }
};

export const checkAbove = (issues: Issues, value: unknown, path: string): void => {
    if (!isFiniteNumber(value) || value <= 0) {
        say(issues, path, "must be a finite number above 0");
    }
};

export const checkUnit = (issues: Issues, value: unknown, path: string, more = ""): void => {
    if (!isUnit(value)) {
        say(issues, path, `must be one of ${UNITS.join(", ")}${more}`);
    }
};

export const checkPoint = (issues: Issues, value: unknown, path: string, noun = "a point"): void => {
    if (!isTriple(value)) {
        say(issues, path, `must be ${noun} of three finite numbers`);
    } else {
        checkNear(issues, value, path);
    }
};

export const checkDirection = (issues: Issues, value: unknown, path: string): void => {
    if (!isTriple(value)) {
        say(issues, path, "must be a direction of three finite numbers");
    } else if (refusedInput(() => base.frame.fromPointAndNormal({ origin: [0, 0, 0], normal: value })) !== undefined) {
        say(issues, path, "has no length, so it points nowhere");
    }
};

export const checkFrame = (issues: Issues, value: unknown, path: string): void => {
    if (!isRecord(value) || !isTriple(value["origin"]) || !isTriple(value["normal"]) || !isTriple(value["direction"])) {
        say(issues, path, "must be a frame: an `origin`, a `normal` and a `direction`, three finite numbers each");
        return;
    }
    const { origin, normal, direction } = value;
    checkNear(issues, origin, within(path, "origin"));
    const refused = refusedInput(() => base.frame.create({ origin, normal, direction }));
    if (refused !== undefined) {
        say(issues, within(path, refused), FRAME_FAULTS[refused] ?? "cannot be used");
    }
};

export const checkVersion = (issues: Issues, { schemaVersion = FORMAT_VERSION }: Fields): void => {
    if (schemaVersion !== FORMAT_VERSION) {
        const isNewer = isFiniteNumber(schemaVersion) && schemaVersion > FORMAT_VERSION;
        say(issues, "schemaVersion", isNewer ? `is ${schemaVersion}, newer than this version of the package reads: it reads ${FORMAT_VERSION}` : `must be ${FORMAT_VERSION}, or be left out`);
    }
};

const said = (issues: Issues): string => {
    const named = issues.slice(0, ISSUES_IN_MESSAGE).map(({ path, message }) => (path === "" ? `it ${message}` : `\`${path}\` ${message}`)).join("; ");
    return `${named}${issues.length > ISSUES_IN_MESSAGE ? `; and ${issues.length - ISSUES_IN_MESSAGE} more` : ""}.`;
};

export const refuseIssues = (issues: Issues, property: string): void => {
    if (issues.length > 0) {
        throw new InputError(`\`${property}\` cannot be used: ${said(issues)}`, property);
    }
};

export const inputOf = (path: string): string => path.split(/[.[]/, 1)[0]!;

export const refuseInputs = (issues: Issues): void => {
    if (issues.length > 0) {
        throw new InputError(said(issues), inputOf(issues[0]!.path));
    }
};

export const refuseWrong = (check: (issues: Issues) => void): void => {
    const issues: Issues = [];
    check(issues);
    refuseInputs(issues);
};
