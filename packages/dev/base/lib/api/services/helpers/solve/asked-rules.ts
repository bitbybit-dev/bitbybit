import { counted, InputError, isFiniteNumber } from "../../../kernel-calls";
import type { AskedRules, RuleBlock, ValueProblem, ValueRule, ValueRuleSlopes } from "./solve-types";
import { SLOPE_HAIR } from "./solve.constants";

const listOf = (given: unknown, length: number, name: string, noun: string): readonly unknown[] => {
    if (!Array.isArray(given) || given.length !== length) {
        throw new InputError(`\`${name}\` gave ${Array.isArray(given) ? counted(given.length, noun) : "no list"} where it has to give ${counted(length, noun)}.`, name);
    }
    return given;
};

const readRow = (given: unknown, into: Float64Array, at: number, length: number, sign: number, unusable: number, name: string): void => {
    listOf(given, length, name, "number").forEach((value, index) => {
        into[at + index] = isFiniteNumber(value) ? sign * value : unusable;
    });
};

const refuseUnusable = (rows: readonly unknown[], name: string): void => {
    const slopes = rows.flat();
    const faulty = slopes.findIndex(slope => !isFiniteNumber(slope));
    if (faulty !== -1) {
        throw new InputError(`\`${name}\` has to give finite numbers; at the start it gave ${String(slopes[faulty])}.`, name);
    }
};

const steepnessBetween = (above: number, below: number, run: number): number | undefined => {
    const steepness = run > 0 ? (above - below) / run : 0;
    return isFiniteNumber(steepness) ? steepness : undefined;
};

const measuredSlopes = (rule: ValueRule, { least, most, paces }: AskedRules, rows: number, name: string): ValueRuleSlopes => values => {
    const missesAt = (at: number, moved: number): number[] =>
        listOf(rule(values.map((own, index) => (index === at ? moved : own))), rows, name, "number") as number[];
    const columns = values.map((value, at) => {
        const step = SLOPE_HAIR * paces[at]!;
        const [more, less] = [Math.min(value + step, most[at]!), Math.max(value - step, least[at]!)];
        const [above, below] = [missesAt(at, more), missesAt(at, less)];
        let here: number[] | undefined;
        return above.map((miss, row) => {
            const steepness = steepnessBetween(miss, below[row]!, more - less);
            if (steepness !== undefined) {
                return steepness;
            }
            here ??= missesAt(at, value);
            return steepnessBetween(miss, here[row]!, more - value) ?? steepnessBetween(here[row]!, below[row]!, value - less) ?? 0;
        });
    });
    return Array.from({ length: rows }, (_, row) => columns.map(column => column[row]!));
};

const rowsAtStart = (rule: ValueRule, values: number[], name: string): number => {
    const rows: unknown = rule(values);
    if (!Array.isArray(rows) || !rows.every(isFiniteNumber)) {
        throw new InputError(`\`${name}\` has to give a list of finite numbers; at the start it gave ${JSON.stringify(rows)}.`, name);
    }
    return rows.length;
};

const levelEnds = (levels: readonly number[] | undefined, rules: number): number[] => {
    if (levels === undefined) {
        return [rules];
    }
    let end = 0;
    const ends = levels.map(level => (end += level));
    if (end !== rules) {
        throw new InputError(`\`levels\` adds up to ${counted(end, "rule")} where \`misses\` gives ${rules}.`, "levels");
    }
    return ends;
};

export const askedProblem = (asked: AskedRules): ValueProblem => {
    const { start, misses, slopes, limits, limitSlopes, least, most, paces } = asked;
    const width = start.length;
    const first = start.map((value, at) => Math.min(most[at]!, Math.max(least[at]!, value)));
    const rules = rowsAtStart(misses, first, "misses");
    const blocks: RuleBlock[] = [{ name: "misses", rows: rules, at: 0, sign: -1, rule: misses, slopes: slopes ?? measuredSlopes(misses, asked, rules, "misses") }];
    if (limits !== undefined) {
        const rows = rowsAtStart(limits, first, "limits");
        blocks.push({ name: "limits", rows, at: rules, sign: 1, rule: limits, slopes: limitSlopes ?? measuredSlopes(limits, asked, rows, "limits") });
    }
    let now = first;
    let isAtStart = true;
    return {
        values: width, levels: levelEnds(asked.levels, rules), limits: blocks[1]?.rows ?? 0,
        low: Float64Array.from(least), high: Float64Array.from(most), pace: Float64Array.from(paces),
        measure: (values, errors) => {
            now = Array.from(values);
            for (const { name, rows, at, sign, rule } of blocks) {
                readRow(rule(now), errors, at, rows, sign, -Infinity, name);
            }
        },
        slopes: into => {
            for (const { name, rows, at, sign, slopes: slopesOf } of blocks) {
                const slopeName = name === "misses" ? "slopes" : "limitSlopes";
                const given = listOf(slopesOf(now), rows, slopeName, "row");
                given.forEach((row, index) => {
                    readRow(row, into, (at + index) * width, width, -sign, 0, slopeName);
                });
                if (isAtStart) {
                    refuseUnusable(given, slopeName);
                }
            }
            isAtStart = false;
        },
    };
};
