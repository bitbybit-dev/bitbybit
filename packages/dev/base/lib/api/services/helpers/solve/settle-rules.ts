import type { RuleGroup, RuleSet, SettledRules, SettleSettings } from "./solve-types";
import { radicalInverse } from "../geometry/scalars";
import { closestValues } from "./closest-values";
import { addBends } from "./rule-bends";
import { groupsSharing } from "./rule-groups";
import { spanOfRules, valuesRead } from "./rule-spans";
import { SharedValues } from "./shared-values";
import { ACCEPTED_MISS, BESIDE, CLASH_SHARE, CLEAR_MISS, FARTHEST_COMPROMISE, FIRST_PASSES, HALVED, HELD_SHARE, LINKED_MISS, LOST_SIZE, MOST_HOLDING_ROUNDS, MOST_PASSES, NUDGED_STARTS, PRESSED_SHARE, SMALL_SHARE, WEIGHED_AT_ONCE, WEIGHED_IN_STEPS } from "./solve.constants";

const NUDGE_BASE = 3;
const EVENLY = (): number => 1;

export class RuleSettling {
    readonly values: Float64Array;
    readonly pressed = new Set<number>();
    private readonly from: Float64Array;
    private readonly shared: SharedValues;
    private elsewhere: Float64Array | undefined;

    constructor(private readonly rules: RuleSet, readonly start: Float64Array, private readonly startElsewhere?: () => Float64Array) {
        this.values = start.slice();
        this.from = start.slice();
        this.shared = new SharedValues(rules.values);
    }

    run(): SettledRules {
        const { rules: { rules: count, limits } } = this;
        const everyRule = Array.from({ length: count }, (_, rule) => rule);
        const everyLimit = Array.from({ length: limits }, (_, limit) => count + limit);
        const unmet = new Set<number>();
        const settleTied = (members: readonly number[], isWanted: (member: number) => boolean): void => {
            for (const tied of groupsSharing(members.map(member => this.rules.reads(member)))) {
                const group = tied.map(at => members[at]!);
                if (group.some(isWanted)) {
                    const isMet = this.settle(group.filter(member => member < count), group.filter(member => member >= count));
                    for (const member of group) {
                        unmet[isMet ? "delete" : "add"](member);
                    }
                }
            }
        };
        settleTied(everyRule, () => true);
        const held: number[] = [];
        for (let round = 0; round < MOST_HOLDING_ROUNDS; round++) {
            const stuck = new Set(valuesRead(this.rules, [...unmet]));
            const isGivingWay = (limit: number): boolean => this.isShrunk(limit) && this.rules.reads(limit).some(value => stuck.has(value));
            const lost = everyLimit.filter(limit => !held.includes(limit) && (this.isLost(limit) || isGivingWay(limit)));
            if (lost.length === 0) {
                break;
            }
            held.push(...lost);
            settleTied([...everyRule, ...held], member => lost.includes(member));
        }
        return { values: this.values, isMet: unmet.size === 0 && !everyLimit.some(limit => this.isLost(limit)), pressed: [...this.pressed] };
    }

    settle(rules: readonly number[], limits: readonly number[] = []): boolean {
        const group: RuleGroup = { rules, limits, own: valuesRead(this.rules, [...rules, ...limits]) };
        const hasLimits = limits.length > 0;
        limits.forEach(limit => this.pressed.delete(limit));
        this.beginAt(group, this.start);
        if (this.isSettled(group, HELD_SHARE)) {
            return true;
        }
        if (hasLimits || !this.isContradicted(group)) {
            for (const [turn, share] of NUDGED_STARTS.entries()) {
                this.beginAt(group, this.start, share, turn);
                if (this.isSettled(group, HELD_SHARE)) {
                    return true;
                }
            }
        }
        const elsewhere = this.elsewhere ??= this.startElsewhere?.() ?? this.start;
        if (group.own.some(value => elsewhere[value] !== this.start[value])) {
            this.beginAt(group, elsewhere);
            if (this.isSettled(group, HELD_SHARE)) {
                return true;
            }
        }
        this.beginAt(group, this.start);
        if (hasLimits && this.isSettled(group, SMALL_SHARE)) {
            return true;
        }
        this.shared.forget(group.own);
        this.solve(group, rules, { held: HELD_SHARE, passes: MOST_PASSES, reach: FARTHEST_COMPROMISE });
        const isMet = this.areMet(group);
        limits.filter(limit => !isMet && this.sizeOf(limit, this.values) <= PRESSED_SHARE * HELD_SHARE * this.sizeBefore(limit)).forEach(limit => this.pressed.add(limit));
        return isMet;
    }

    private beginAt({ own }: RuleGroup, at: Float64Array, share = 0, turn = 0): void {
        for (const value of own) {
            this.from[value] = at[value]! + (share === 0 ? 0 : share * (2 * radicalInverse(value + 1 + turn * this.rules.values, NUDGE_BASE) - 1));
        }
    }

    private sizeOf(limit: number, values: Float64Array): number {
        return -this.rules.miss(limit, values);
    }

    private sizeAtFirst(limit: number): number {
        return this.rules.sizeAtFirst?.(limit) ?? this.sizeOf(limit, this.start);
    }

    private isLost(limit: number, values = this.values): boolean {
        return !(this.sizeOf(limit, values) >= Math.min(LOST_SIZE, SMALL_SHARE * this.sizeAtFirst(limit)));
    }

    private sizeBefore(limit: number): number {
        return this.isLost(limit, this.start) ? this.sizeAtFirst(limit) : this.sizeOf(limit, this.start);
    }

    private isShrunk(limit: number): boolean {
        return this.sizeOf(limit, this.values) < HELD_SHARE * this.sizeBefore(limit);
    }

    private areMet({ rules, limits }: RuleGroup): boolean {
        return rules.every(rule => Math.abs(this.rules.miss(rule, this.values)) <= ACCEPTED_MISS) && !limits.some(limit => this.isLost(limit));
    }

    private isContradicted(group: RuleGroup): boolean {
        const misses = group.rules.map(rule => this.rules.miss(rule, this.values));
        const greatest = misses.reduce((most, miss) => Math.max(most, Math.abs(miss)), 0);
        if (!(greatest < CLEAR_MISS)) {
            return false;
        }
        this.beginAt(group, this.values, BESIDE);
        const { span } = spanOfRules(this.rules, group.rules, this.from);
        return span.repeated.some(({ row, shares }) => {
            const parts = [{ row, share: -1 }, ...shares];
            const mixed = parts.map(part => part.share * misses[part.row]! / span.lengths[part.row]!);
            return parts.some(part => Math.abs(misses[part.row]!) > CLASH_SHARE * greatest) && Math.abs(mixed.reduce((sum, miss) => sum + miss, 0)) > HALVED * mixed.reduce((most, miss) => Math.max(most, Math.abs(miss)), 0);
        });
    }

    private isSettled(group: RuleGroup, held: number): boolean {
        return this.isTried(group, held) && this.areMet(group);
    }

    private isTried(group: RuleGroup, held: number): boolean {
        const { rules, shared, from } = this;
        shared.forget(group.own);
        let left = group.rules;
        for (let takesChoices = false, isDone = false; !isDone;) {
            const next: number[] = [];
            for (const rule of left) {
                const link = rules.link(rule, shared, from);
                if (link === undefined || (link !== "settled" && link.isChoice === true && !takesChoices)) {
                    next.push(rule);
                } else if (link !== "settled" && Math.abs(shared.link(link) ?? 0) > LINKED_MISS) {
                    return false;
                }
            }
            isDone = takesChoices && next.length === left.length;
            takesChoices = next.length === left.length;
            left = next;
        }
        this.solve(group, left, { held, passes: FIRST_PASSES, reach: Infinity });
        return true;
    }

    private solve(group: RuleGroup, left: readonly number[], { held, passes, reach }: SettleSettings): void {
        const { rules, values, shared } = this;
        const members = new Map<number, number[]>();
        const weights = new Map<number, number>();
        const weightOf = rules.weightOf ?? EVENLY;
        for (const value of group.own) {
            const root = shared.rootOf(value);
            const own = members.get(root);
            weights.set(root, (weights.get(root) ?? 0) + weightOf(value));
            if (own === undefined) {
                members.set(root, [value]);
            } else {
                own.push(value);
            }
        }
        const middleOf = (root: number, from: Float64Array): number => {
            const weight = weights.get(root)!;
            return members.get(root)!.reduce((sum, value) => sum + (from[value]! - shared.shiftOf(value)) * weightOf(value) / weight, 0);
        };
        const put = (root: number, number: number): void => {
            for (const value of members.get(root)!) {
                values[value] = number + shared.shiftOf(value);
            }
        };
        for (const root of members.keys()) {
            put(root, root === shared.ground ? 0 : middleOf(root, this.from));
        }
        const readers = [...left, ...group.limits];
        const rootsRead = readers.map(member => [...new Set(rules.reads(member).map(value => shared.rootOf(value)).filter(root => root !== shared.ground))]);
        for (const tied of groupsSharing(rootsRead)) {
            const roots = [...new Set(tied.flatMap(at => rootsRead[at]!))].sort((first, second) => first - second);
            const width = roots.length;
            const columns = new Map(roots.map((root, column) => [root, column]));
            const own = tied.map(at => ({ member: readers[at]!, isLimit: at >= left.length }));
            const leasts = own.map(({ member, isLimit }) => (isLimit ? held * this.sizeBefore(member) : 0));
            const wanted = own.filter(({ isLimit }) => !isLimit).length;
            const columnOf = (value: number): number | undefined => columns.get(shared.rootOf(value));
            const spread = (numbers: Float64Array): void => {
                roots.forEach((root, column) => {
                    put(root, numbers[column]!);
                });
            };
            const near = roots.map(root => middleOf(root, this.start));
            const searched = (sharpness: number, begin: ArrayLike<number>): ReturnType<typeof closestValues> => closestValues({
                values: width,
                levels: [wanted],
                limits: own.length - wanted,
                low: Float64Array.from(near, value => value - reach),
                high: Float64Array.from(near, value => value + reach),
                pace: Float64Array.from(roots, root => weights.get(root)! ** (-HALVED * sharpness)),
                measure: (numbers, errors) => {
                    spread(numbers);
                    own.forEach(({ member, isLimit }, row) => {
                        const miss = rules.miss(member, values);
                        errors[row] = isLimit ? -miss - leasts[row]! : miss;
                    });
                },
                slopes: slopes => {
                    slopes.fill(0);
                    own.forEach(({ member, isLimit }, row) => rules.miss(member, values, (value, slope) => {
                        const column = columnOf(value);
                        if (column !== undefined) {
                            slopes[row * width + column] = slopes[row * width + column]! + (isLimit ? -slope : slope);
                        }
                    }));
                },
                bends: (shares, bends) => {
                    own.forEach(({ member, isLimit }, row) => {
                        if (shares[row] !== 0) {
                            addBends(rules, values, { row: member, share: isLimit ? -shares[row]! : shares[row]! }, columnOf, width, bends);
                        }
                    });
                },
            }, begin, { near, passes });
            const [first, ...sharper] = rules.weightOf === undefined ? WEIGHED_AT_ONCE : WEIGHED_IN_STEPS;
            let found = searched(first!, roots.map(root => middleOf(root, this.from)));
            for (const sharpness of sharper) {
                const next = searched(sharpness, found.values);
                found = next.isMet || !found.isMet ? next : found;
            }
            spread(found.values);
        }
    }
}

export const settleRules = (rules: RuleSet, start: ArrayLike<number>, startElsewhere?: () => Float64Array): SettledRules => new RuleSettling(rules, Float64Array.from(start), startElsewhere).run();
