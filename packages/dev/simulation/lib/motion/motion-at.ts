import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, lengthOf, times, turnAbout } from "../kinematics/geometry";
import { checkVersion, say } from "../mechanisms/check-values";
import type { Issues, OwnValue } from "../mechanisms/mechanism-types";
import { TRIPLE } from "../mechanisms/mechanisms.constants";

type Vec3 = Base.Vector3;

const { math, transforms } = base;

export const checkTimes = (issues: Issues, times: unknown, count: number, path: string): void => {
    if (!Array.isArray(times) || !times.every(isFiniteNumber)) {
        say(issues, path, "must be a list of finite numbers");
    } else if (times.length !== count) {
        say(issues, path, `holds ${times.length} for ${count} in \`values\`; there must be one for each`);
    } else if (times[0]! < 0 || times.some((time, at) => at > 0 && time < times[at - 1]!)) {
        say(issues, path, "must start at 0 or later and never go back");
    } else if (times.at(-1) === 0) {
        say(issues, path, "must end later than 0");
    }
};

export const checkKeys = (issues: Issues, values: unknown, count: number | undefined, path: string): void => {
    if (!Array.isArray(values) || values.length < 2) {
        say(issues, path, "must be a list of at least two poses, each a list of joint values");
        return;
    }
    const expected = count ?? (Array.isArray(values[0]) ? values[0].length : 0);
    values.forEach((key: unknown, at) => {
        if (!Array.isArray(key) || !key.every(isFiniteNumber)) {
            say(issues, `${path}[${at}]`, "must be a list of finite numbers");
        } else if (key.length !== expected) {
            say(issues, `${path}[${at}]`, `holds ${key.length} of ${expected} joint values`);
        }
    });
};

export const motionIssues = (motion: Simulation.MechanismMotion, count: number): Issues => {
    const issues: Issues = [];
    if (!isRecord(motion)) {
        say(issues, "", "must be a motion as the methods of `motion` return it, with `times` and `values`");
        return issues;
    }
    checkVersion(issues, { ...motion });
    checkKeys(issues, motion.values, count, "values");
    if (issues.length === 0) {
        checkTimes(issues, motion.times, motion.values.length, "times");
    }
    return issues;
};

const partsOf = (key: readonly number[], at: number): Vec3 => [key[at]!, key[at + 1]!, key[at + 2]!];

const turnOf = (turned: Vec3): Base.Quaternion => (lengthOf(turned) === 0 ? [0, 0, 0, 1] : turnAbout(turned, lengthOf(turned)));

const turnBetween = (start: Vec3, end: Vec3, fraction: number): Vec3 => {
    const { axis, angle } = transforms.quaternionToAxisAngle({ quaternion: transforms.quaternionBlend({ start: turnOf(start), end: turnOf(end), fraction }) });
    return times(axis, angle);
};

export const valuesAt = (own: readonly OwnValue[], { times: keys, values }: Pick<Simulation.MechanismMotion, "times" | "values">, time: number): number[] => {
    const next = keys.findIndex(key => key > time);
    if (next <= 0) {
        return [...values.at(next)!];
    }
    const [start, end] = [values[next - 1]!, values[next]!];
    const fraction = math.inverseLerp({ start: keys[next - 1]!, end: keys[next]!, value: time });
    const blended = start.map((value, at) => math.lerp({ start: value, end: end[at]!, t: fraction }));
    own.forEach(({ kind }, at) => {
        if (kind === "turnX") {
            blended.splice(at, TRIPLE, ...turnBetween(partsOf(start, at), partsOf(end, at), fraction));
        }
    });
    return blended;
};
