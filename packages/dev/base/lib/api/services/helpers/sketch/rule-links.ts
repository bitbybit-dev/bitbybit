import type { KnownDifferences, ValueLink } from "../solve/solve-types";
import type { SketchRule } from "./sketch-types";
import { EXACT, QUARTER } from "./sketch.constants";

type Values = ArrayLike<number>;
type Linked = ValueLink | "settled" | undefined;

const signOf = (values: Values, first: number, second: number): 1 | -1 => (values[first]! < values[second]! ? -1 : 1);

const differenceLink = ({ at: [first, second], amounts: [shift] }: SketchRule, { ground }: KnownDifferences): Linked =>
    ({ first: first!, second: second! < 0 ? ground : second!, shift: shift! });

const reachOf = (radii: readonly number[], amounts: readonly number[], known: KnownDifferences): number | undefined => {
    let reach = amounts[radii.length]!;
    for (const [at, radius] of radii.entries()) {
        const number = radius < 0 ? 0 : known.numberOf(radius);
        if (number === undefined) {
            return undefined;
        }
        reach += amounts[at]! * number;
    }
    return reach;
};

const distanceLink = ({ at: [first, second, ...radii], amounts }: SketchRule, known: KnownDifferences, values: Values): Linked => {
    const wanted = reachOf(radii, amounts, known);
    const reach = wanted !== undefined && amounts[radii.length + 1] !== undefined ? Math.abs(wanted) : wanted;
    const across = known.between(first!, second!);
    const up = known.between(first! + 1, second! + 1);
    const held = across ?? up;
    if (reach === undefined || held === undefined) {
        return undefined;
    }
    if (across !== undefined && up !== undefined) {
        return "settled";
    }
    const left = reach * reach - held * held;
    if (reach < 0 || left < EXACT) {
        return undefined;
    }
    const along = across === undefined ? 0 : 1;
    return { first: first! + along, second: second! + along, shift: signOf(values, first! + along, second! + along) * Math.sqrt(left), isChoice: true };
};

const axisOf = (start: number, end: number, known: KnownDifferences): 0 | 1 | undefined =>
    (start < 0 ? 0 : known.between(start + 1, end + 1) === 0 ? 0 : known.between(start, end) === 0 ? 1 : undefined);

const levelLink = (start: number, end: number, axis: 0 | 1): ValueLink => ({ first: start + 1 - axis, second: end + 1 - axis, shift: 0 });

const sideLink = ({ at: [point, start, end, ...radii], amounts }: SketchRule, known: KnownDifferences, values: Values): Linked => {
    const reach = reachOf(radii, amounts, known);
    const axis = axisOf(start!, end!, known);
    if (reach === undefined || axis === undefined) {
        return undefined;
    }
    const across = 1 - axis;
    if (known.between(point! + across, start! + across) !== undefined) {
        return "settled";
    }
    const drawn = amounts[radii.length + 1];
    return { first: point! + across, second: start! + across, shift: (drawn ?? 1) * signOf(values, end! + axis, start! + axis) * (axis === 0 ? reach : -reach), isChoice: drawn !== undefined };
};

const turnLink = ({ at: [start, end, otherStart, otherEnd], amounts: [wanted] }: SketchRule, known: KnownDifferences): Linked => {
    const quarters = Math.round(wanted! / QUARTER);
    if (Math.abs(wanted! - quarters * QUARTER) > EXACT) {
        return undefined;
    }
    const axis = axisOf(start!, end!, known);
    const other = axisOf(otherStart!, otherEnd!, known);
    const turned = (from: 0 | 1): 0 | 1 => (quarters % 2 === 0 ? from : from === 0 ? 1 : 0);
    if (axis !== undefined && other !== undefined) {
        return "settled";
    }
    return axis !== undefined ? levelLink(otherStart!, otherEnd!, turned(axis)) : other !== undefined ? levelLink(start!, end!, turned(other)) : undefined;
};

const middleLink = ({ at: [middle, first, second] }: SketchRule, known: KnownDifferences): Linked => {
    const [toFirst, toSecond, between] = [known.between(middle!, first!), known.between(middle!, second!), known.between(first!, second!)];
    if (toFirst !== undefined && toSecond !== undefined) {
        return "settled";
    }
    return between !== undefined ? { first: middle!, second: second!, shift: between / 2 }
        : toFirst !== undefined ? { first: second!, second: middle!, shift: toFirst }
            : toSecond !== undefined ? { first: first!, second: middle!, shift: toSecond } : undefined;
};

export const ruleLink = (rule: SketchRule, known: KnownDifferences, values: Values): Linked => {
    switch (rule.kind) {
        case "difference":
            return differenceLink(rule, known);
        case "distance":
            return distanceLink(rule, known, values);
        case "side":
            return sideLink(rule, known, values);
        case "turn":
            return turnLink(rule, known);
        case "middle":
            return middleLink(rule, known);
        default:
            return undefined;
    }
};
