import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { FULL_TURN, HALF_TURN } from "../kinematics/kinematics.constants";
import { checkPoint, say } from "../mechanisms/check-values";
import type { CompiledMechanism, Issues, OwnValue } from "../mechanisms/mechanism-types";
import { ANGLES } from "../mechanisms/mechanisms.constants";
import type { ConnectorPull, NumberNow, Pull, PulledFrame, Range, ReadChanges } from "./motion-types";
import { OFFSET_STEPS, PARTS_OF_A_STEP, QUATERNION_NUMBERS } from "./motion.constants";

const { math, vector } = base;

export const pullsOf = ({ values, connectors }: CompiledMechanism): Map<string, Pull> => new Map<string, Pull>([
    ...values.map(({ joint, kind }, at): [string, Pull] => {
        const isOnly = values.filter(own => own.joint === joint).length === 1;
        return [`${joint}.${kind}`, { part: "value", at, name: isOnly ? joint : `${joint} ${kind}` }];
    }),
    ...connectors.flatMap(({ name }) => (["position", "turn"] as const).map((part): [string, Pull] => [`${name}.${part}`, { part, connector: name }])),
]);

const turnsWithoutEnd = ({ kind, least, most }: OwnValue): boolean => kind === "angle" && least === -Infinity && most === Infinity;

const angleNear = (from: number, to: number): number => math.shortestAngle({ from, to, fullTurn: FULL_TURN });

export const valueAsked = (own: OwnValue, asked: number, standing: number): number => (turnsWithoutEnd(own) ? angleNear(standing, asked) : asked);

const rangeOf = (own: OwnValue, rest: number, size: number): Range => {
    const { kind, least, most } = own;
    const reach = ANGLES.has(kind) ? HALF_TURN : size;
    const middle = turnsWithoutEnd(own) ? 0 : rest;
    return [least === -Infinity ? middle - reach : least, most === Infinity ? middle + reach : most];
};

const endOnStep = (end: number, step: number, outward: 1 | -1): number => {
    const near = math.roundToStep({ number: end, step });
    return outward * (end - near) > step / (2 * PARTS_OF_A_STEP) ? math.roundToStep({ number: near + outward * step, step }) : near;
};

export const liveNumber = (own: OwnValue, name: string, { now, rest, size, isMoving }: NumberNow): Simulation.LiveMechanismValue => {
    const [least, most] = rangeOf(own, rest, size);
    const isAngle = ANGLES.has(own.kind);
    const step = isAngle ? 1 : math.niceStep({ number: size / OFFSET_STEPS });
    const shown = turnsWithoutEnd(own) ? angleNear(0, now) : now;
    const value = math.clamp({ number: math.roundToStep({ number: shown, step: isMoving ? step : step / PARTS_OF_A_STEP }), min: least, max: most });
    return { value, name, min: endOnStep(least, step, -1), max: endOnStep(most, step, 1), step, typedStep: 0, ...(isAngle ? { unit: "°" } : {}) };
};

const isQuaternion = (value: unknown): value is Base.Quaternion =>
    Array.isArray(value) && value.length === QUATERNION_NUMBERS && value.every(isFiniteNumber) && vector.norm({ vector: value }) > 0;

const isPoint = (issues: Issues, value: unknown, path: string): value is Base.Point3 => {
    const before = issues.length;
    checkPoint(issues, value, path);
    return issues.length === before;
};

const readFrame = (issues: Issues, pulled: PulledFrame, { part }: ConnectorPull, value: unknown, key: string): void => {
    if (part === "position") {
        if (isPoint(issues, value, key)) {
            pulled.position = value;
        }
    } else if (isQuaternion(value)) {
        pulled.turn = value;
    } else {
        say(issues, key, "must be a turn of four finite numbers that are not all 0");
    }
};

export const changesRead = (issues: Issues, pulls: ReadonlyMap<string, Pull>, changes: Simulation.LiveChanges): ReadChanges => {
    const values = new Map<number, number>();
    const frames = new Map<string, PulledFrame>();
    for (const [key, value] of Object.entries(changes)) {
        const pull = pulls.get(key);
        if (pull === undefined) {
            say(issues, key, `is no value of the mechanism, which has ${[...pulls.keys()].join(", ")}`);
        } else if (pull.part !== "value") {
            const pulled = frames.get(pull.connector) ?? {};
            readFrame(issues, pulled, pull, value, key);
            frames.set(pull.connector, pulled);
        } else if (isFiniteNumber(value)) {
            values.set(pull.at, value);
        } else {
            say(issues, key, "must be a finite number");
        }
    }
    return { values, frames };
};
