import type { SettledRules } from "../solve/solve-types";
import type { FlatSketch, GivenWithDrawing, SettledTurns, SketchRule } from "./sketch-types";
import { clamped } from "../geometry/scalars";
import { asFarRound, ruleMiss } from "./rule-kinds";
import { FIRST_TURN, FULL, LARGEST_TURN, QUARTER } from "./sketch.constants";

type Settle = (flat: FlatSketch, start: Float64Array) => SettledRules;

const turnLeft = (rule: SketchRule, start: Float64Array): number => {
    const { kind, amounts: [wanted, , drawn] } = rule;
    return kind !== "turn" ? 0 : drawn === undefined ? ruleMiss(rule, start) : wanted! - drawn;
};

const bendLeft = ({ at: [center, from, to, radius], amounts: [wanted, , drawn] }: SketchRule, rules: readonly SketchRule[], start: Float64Array): number => {
    if (rules.some(({ kind, at }) => kind === "turn" && at[0] === center && at[1] === from && at[2] === center && at[3] === to)) {
        return 0;
    }
    const held = rules.find(({ kind, at: [value, other] }) => kind === "difference" && value === radius && other! < 0);
    return clamped(Math.abs(wanted! / (held?.amounts[0] ?? start[radius!]!) - drawn!), QUARTER, FULL);
};

const partTurned = (rule: SketchRule, { amounts: [, , drawn] }: SketchRule, whole: number, turned: number): SketchRule => {
    const left = Math.max(0, Math.abs(whole) - turned);
    if (left === 0) {
        return rule;
    }
    const [wanted, way, swept] = rule.amounts;
    const share = left / Math.abs(whole);
    return { ...rule, amounts: rule.kind === "arcLength" ? [wanted! * (1 - share), way!, swept!, -share * drawn!] : [wanted! - Math.sign(whole) * left, way!] };
};

const valuesPulled = ({ points, radii }: FlatSketch, pulled: readonly string[]): number[] => pulled.flatMap(id => {
    const at = points.get(id);
    return at === undefined ? [radii.get(id)!] : [at, at + 1];
});

const onwards = (before: Float64Array, now: Float64Array, last: number, step: number): Float64Array => {
    const share = last === 0 ? 0 : step * step / (last * (2 * step + last));
    return now.map((value, at) => value + share * (value - before[at]!));
};

const inSteps = (flat: FlatSketch, wholes: readonly number[], pulled: readonly string[], settle: Settle): SettledTurns | undefined => {
    const { start } = flat;
    const farthest = wholes.reduce((most, whole) => Math.max(most, Math.abs(whole)), 0);
    if (!(farthest > FIRST_TURN)) {
        return undefined;
    }
    const held = valuesPulled(flat, pulled);
    let swept = flat;
    const settleAt = (turned: number, from: Float64Array): SettledRules => {
        const settled = settle({ ...swept, rules: swept.rules.map((rule, at) => partTurned(rule, flat.rules[at]!, wholes[at]!, turned)) }, from);
        swept = sweptTo(swept, settled.values);
        return settled;
    };
    let [before, last, turned] = [start, 0, 0];
    let settled = settleAt(0, start);
    while (settled.isMet && turned < farthest) {
        const step = Math.min(last === 0 ? FIRST_TURN : 2 * last, LARGEST_TURN, farthest - turned);
        const next = onwards(before, settled.values, last, step);
        for (const value of held) {
            next[value] = start[value]!;
        }
        [before, last, turned] = [settled.values, step, turned + step];
        settled = settleAt(turned, next);
    }
    return settled.isMet ? { flat: swept, settled } : undefined;
};

export const sweptTo = (flat: FlatSketch, values: Float64Array): FlatSketch => ({
    ...flat,
    rules: flat.rules.map(rule => asFarRound(rule, values)),
    limits: flat.limits.map(limit => ({ ...limit, rule: asFarRound(limit.rule, values) })),
});

export const turnedInSteps = (flat: FlatSketch, { pulled = [], isPulledAway = pulled.length > 0 }: GivenWithDrawing, settle: Settle): SettledTurns | undefined =>
    (isPulledAway ? undefined : inSteps(flat, flat.rules.map(rule => turnLeft(rule, flat.start)), pulled, settle));

export const bentInSteps = (flat: FlatSketch, { pulled = [], isPulledAway = pulled.length > 0 }: GivenWithDrawing, settle: Settle): SettledTurns | undefined => {
    const { rules, start } = flat;
    return isPulledAway || !rules.some(({ kind }) => kind === "arcLength") ? undefined
        : inSteps(flat, rules.map(rule => (rule.kind === "arcLength" ? bendLeft(rule, rules, start) : turnLeft(rule, start))), pulled, settle);
};
