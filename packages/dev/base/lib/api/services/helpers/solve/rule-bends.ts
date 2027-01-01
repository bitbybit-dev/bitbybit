import type { OpenBends, RowShare, RuleSet, SpannedRules } from "./solve-types";
import { addRow, factorInPlace, filledColumns, rowsProduct } from "./dense-rows";
import { groupsSharing } from "./rule-groups";
import { FELT_BEND, SLOPE_HAIR } from "./solve.constants";

export const addBends = (rules: RuleSet, values: Float64Array, { row: member, share }: RowShare, columnOf: (value: number) => number | undefined, width: number, bends: Float64Array): void => {
    for (const value of new Set(rules.reads(member))) {
        const column = columnOf(value);
        if (column === undefined) {
            continue;
        }
        const here = values[value]!;
        for (const side of [1, -1]) {
            values[value] = here + side * SLOPE_HAIR;
            rules.miss(member, values, (other, slope) => {
                const otherColumn = columnOf(other);
                if (otherColumn !== undefined) {
                    const place = column * width + otherColumn;
                    bends[place] = bends[place]! + share * side * slope / (2 * SLOPE_HAIR);
                }
            });
        }
        values[value] = here;
    }
};

const turnedOver = (table: Float64Array, width: number): Float64Array => table.map((_, at) => table[(at % width) * width + Math.floor(at / width)]!);

export const openBends = (rules: RuleSet, values: Float64Array, mix: readonly RowShare[], { own, columns, span }: SpannedRules, felt: number): OpenBends => {
    const width = own.length;
    const bends = new Float64Array(width * width);
    for (const part of mix) {
        addBends(rules, values, part, value => columns.get(value), width, bends);
    }
    const least = felt * mix.reduce((most, { share }) => Math.max(most, Math.abs(share)), 0);
    const leaveOpen = (table: Float64Array): Float64Array => {
        for (let row = 0; row < width; row++) {
            const part = table.subarray(row * width, (row + 1) * width);
            if (part.some(bend => bend !== 0)) {
                part.set(span.split(part).left);
            }
        }
        return turnedOver(table, width);
    };
    const all = leaveOpen(leaveOpen(bends));
    return { all, felt: all.map(bend => (Math.abs(bend) > least ? bend : 0)), least, width };
};

export const directionsBent = ({ all, least, width }: OpenBends): Float64Array => {
    const left = all.slice();
    const directions: Float64Array[] = [];
    const lengthOf = (row: number): number => Math.sqrt(rowsProduct(left, row, left, row, width));
    while (directions.length < width) {
        const [longest, length] = Array.from({ length: width }, (_, row) => [row, lengthOf(row)] as const).reduce((most, one) => (one[1] > most[1] ? one : most));
        if (length <= least) {
            break;
        }
        const direction = left.slice(longest * width, (longest + 1) * width).map(part => part / length);
        for (let row = 0; row < width; row++) {
            addRow(left, row, direction, 0, -rowsProduct(left, row, direction, 0, width), width);
        }
        directions.push(direction);
    }
    return Float64Array.from(directions.flatMap(direction => Array.from(direction)));
};

export const bentTogether = (bends: Float64Array, width: number): number[][] => {
    const filled = new Int32Array(width);
    return groupsSharing(Array.from({ length: width }, (_, row) => Array.from(filled.subarray(0, filledColumns(bends, row, width, filled)))));
};

export const isBentOnlyDown = (bends: Float64Array, width: number, rows: readonly number[]): boolean => {
    const slack = rows.reduce((most, row) => Math.max(most, Math.abs(bends[row * width + row]!)), 0) * FELT_BEND;
    return factorInPlace(Float64Array.from({ length: rows.length * rows.length }, (_, at) => {
        const [row, column] = [Math.floor(at / rows.length), at % rows.length];
        return (row === column ? slack : 0) - bends[rows[row]! * width + rows[column]!]!;
    }), rows.length);
};
