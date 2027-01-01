import type { Base, Inputs } from "@bitbybit-dev/base";
import { supportRule } from "./balance";
import { independentGroups } from "./chain";
import { base, inDegrees, lengthOf } from "./geometry";
import { ACCEPTED_MISS, CARRY_REACH, EQUAL_MISS, FULL_TURN, HALF_TURN, LEAST_SHARE, ROUNDING, SEEN_MISS, START_BASES, START_REACH } from "./kinematics.constants";
import type { GroupReached, LinkTask, MechanismModel, MechanismReached, MechanismTask, Placement, ReachProblem, ReachSettings, Rule, SolveGroup, TaskMiss } from "./kinematics-types";
import { loopMatch, matchRule, mismatch, spinLimitRule, taskMatch, valueRule } from "./rules";
import { placedMechanism } from "./tree";

type Found = Inputs.Math.ClosestValues;

const { math, vector } = base;

const isLinkTask = (task: MechanismTask): task is LinkTask => task.task !== "value";

const ruleOf = (model: MechanismModel, task: MechanismTask): Rule => (isLinkTask(task) ? matchRule(model, taskMatch(task)) : valueRule(model, task));

export const loopRules = (model: MechanismModel): Rule[] => model.loops.map(loop => matchRule(model, loopMatch(loop)));

export const reachProblem = (model: MechanismModel, tasks: readonly MechanismTask[], support: ReachSettings["support"] = [], standing?: Placement): ReachProblem => {
    const levels = [loopRules(model), ...[true, false].map(isKept => tasks.filter(task => task.isKept === isKept).map(task => ruleOf(model, task)))];
    const rules = levels.flat();
    const limits = [...model.spinLimits.map(limit => spinLimitRule(model, limit)), ...(support.length === 0 ? [] : [supportRule(model, support)])];
    let last: Placement | undefined;
    let around = standing;
    const placed = (values: number[]): Placement => {
        if (last?.values !== values) {
            last = placedMechanism(model, values, around);
            around = around !== undefined && values.filter((value, at) => value !== around!.values[at]).length <= 1 ? around : last;
        }
        return last;
    };
    const missesOf = (own: readonly Rule[]) => (values: number[]): number[] => own.flatMap(rule => rule.misses(placed(values)));
    const slopesOf = (own: readonly Rule[]) => (values: number[]): number[][] => own.flatMap(rule => rule.slopes(placed(values)));
    return {
        misses: missesOf(rules), slopes: slopesOf(rules),
        levels: levels.map(level => level.reduce((rows, rule) => rows + rule.rows, 0)),
        ...(limits.length === 0 ? {} : { limits: missesOf(limits), limitSlopes: slopesOf(limits) }),
        least: model.least, most: model.most, paces: model.paces,
    };
};

export const acceptedMiss = ({ size, farthest }: MechanismModel, goal: Base.Point3 = [0, 0, 0]): number =>
    Math.max(ACCEPTED_MISS, ROUNDING * Math.max(farthest, ...goal.map(Math.abs)) / size);

const missOf = (model: MechanismModel, placement: Placement, task: MechanismTask): TaskMiss => {
    const { size, paces } = model;
    const isMetBy = (miss: number, accepted: number): boolean => miss <= Math.max(SEEN_MISS, accepted) && miss * task.weight <= accepted;
    if (!isLinkTask(task)) {
        const distance = Math.abs(task.goal - placement.values[task.value]!);
        return { distance, angle: 0, isMet: isMetBy(distance / paces[task.value]!, ACCEPTED_MISS) };
    }
    const match = taskMatch(task);
    const { gap, turn } = mismatch(placement, match);
    const distance = match.moves.length === 0 ? 0 : lengthOf(gap);
    const angle = lengthOf(turn);
    return { distance, angle: inDegrees(angle), isMet: isMetBy(Math.hypot(distance / size, angle), acceptedMiss(model, task.goal.origin)) };
};

export const startOf = ({ least, most, paces }: MechanismModel, attempt: number, around: readonly number[], moving?: ReadonlySet<number>): number[] =>
    around.map((value, at) => {
        if (moving?.has(at) === false) {
            return value;
        }
        const reach = START_REACH * paces[at]!;
        const from = Math.max(least[at]!, Math.min(value, most[at]!) - reach);
        const to = Math.min(most[at]!, Math.max(value, least[at]!) + reach);
        const skip = attempt * (1 + Math.floor(at / START_BASES.length)) + at - 1;
        const [share] = math.haltonNumbers({ count: 1, base: START_BASES[at % START_BASES.length]!, skip });
        return from + (to - from) * share!;
    });

const isCloser = (found: Found, best: Found, accepted: number): boolean => {
    const [own, known] = [found, best].map(({ crossed, levels }) => [crossed, ...levels.map(({ miss }) => miss)]);
    const level = own!.findIndex((miss, at) => Math.max(miss, known![at]!) > accepted && Math.abs(miss - known![at]!) > EQUAL_MISS * known![at]!);
    return level !== -1 && own![level]! < known![level]!;
};

const withinHalfATurn = ({ tree, follows, least, most }: MechanismModel, tasks: readonly MechanismTask[], values: readonly number[]): number[] => {
    const within = [...values];
    const asked = new Set(tasks.map(task => (isLinkTask(task) ? -1 : task.value)));
    for (const { firstValue, values: parts } of tree.steps) {
        const spin = parts.flatMap(({ part }, at) => (part === "spin" ? [follows[firstValue + at]!.source] : []));
        const angle = vector.norm({ vector: spin.map(at => within[at]!) });
        const isOpen = spin.every(at => least[at] === -Infinity && most[at] === Infinity && !asked.has(at));
        if (isOpen && angle > HALF_TURN) {
            const share = 1 - FULL_TURN * Math.round(angle / FULL_TURN) / angle;
            spin.forEach(at => {
                within[at] = within[at]! * share;
            });
        }
    }
    return within;
};

export const hasMoved = ({ paces }: Pick<MechanismModel, "paces">, from: readonly number[], to: readonly number[]): boolean => from.some((value, at) => Math.abs(to[at]! - value) > SEEN_MISS * paces[at]!);

const carriedOn = ({ misses, slopes, paces }: ReachProblem, values: number[], before: readonly number[]): number[] => {
    const heading = values.map((value, at) => value - before[at]!);
    const rates = slopes(values).map(row => vector.dot({ first: row, second: heading }));
    const missed = misses(values);
    const share = -vector.dot({ first: rates, second: missed }) / vector.dot({ first: rates, second: rates });
    if (!Number.isFinite(share)) {
        return values;
    }
    const farthest = Math.max(...heading.map((step, at) => Math.abs(step * share) / paces[at]!));
    const kept = share * Math.min(1, CARRY_REACH / farthest);
    const next = values.map((value, at) => value + heading[at]! * kept);
    return vector.norm({ vector: misses(next) }) < vector.norm({ vector: missed }) ? next : values;
};

const amongOnly = (problem: ReachProblem, at: readonly number[], whole: readonly number[]): ReachProblem => {
    const { misses, slopes, limits, limitSlopes, least, most, paces } = problem;
    const picked = (row: readonly number[]): number[] => at.map(value => row[value]!);
    let own: readonly number[] | undefined;
    let all: number[] = [];
    const allWith = (values: number[]): number[] => {
        if (own !== values) {
            own = values;
            all = [...whole];
            at.forEach((value, index) => {
                all[value] = values[index]!;
            });
        }
        return all;
    };
    return {
        ...problem, least: picked(least), most: picked(most), paces: picked(paces),
        misses: values => misses(allWith(values)), slopes: values => slopes(allWith(values)).map(picked),
        ...(limits === undefined ? {} : { limits: values => limits(allWith(values)) }),
        ...(limitSlopes === undefined ? {} : { limitSlopes: values => limitSlopes(allWith(values)).map(picked) }),
    };
};

const groupReached = (model: MechanismModel, { values: at, loops, tasks, spinLimits, isSupported }: SolveGroup, standing: Placement, { support, before, attempts = 1, passes }: ReachSettings): GroupReached => {
    const picked = (values: readonly number[]): number[] => at.map(value => values[value]!);
    const lightest = tasks.reduce((least, { weight }) => Math.min(least, weight), 1);
    const tolerance = acceptedMiss(model) * Math.max(lightest, LEAST_SHARE);
    const whole = reachProblem({ ...model, loops, spinLimits }, tasks, isSupported ? support : undefined, standing);
    const asked = { ...amongOnly(whole, at, standing.values), tolerance, ...(passes === undefined ? {} : { passes }) };
    const from = picked(standing.values);
    const stood = before === undefined ? from : picked(before);
    let found = math.closestValues({ ...asked, start: hasMoved(asked, stood, from) ? carriedOn(asked, from, stood) : from });
    let taken = found.passes;
    for (let attempt = 1; attempt < attempts && !found.met && at.length > 0; attempt++) {
        const again = math.closestValues({ ...asked, start: picked(startOf(model, attempt, standing.values)) });
        taken += again.passes;
        found = isCloser(again, found, tolerance) ? again : found;
    }
    return { at, found, passes: taken };
};

const allWithin = ({ least, most }: MechanismModel, values: readonly number[]): number[] => values.map((value, at) => Math.min(most[at]!, Math.max(least[at]!, value)));

const standsAsAsked = ({ loops, tasks, spinLimits, isSupported }: SolveGroup, values: readonly number[], within: readonly number[]): boolean =>
    loops.length === 0 && spinLimits.length === 0 && !isSupported && tasks.every(task => !isLinkTask(task) && values[task.value] === task.goal && within[task.value] === task.goal);

export const mechanismReached = (model: MechanismModel, tasks: readonly MechanismTask[], start: readonly number[], settings: ReachSettings = {}): MechanismReached => {
    const accepted = acceptedMiss(model);
    const from = withinHalfATurn(model, tasks, start);
    const standing = placedMechanism(model, from);
    const together = allWithin(model, from);
    const groups = independentGroups(model, tasks, settings.support !== undefined && settings.support.length > 0)
        .filter(group => !standsAsAsked(group, from, together)).map(group => groupReached(model, group, standing, settings));
    groups.forEach(({ at, found }) => at.forEach((value, index) => {
        together[value] = found.values[index]!;
    }));
    const values = withinHalfATurn(model, tasks, together);
    const placement = placedMechanism(model, values, standing);
    const misses = tasks.map(task => missOf(model, placement, task));
    const isClosed = groups.every(({ found }) => found.levels[0]!.miss <= accepted);
    const isWithinLimits = groups.every(({ found }) => found.crossed <= accepted);
    return {
        values, misses, isClosed, isWithinLimits, isSettled: groups.every(({ found }) => found.settled),
        passes: groups.reduce((sum, { passes }) => sum + passes, 0), isReached: isClosed && isWithinLimits && misses.every(({ isMet }) => isMet),
    };
};

export const drivenTasks = (model: MechanismModel, asked: readonly number[]): MechanismTask[] =>
    model.driven.map(value => ({ task: "value", value, goal: asked[value]!, weight: 1, isKept: false }));

export const mechanismClosed = (model: MechanismModel, asked: readonly number[]): MechanismReached => mechanismReached(model, drivenTasks(model, asked), asked);
