import type { RuleSet, SpannedRules, SpanSettings } from "./solve-types";
import { RowSpan } from "./row-span";
import { UNFELT_SLOPE } from "./solve.constants";

export const valuesRead = (rules: RuleSet, members: readonly number[]): number[] => [...new Set(members.flatMap(member => rules.reads(member)))];

export const spanOfRules = (rules: RuleSet, members: readonly number[], values: ArrayLike<number>, { more, apart }: SpanSettings = {}): SpannedRules => {
    const own = valuesRead(rules, members);
    const columns = new Map(own.map((value, column) => [value, column]));
    const width = own.length;
    const count = members.length + (more === undefined ? 0 : more.length / width);
    const rows = new Float64Array(count * width);
    members.forEach((member, at) => {
        const touched: number[] = [];
        let steepness = 0;
        rules.miss(member, values, (value, slope) => {
            const place = at * width + columns.get(value)!;
            touched.push(place);
            rows[place] = rows[place]! + slope;
            steepness += Math.abs(slope);
        });
        for (const place of touched) {
            rows[place] = Math.abs(rows[place]!) > UNFELT_SLOPE * steepness ? rows[place]! : 0;
        }
    });
    if (more !== undefined) {
        rows.set(more, members.length * width);
    }
    return { members, own, columns, span: new RowSpan(rows, count, width, apart) };
};
