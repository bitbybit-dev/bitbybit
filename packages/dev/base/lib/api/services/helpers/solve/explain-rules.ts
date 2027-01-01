import type { RepeatedRow, RepeatedRule, RowShare, RuleClash, RuleReport, RuleSet, SettledRules, SpannedRules } from "./solve-types";
import { rowsProduct } from "./dense-rows";
import type { RowSpan } from "./row-span";
import { bentTogether, directionsBent, isBentOnlyDown, openBends } from "./rule-bends";
import { groupsSharing } from "./rule-groups";
import { spanOfRules } from "./rule-spans";
import { RuleSettling } from "./settle-rules";
import { ACCEPTED_MISS, CLASH_BEND, CLASH_SHARE, FELT_BEND, FELT_SHARE, LOOSE_SHARE, PROBING_DIRECTIONS, PROBING_MOVES, PROBING_ROUNDS, TIED_SHARE } from "./solve.constants";

const DRAW_FACTOR = 1664525;
const DRAW_STEP = 1013904223;
const DRAWN_BITS = 32;
const DRAWN_NUMBERS = 2 ** DRAWN_BITS;

const freeMovesOf = (span: RowSpan, width: number): Float64Array[] => {
    let state = width;
    const drawn = (): number => {
        state = (Math.imul(state, DRAW_FACTOR) + DRAW_STEP) >>> 0;
        return 2 * state / DRAWN_NUMBERS - 1;
    };
    return Array.from({ length: PROBING_DIRECTIONS }, () => {
        const { left } = span.split(Float64Array.from({ length: width }, drawn));
        const longest = left.reduce((most, part) => Math.max(most, Math.abs(part)), 0);
        return left.map(part => part / longest);
    });
};

class RuleExplaining {
    private readonly loose: boolean[];
    private readonly repeated: RepeatedRule[] = [];
    private readonly clashes: RuleClash[] = [];
    private readonly probe: RuleSettling;
    private free: number;

    constructor(private readonly rules: RuleSet, private readonly values: Float64Array, private readonly pressed: readonly number[]) {
        this.free = rules.values;
        this.loose = Array.from({ length: rules.values }, () => true);
        this.probe = new RuleSettling(rules, values.slice());
    }

    run(): RuleReport {
        const { rules, pressed, loose, repeated, clashes } = this;
        const members = [...Array.from({ length: rules.rules }, (_, rule) => rule), ...pressed];
        for (const tied of groupsSharing(members.map(member => rules.reads(member)))) {
            this.explain(tied.map(at => members[at]!));
        }
        return { free: this.free, loose, repeated, clashes };
    }

    private explain(group: readonly number[]): void {
        const misses = new Map(group.map(member => [member, this.isLimit(member) ? 0 : Math.abs(this.rules.miss(member, this.values))]));
        if (group.every(member => misses.get(member)! <= ACCEPTED_MISS)) {
            this.explainMet(group);
        } else {
            this.explainUnmet(group, misses);
        }
    }

    private explainMet(group: readonly number[]): void {
        const { rules, probe } = this;
        let values = this.values;
        let spanned = spanOfRules(rules, group, values);
        for (let round = 0, isGeneral = false; round < PROBING_ROUNDS && !isGeneral; round++) {
            const told = spanned.span.independent.length;
            if (spanned.span.repeated.length === 0 || told === spanned.own.length || !this.isProbed(spanned)) {
                break;
            }
            values = probe.values;
            spanned = spanOfRules(rules, group, values);
            isGeneral = spanned.span.independent.length >= told;
        }
        this.leaveOpen(spanned);
        this.nameRepeated(spanned, values, spanned.span.repeated);
    }

    private explainUnmet(group: readonly number[], misses: ReadonlyMap<number, number>): void {
        const { rules, values } = this;
        const greatest = [...misses.values()].reduce((most, miss) => (Number.isFinite(miss) ? Math.max(most, miss) : most), 0);
        const isMeasured = (member: number): boolean => Number.isFinite(misses.get(member)!);
        const missed = group.filter(member => isMeasured(member) && (this.isLimit(member) || misses.get(member)! > TIED_SHARE * greatest));
        const spanned = spanOfRules(rules, group, values);
        this.clashes.push(...group.filter(member => !isMeasured(member)).map(member => ({ rules: [member], limits: [] })));
        const mixed = groupsSharing(missed.map(member => rules.reads(member))).flatMap(tied => {
            const own = tied.map(at => missed[at]!);
            const most = own.reduce((worst, member) => Math.max(worst, misses.get(member)!), 0);
            return most > CLASH_SHARE * greatest ? [this.mixOf(own.filter(member => this.isLimit(member) || misses.get(member)! > CLASH_SHARE * most))] : [];
        });
        for (const mix of mixed) {
            const named = [...new Set([...mix.map(({ row }) => row), ...this.heldBy(spanned, values, mix, true)])].sort((first, second) => first - second);
            this.clashes.push({ rules: named.filter(member => !this.isLimit(member)), limits: named.filter(member => this.isLimit(member)) });
        }
        this.leaveOpen(spanOfRules(rules, group, values, { more: directionsBent(openBends(rules, values, mixed.flat(), spanned, CLASH_BEND)) }));
        const isMet = (row: number): boolean => !this.isLimit(group[row]!) && misses.get(group[row]!)! <= ACCEPTED_MISS;
        this.nameRepeated(spanned, values, spanned.span.repeated.filter(({ row, shares }) => isMet(row) && shares.every(share => isMet(share.row))));
    }

    private isLimit(member: number): boolean {
        return member >= this.rules.rules;
    }

    private leaveOpen({ own, span }: SpannedRules): void {
        const free = own.length - span.independent.length;
        const moves = free === 0 ? [] : freeMovesOf(span, own.length);
        own.forEach((value, column) => {
            this.loose[value] = moves.some(move => Math.abs(move[column]!) > LOOSE_SHARE);
        });
        this.free += free - own.length;
    }

    private isProbed({ members, own, span }: SpannedRules): boolean {
        const { rules, values, probe } = this;
        const independent = span.independent.map(row => members[row]!);
        const groups = groupsSharing(independent.map(rule => rules.reads(rule))).map(tied => tied.map(at => independent[at]!));
        const [move] = freeMovesOf(span, own.length);
        const isFound = PROBING_MOVES.some(share => {
            own.forEach((value, column) => {
                probe.start[value] = values[value]! + share * move![column]!;
                probe.values[value] = probe.start[value]!;
            });
            return groups.every(group => probe.settle(group));
        });
        for (const value of own) {
            probe.start[value] = values[value]!;
        }
        return isFound;
    }

    private nameRepeated(spanned: SpannedRules, values: Float64Array, repeated: readonly RepeatedRow[]): void {
        const { members, span: { lengths } } = spanned;
        for (const { row, shares } of repeated) {
            const by = shares.map(share => members[share.row]!);
            const mix = shares.length === 0 ? [] : [{ row, share: -1 }, ...shares].map(part => ({ row: members[part.row]!, share: part.share / lengths[part.row]! }));
            const held = this.heldBy(spanned, values, mix, false).filter(member => member !== members[row] && !this.isLimit(member));
            this.repeated.push({ rule: members[row]!, by: [...new Set([...by, ...held])].sort((first, second) => first - second) });
        }
    }

    private mixOf(clashing: readonly number[]): RowShare[] {
        const { rules, values } = this;
        const mix = clashing.filter(member => !this.isLimit(member)).map(rule => ({ row: rule, share: rules.miss(rule, values) }));
        const limits = clashing.filter(member => this.isLimit(member));
        if (limits.length === 0 || mix.length === 0) {
            return mix;
        }
        const { columns, own, span } = spanOfRules(rules, limits, values);
        const pull = new Float64Array(own.length);
        for (const { row, share } of mix) {
            rules.miss(row, values, (value, slope) => {
                const column = columns.get(value);
                if (column !== undefined) {
                    pull[column] = pull[column]! - share * slope;
                }
            });
        }
        const pressing = span.split(pull).shares.filter(({ share }) => Math.abs(share) > CLASH_SHARE * Math.sqrt(rowsProduct(pull, 0, pull, 0, own.length)));
        return [...mix, ...pressing.map(({ row, share }) => ({ row: limits[row]!, share: share / span.lengths[row]! }))];
    }

    private heldBy(group: SpannedRules, values: Float64Array, mix: readonly RowShare[], isStuck: boolean): number[] {
        const named = spanOfRules(this.rules, mix.map(({ row }) => row), values, isStuck ? { apart: CLASH_BEND } : {});
        const { felt: bends, width } = openBends(this.rules, values, mix, named, isStuck ? CLASH_BEND : FELT_BEND);
        const held = new Set<number>();
        for (const block of bentTogether(bends, width).filter(rows => !isStuck || !isBentOnlyDown(bends, width, rows))) {
            for (const row of block) {
                const direction = new Float64Array(group.own.length);
                named.own.forEach((value, column) => {
                    direction[group.columns.get(value)!] = bends[row * width + column]!;
                });
                const least = FELT_SHARE * Math.sqrt(rowsProduct(direction, 0, direction, 0, direction.length));
                group.span.split(direction).shares.filter(({ share }) => Math.abs(share) > least).forEach(share => held.add(group.members[share.row]!));
            }
        }
        return [...held];
    }
}

export const explainRules = (rules: RuleSet, { values, pressed }: SettledRules): RuleReport => new RuleExplaining(rules, values.slice(), pressed).run();
