import type { Inputs } from "@bitbybit-dev/base";
import { chainOf } from "./chain";
import { along, axesOf, base } from "./geometry";
import { BESIDE, DIRECTIONS, NEARBY, SEEN_SHARE, TWIST_SIZE } from "./kinematics.constants";
import type { Axes, FreeMoves, LinkFreedom, LinkMove, MechanismFreedom, MechanismModel, MechanismReached, PlaceTask, Rule } from "./kinematics-types";
import { loopRules, mechanismReached } from "./reach";
import { matchRule, taskMatch } from "./rules";
import { placedMechanism } from "./tree";

type Parts = Inputs.Math.SingularValues;

const { math, vector } = base;
const WORLD = axesOf({ origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] });
const STANDS_STILL: LinkFreedom = { ways: 0, directions: 0, share: 0, slowest: { move: [0, 0, 0], turn: [0, 0, 0] } };

const paceOf = ({ least, most, paces }: MechanismModel, at: number): number => (least[at] === most[at] ? 0 : paces[at]!);

export const movingAmong = (model: MechanismModel, values: ReadonlySet<number>): number => [...values].filter(at => paceOf(model, at) !== 0).length;

const rowsOf = (model: MechanismModel, rules: readonly Rule[], values: readonly number[]): number[][] => {
    const placement = placedMechanism(model, values);
    return rules.flatMap(rule => rule.slopes(placement)).map(row => row.map((slope, at) => slope * paceOf(model, at)));
};

export const withoutHeld = (row: number[], held: readonly number[][]): number[] =>
    held.reduce((rest, direction) => vector.sub({ first: rest, second: vector.mul({ vector: direction, scalar: along(rest, direction) }) }), row);

const partsOf = (rows: number[][], largest?: number): Parts => {
    const parts = math.singularValues({ rows });
    const least = SEEN_SHARE * (largest ?? parts.sizes[0]!);
    return { ...parts, sizes: parts.sizes.map(size => (size > least ? size : 0)) };
};

const waysOf = ({ sizes }: Parts): number => sizes.filter(size => size > 0).length;

export const heldDirections = (rows: number[][]): number[][] => {
    const parts = partsOf(rows);
    return parts.right.slice(0, waysOf(parts));
};

const heldBy = (model: MechanismModel, values: readonly number[]): number[][] => heldDirections(rowsOf(model, loopRules(model), values));

const besideOf = (model: MechanismModel, values: readonly number[], step: number): MechanismReached =>
    mechanismReached(model, [], values.map((value, at) => {
        const away = step * paceOf(model, at) * (at + 1);
        return value + away > model.most[at]! ? value - away : value + away;
    }));

const mostWays = (model: MechanismModel, values: readonly number[], most: number, here: number, waysAt: (values: readonly number[]) => number): number => {
    if (here >= most) {
        return here;
    }
    const nearby = besideOf(model, values, NEARBY);
    return nearby.isClosed ? Math.max(here, waysAt(nearby.values)) : here;
};

const rowsOfLoops = (model: MechanismModel): number => loopRules(model).reduce((sum, rule) => sum + rule.rows, 0);

export const bindingOf = (model: MechanismModel, values: readonly number[]): number => {
    const waysAt = (at: readonly number[]): number => heldBy(model, at).length;
    return mostWays(model, values, Math.min(rowsOfLoops(model), movingAmong(model, new Set(values.keys()))), waysAt(values), waysAt);
};

export const mechanismFreedom = (model: MechanismModel, values: readonly number[]): MechanismFreedom => {
    const binding = bindingOf(model, values);
    return { free: movingAmong(model, new Set(values.keys())) - binding, repeated: rowsOfLoops(model) - binding };
};

export const looseValues = (model: MechanismModel, values: readonly number[]): boolean[] => {
    const looseAt = (standing: readonly number[]): boolean[] => {
        const held = heldBy(model, standing);
        return standing.map((_, at) => paceOf(model, at) !== 0
            && vector.norm({ vector: withoutHeld(standing.map((_other, other) => (other === at ? 1 : 0)), held) }) > SEEN_SHARE);
    };
    const here = looseAt(values);
    const nearby = here.every(Boolean) ? undefined : besideOf(model, values, NEARBY);
    if (nearby?.isClosed !== true) {
        return here;
    }
    const beside = looseAt(nearby.values);
    return here.map((isLoose, at) => isLoose || beside[at]!);
};

const freeMoves = (model: MechanismModel, link: number, axes: Axes, values: readonly number[]): FreeMoves => {
    const held = heldBy(model, values);
    const rowsFor = (task: PlaceTask): number[][] => rowsOf(model, [matchRule(model, taskMatch({ task, link, axes, goal: WORLD, weight: 1, isKept: false }))], values);
    const whole = rowsFor("frame");
    const largest = vector.norm({ vector: whole.flat() });
    const movesOf = (rows: number[][]): Parts => partsOf(rows.map(row => withoutHeld(row, held)), largest);
    return { binding: held.length, moves: movesOf(whole), directions: waysOf(movesOf(rowsFor("point"))) };
};

const moveAt = ({ left }: Parts, row: number): LinkMove => {
    const [x, y, z, about, across, onward] = left[row]!;
    return { move: [x!, y!, z!], turn: [about!, across!, onward!] };
};

export const linkFreedom = (whole: MechanismModel, link: number, axes: Axes, values: readonly number[]): LinkFreedom => {
    const chain = chainOf(whole, link);
    const model = { ...whole, loops: chain.loops };
    const { binding, moves: here, directions: goes } = freeMoves(model, link, axes, values);
    const free = movingAmong(model, chain.values) - binding;
    const ways = mostWays(model, values, Math.min(TWIST_SIZE, free), waysOf(here), at => waysOf(freeMoves(model, link, axes, at).moves));
    if (ways === 0) {
        return STANDS_STILL;
    }
    const directions = mostWays(model, values, Math.min(DIRECTIONS, free), goes, at => freeMoves(model, link, axes, at).directions);
    const share = here.sizes[0]! === 0 ? 0 : here.sizes[ways - 1]! / here.sizes[0]!;
    return { ways, directions, share, slowest: moveAt(share > SEEN_SHARE ? here : freeMoves(model, link, axes, besideOf(model, values, BESIDE).values).moves, ways - 1) };
};
