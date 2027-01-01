import type * as Inputs from "../../../inputs";
import type { RepeatedRule, RuleSet, SettledRules } from "../solve/solve-types";
import type { FlatSketch, GivenWithDrawing, LostShape, MissedPart, SettledSketch, SettledTurns, SketchConflict, SketchRule, UnevenArc, WorstMiss } from "./sketch-types";
import { degreesOf } from "../geometry/scalars";
import { length2 } from "../geometry/vectors";
import { explainRules } from "../solve/explain-rules";
import { settleRules } from "../solve/settle-rules";
import { ACCEPTED_MISS, LOST_SIZE, SMALL_SHARE } from "../solve/solve.constants";
import { flatSketch } from "./flat-sketch";
import { gatheredStart } from "./gathered-start";
import { measuredSizes, sizeIn } from "./measured-sizes";
import { ruleMiss, shorterOfTurn, valuesOfRule } from "./rule-kinds";
import { ruleLink } from "./rule-links";
import { solutionMessage } from "./sketch-wording";
import { ANGULAR, CLEARLY_MORE, FINER, MOST_FINER_ROUNDS, OWN } from "./sketch.constants";
import { bentInSteps, sweptTo, turnedInSteps } from "./turned-in-steps";

type Drawn = Inputs.Constraints.ConstrainedSketch;

const inOrder = (numbers: Iterable<number>): number[] => [...new Set(numbers)].sort((first, second) => first - second);

const isRoundShape = ({ constraint, kind }: SketchRule): boolean => constraint === OWN && kind === "distance";

const namesOf = ({ constraints = [] }: Drawn, own: readonly number[]): string[] => own.map(constraint => constraints[constraint]!.id ?? `constraints[${constraint}]`);

const constraintsOf = ({ rules }: FlatSketch, own: readonly number[]): number[] => inOrder(own.flatMap(rule => [rules[rule]!.constraint, ...rules[rule]!.given])).filter(constraint => constraint !== OWN);

const drawnAt = (drawn: Drawn, { start, points, radii, unit, shift }: FlatSketch, values: Float64Array): Drawn => {
    const placeOf = (value: number, own: number, from = 0): number => (values[value] === start[value] ? own : values[value]! * unit + from);
    const { circles } = drawn;
    return {
        ...drawn,
        points: drawn.points.map(point => {
            const at = points.get(point.id)!;
            return { ...point, at: [placeOf(at, point.at[0], shift[0]), placeOf(at + 1, point.at[1], shift[1])] };
        }),
        ...circles !== undefined && { circles: circles.map(circle => ({ ...circle, radius: placeOf(radii.get(circle.id)!, circle.radius) })) },
    };
};

const missOf = ({ constraints = [] }: Drawn, { unit }: FlatSketch, rule: SketchRule, values: Float64Array): WorstMiss => {
    const miss = Math.abs(ruleMiss(rule, values));
    const isAngular = ANGULAR.includes(constraints[rule.constraint]!.type);
    return { miss, by: rule.kind !== "turn" ? miss * unit : isAngular ? degreesOf(miss) : miss * shorterOfTurn(rule, values) * unit };
};

const missesIn = (drawn: Drawn, flat: FlatSketch, values: Float64Array, clashing: ReadonlySet<number>): ReadonlyMap<number, WorstMiss> => {
    const byPart = new Map<string, MissedPart>();
    flat.rules.forEach((rule, at) => {
        if (clashing.has(rule.constraint)) {
            const part = rule.pair === undefined ? `${at}` : `pair ${rule.pair}`;
            const [missed, before] = [missOf(drawn, flat, rule, values), byPart.get(part)];
            byPart.set(part, before === undefined ? { ...missed, constraint: rule.constraint } : { constraint: rule.constraint, miss: length2([before.miss, missed.miss]), by: length2([before.by, missed.by]) });
        }
    });
    const worst = new Map<number, WorstMiss>();
    for (const { constraint, miss, by } of byPart.values()) {
        if (miss > ACCEPTED_MISS && miss >= (worst.get(constraint)?.miss ?? 0)) {
            worst.set(constraint, { miss, by });
        }
    }
    return worst;
};

const missesOfMisread = (sketch: Drawn, { unit }: FlatSketch, misread: readonly number[]): ReadonlyMap<number, WorstMiss> => new Map(misread.map(constraint => {
    const size = sketch.constraints![constraint] as Inputs.Constraints.SketchDimension;
    const by = Math.abs(sizeIn(sketch, size) - size.value!);
    return [constraint, { miss: by / unit, by }];
}));

const unevenArcs = ({ arcs = [] }: Drawn, { rules, radii, unit }: FlatSketch, values: Float64Array): ReadonlyMap<number, UnevenArc> => {
    const partOf = new Map(arcs.map(({ id }) => [radii.get(id)!, id]));
    const own = new Map<number, number[]>();
    for (const rule of rules.filter(isRoundShape)) {
        const radius = rule.at[2]!;
        own.set(radius, [...own.get(radius) ?? [], ruleMiss(rule, values)]);
    }
    return new Map([...own].map(([radius, [first, second]]) => {
        const miss = Math.abs(first! - second!);
        return [radius, { part: partOf.get(radius)!, miss, by: miss * unit }] as const;
    }).filter(([, { miss }]) => miss > ACCEPTED_MISS));
};

const mostMissed = (misses: ReadonlyMap<number, WorstMiss>): number | undefined =>
    inOrder(misses.keys()).reduce<number | undefined>((most, one) => (most === undefined || misses.get(one)!.miss > misses.get(most)!.miss * CLEARLY_MORE ? one : most), undefined);

const repeatedIn = (drawn: Drawn, flat: FlatSketch, repeated: readonly RepeatedRule[], asked = Infinity): Inputs.Constraints.RepeatedConstraint[] => {
    const by = new Map(repeated.map(({ rule, by: others }) => [rule, others]));
    const rulesOfEach = new Map<number, number[]>();
    flat.rules.forEach(({ constraint }, rule) => {
        const own = rulesOfEach.get(constraint);
        if (own === undefined) {
            rulesOfEach.set(constraint, [rule]);
        } else {
            own.push(rule);
        }
    });
    return [...rulesOfEach]
        .filter(([constraint, own]) => constraint !== OWN && constraint < asked && own.every(rule => by.has(rule)))
        .map(([constraint, own]) => {
            const others = inOrder([...constraintsOf(flat, own.flatMap(rule => by.get(rule)!)), ...own.flatMap(rule => flat.rules[rule]!.given)]).filter(other => other !== constraint);
            return { constraint: namesOf(drawn, [constraint])[0]!, by: namesOf(drawn, others) };
        });
};

const looseIn = ({ points, lines = [], circles = [], arcs = [] }: Drawn, flat: FlatSketch, loose: readonly boolean[]): string[] => {
    const isLoose = (id: string): boolean => loose[flat.points.get(id)!]! || loose[flat.points.get(id)! + 1]!;
    return [
        ...points.filter(({ id }) => isLoose(id)),
        ...lines.filter(({ start, end }) => [start, end].some(isLoose)),
        ...circles.filter(({ id, center }) => isLoose(center) || loose[flat.radii.get(id)!]!),
        ...arcs.filter(({ center, start, end }) => [center, start, end].some(isLoose)),
    ].map(({ id }) => id);
};

export const rulesOfSketch = ({ start, rules, limits, weights }: FlatSketch, isHeldToDrawing = false): RuleSet => {
    const members = [...rules, ...limits.map(({ rule }) => rule)];
    const reads = members.map(valuesOfRule);
    return {
        values: start.length,
        rules: rules.length,
        limits: limits.length,
        reads: member => reads[member]!,
        miss: (member, values, takeSlope) => ruleMiss(members[member]!, values, takeSlope),
        link: (rule, known, values) => ruleLink(rules[rule]!, known, values),
        ...weights !== undefined && { weightOf: value => weights[value]! },
        ...isHeldToDrawing && { sizeAtFirst: limit => limits[limit - rules.length]!.drawn },
    };
};

const misreadIn = ({ readings }: FlatSketch, again: FlatSketch): number[] => again.readings.filter(({ inner }, at) => inner !== readings[at]!.inner).map(({ constraint }) => constraint);

const settledFlat = (sketch: Drawn, begun: FlatSketch, given: GivenWithDrawing, isHeldToDrawing: boolean): SettledTurns => {
    const settle = (flat: FlatSketch, start: Float64Array): SettledRules => settleRules(rulesOfSketch(flat, isHeldToDrawing), start);
    const turned = turnedInSteps(begun, given, settle);
    if (turned !== undefined) {
        return turned;
    }
    const settled = settleRules(rulesOfSketch(begun, isHeldToDrawing), begun.start, () => gatheredStart(sketch, begun));
    const bent = settled.isMet ? undefined : bentInSteps(begun, given, settle);
    return bent ?? { flat: sweptTo(begun, settled.values), settled };
};

const measuredFrom = (first: FlatSketch, again: FlatSketch): FlatSketch => ({
    ...again,
    limits: again.limits.map((limit, at) => ({ ...limit, drawn: first.limits[at]!.drawn * (limit.size === "opening" ? 1 : first.unit / again.unit) })),
});

const settledInRounds = (drawn: Drawn, given: GivenWithDrawing, isHeldToDrawing: boolean): SettledSketch => {
    const settledFrom = (sketch: Drawn, begun: FlatSketch): SettledSketch => {
        const { flat, settled } = settledFlat(sketch, begun, given, isHeldToDrawing);
        return { sketch: drawnAt(sketch, flat, settled.values), flat, rules: rulesOfSketch(flat), settled, misread: [] };
    };
    const first = flatSketch(drawn, given);
    let found = settledFrom(drawn, first);
    for (let round = 0; found.settled.isMet; round++) {
        const again = measuredFrom(first, flatSketch(found.sketch, given));
        const misread = misreadIn(found.flat, again);
        if (misread.length === 0 && (round === MOST_FINER_ROUNDS || again.unit * FINER > found.flat.unit)) {
            return found;
        }
        if (round === MOST_FINER_ROUNDS) {
            return { ...found, misread, settled: { ...found.settled, isMet: false } };
        }
        found = settledFrom(found.sketch, again);
    }
    return found;
};

const hasLostSize = ({ flat: { limits }, settled: { values } }: SettledSketch): boolean => limits.some(({ rule, drawn }) => !(-ruleMiss(rule, values) >= Math.min(LOST_SIZE, SMALL_SHARE * drawn)));

const settledSketch = (drawn: Drawn, given: GivenWithDrawing): SettledSketch => {
    const found = settledInRounds(drawn, given, false);
    return found.settled.isMet && hasLostSize(found) ? settledInRounds(drawn, given, true) : found;
};

export const solvedSketch = (drawn: Drawn, given: GivenWithDrawing = {}): Inputs.Constraints.SketchSolution => {
    const { sketch, flat, rules, settled, misread } = settledSketch(drawn, given);
    const { free, loose, repeated, clashes } = explainRules(rules, settled);
    const uneven = unevenArcs(drawn, flat, settled.values);
    const roundShapesOf = (own: readonly number[]): LostShape[] => inOrder(own.filter(rule => isRoundShape(flat.rules[rule]!)).map(rule => flat.rules[rule]!.at[2]!))
        .flatMap(radius => (uneven.has(radius) ? [{ part: uneven.get(radius)!.part, size: "round shape" as const }] : []));
    const clashing = [
        ...clashes.map(clash => ({ constraints: constraintsOf(flat, clash.rules), lost: [...clash.limits.map(limit => flat.limits[limit - flat.rules.length]!), ...roundShapesOf(clash.rules)] })),
        ...misread.map(constraint => ({ constraints: [constraint], lost: [] })),
    ];
    const conflicts: SketchConflict[] = clashing.filter(({ constraints }) => constraints.length > 0).map(({ constraints, lost }) => ({ constraints: namesOf(drawn, constraints), lost }));
    const misses = new Map([...missesIn(drawn, flat, settled.values, new Set(clashing.flatMap(({ constraints }) => constraints))), ...missesOfMisread(sketch, flat, misread)]);
    const missed = inOrder(misses.keys()).map(constraint => ({ constraint: namesOf(drawn, [constraint])[0]!, by: misses.get(constraint)!.by }));
    const most = mostMissed(misses);
    const lostShapes = new Set(clashing.flatMap(({ lost }) => lost.filter(({ size }) => size === "round shape").map(({ part }) => part)));
    const arc = [...uneven.values()].filter(({ part }) => lostShapes.has(part)).reduce<UnevenArc | undefined>((worst, one) => (worst === undefined || one.miss > worst.miss ? one : worst), undefined);
    const isArcWorse = arc !== undefined && (most === undefined || arc.miss > misses.get(most)!.miss * CLEARLY_MORE);
    const report = {
        sketch,
        solved: settled.isMet,
        free,
        loose: looseIn(drawn, flat, loose),
        repeated: repeatedIn(drawn, flat, repeated, given.asked),
        conflicts: conflicts.map(({ constraints }) => [...constraints]),
        missed,
        measured: measuredSizes(sketch),
    };
    return { ...report, message: solutionMessage(drawn, report, conflicts, isArcWorse ? arc : most === undefined ? undefined : missed[inOrder(misses.keys()).indexOf(most)]) };
};
