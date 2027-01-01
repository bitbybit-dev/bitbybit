import type { SlopeTaker } from "../solve/solve-types";
import type { SketchRule } from "./sketch-types";
import { FULL, HALF_WAY } from "./sketch.constants";

type Values = ArrayLike<number>;
type Way = readonly [number, number, number];

const ALONG_X: Way = [1, 0, 1];

const differenceMiss = ({ at: [first, second], amounts: [wanted] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    take?.(first!, 1);
    if (second! < 0) {
        return wanted! - values[first!]!;
    }
    take?.(second!, -1);
    return wanted! - values[first!]! + values[second!]!;
};

const apart = (values: Values, from: number, to: number): Way => {
    const x = values[to]! - values[from]!;
    const y = values[to + 1]! - values[from + 1]!;
    return [x, y, Math.sqrt(x * x + y * y)];
};

const takeStretch = (take: SlopeTaker | undefined, from: number, to: number, [x, y, length]: Way, share: number): void => {
    const [alongX, alongY] = length > 0 ? [share * x / length, share * y / length] : [share, 0];
    take?.(to, alongX);
    take?.(to + 1, alongY);
    take?.(from, -alongX);
    take?.(from + 1, -alongY);
};

const facing = (size: number, drawn: number | undefined): number => (drawn === undefined ? 1 : size * drawn > 0 ? drawn : -drawn);

const distanceMiss = ({ at: [first, second, radius, otherRadius], amounts: [share, otherShare, fixed, drawn] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const way = apart(values, second!, first!);
    takeStretch(take, second!, first!, way, 1);
    const wanted = fixed! + (radius! < 0 ? 0 : share! * values[radius!]!) + (otherRadius! < 0 ? 0 : otherShare! * values[otherRadius!]!);
    const sign = facing(wanted, drawn);
    if (radius! >= 0) {
        take?.(radius!, -sign * share!);
    }
    if (otherRadius! >= 0) {
        take?.(otherRadius!, -sign * otherShare!);
    }
    return sign * wanted - way[2];
};

const equalLengthsMiss = ({ at: [start, end, otherStart, otherEnd] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const way = apart(values, start!, end!);
    const other = apart(values, otherStart!, otherEnd!);
    takeStretch(take, start!, end!, way, 1);
    takeStretch(take, otherStart!, otherEnd!, other, -1);
    return other[2] - way[2];
};

const sideMiss = ({ at: [point, start, end, radius], amounts: [share, fixed, drawn] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const [x, y, length] = apart(values, start!, end!);
    const [toX, toY] = apart(values, start!, point!);
    const across = (x * toY - y * toX) / length;
    const sign = facing(across, drawn);
    const [alongX, alongY] = [sign * x / length, sign * y / length];
    const side = sign * across;
    const reached = (x * toX + y * toY) / (length * length);
    take?.(point!, -alongY);
    take?.(point! + 1, alongX);
    take?.(start!, alongY * (1 - reached));
    take?.(start! + 1, -alongX * (1 - reached));
    take?.(end!, alongY * reached);
    take?.(end! + 1, -alongX * reached);
    if (radius! < 0) {
        return fixed! - side;
    }
    take?.(radius!, -share!);
    return fixed! + share! * values[radius!]! - side;
};

const takeTurn = (take: SlopeTaker | undefined, from: number, to: number, [x, y, length]: Way, share: number): void => {
    const [slopeX, slopeY] = [-share * y / (length * length), share * x / (length * length)];
    take?.(to, slopeX);
    take?.(to + 1, slopeY);
    take?.(from, -slopeX);
    take?.(from + 1, -slopeY);
};

const turnMiss = ({ at: [start, end, otherStart, otherEnd], amounts: [wanted, period] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const [x, y, length] = start! < 0 ? ALONG_X : apart(values, start!, end!);
    const [otherX, otherY, otherLength] = apart(values, otherStart!, otherEnd!);
    if (length === 0 || otherLength === 0) {
        return NaN;
    }
    if (start! >= 0) {
        takeTurn(take, start!, end!, [x, y, length], -1);
    }
    takeTurn(take, otherStart!, otherEnd!, [otherX, otherY, otherLength], 1);
    const miss = wanted! - Math.atan2(x * otherY - y * otherX, x * otherX + y * otherY);
    return miss - period! * Math.round(miss / period!);
};

const middleMiss = ({ at: [middle, first, second] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    take?.(middle!, 1);
    take?.(first!, -HALF_WAY);
    take?.(second!, -HALF_WAY);
    return (values[first!]! + values[second!]!) / 2 - values[middle!]!;
};

const midwayOnLineMiss = ({ at: [first, second, start, end] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const [x, y, length] = apart(values, start!, end!);
    const [firstX, firstY] = apart(values, start!, first!);
    const [secondX, secondY] = apart(values, start!, second!);
    const [alongX, alongY] = [x / length, y / length];
    const [middleX, middleY] = [(firstX + secondX) / 2, (firstY + secondY) / 2];
    const share = (alongX * middleX + alongY * middleY) / length;
    for (const point of [first!, second!]) {
        take?.(point, -alongY / 2);
        take?.(point + 1, alongX / 2);
    }
    take?.(start!, alongY * (1 - share));
    take?.(start! + 1, -alongX * (1 - share));
    take?.(end!, alongY * share);
    take?.(end! + 1, -alongX * share);
    return alongY * middleX - alongX * middleY;
};

const squareToLineMiss = ({ at: [first, second, start, end] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const [x, y, length] = apart(values, start!, end!);
    const [gapX, gapY] = apart(values, second!, first!);
    const [alongX, alongY] = [x / length, y / length];
    const turned = (alongX * gapY - alongY * gapX) / length;
    take?.(first!, alongX);
    take?.(first! + 1, alongY);
    take?.(second!, -alongX);
    take?.(second! + 1, -alongY);
    take?.(end!, -alongY * turned);
    take?.(end! + 1, alongX * turned);
    take?.(start!, alongY * turned);
    take?.(start! + 1, -alongX * turned);
    return -(alongX * gapX + alongY * gapY);
};

const sweepNear = (drawn: number, way: number, [x, y]: Way, [otherX, otherY]: Way): number => {
    const turn = way * Math.atan2(x * otherY - y * otherX, x * otherX + y * otherY);
    return turn + FULL * Math.round((drawn - turn) / FULL);
};

const arcLengthMiss = ({ at: [center, start, end, radius], amounts: [wanted, way, drawn, left = 0] }: SketchRule, values: Values, take?: SlopeTaker): number => {
    const [x, y, length] = apart(values, center!, start!);
    const [otherX, otherY, otherLength] = apart(values, center!, end!);
    if (length === 0 || otherLength === 0) {
        return NaN;
    }
    const sweep = sweepNear(drawn!, way!, [x, y, length], [otherX, otherY, otherLength]) + left;
    const size = radius! < 0 ? 1 : values[radius!]!;
    takeTurn(take, center!, start!, [x, y, length], -way! * size);
    takeTurn(take, center!, end!, [otherX, otherY, otherLength], way! * size);
    if (radius! >= 0) {
        take?.(radius!, sweep);
    }
    return wanted! - size * sweep;
};

const MISSES = {
    difference: differenceMiss,
    distance: distanceMiss,
    equalLengths: equalLengthsMiss,
    side: sideMiss,
    turn: turnMiss,
    middle: middleMiss,
    midwayOnLine: midwayOnLineMiss,
    squareToLine: squareToLineMiss,
    arcLength: arcLengthMiss,
} as const;

const PLANE_POINTS = { difference: 0, distance: 2, equalLengths: 4, side: 3, turn: 4, middle: 0, midwayOnLine: 4, squareToLine: 4, arcLength: 3 } as const;

export const ruleMiss = (rule: SketchRule, values: Values, take?: SlopeTaker): number => MISSES[rule.kind](rule, values, take);

export const asFarRound = <Rule extends SketchRule>(rule: Rule, values: Values): Rule => {
    if (rule.kind !== "arcLength") {
        return rule;
    }
    const { at: [center, start, end], amounts: [wanted, way, drawn] } = rule;
    return { ...rule, amounts: [wanted!, way!, sweepNear(drawn!, way!, apart(values, center!, start!), apart(values, center!, end!))] };
};

export const shorterOfTurn = ({ at: [start, end, otherStart, otherEnd] }: SketchRule, values: Values): number =>
    Math.min(start! < 0 ? Infinity : apart(values, start!, end!)[2], apart(values, otherStart!, otherEnd!)[2]);

export const valuesOfRule = ({ kind, at }: SketchRule): number[] =>
    at.flatMap((value, place) => (value < 0 ? [] : place < PLANE_POINTS[kind] ? [value, value + 1] : [value]));
