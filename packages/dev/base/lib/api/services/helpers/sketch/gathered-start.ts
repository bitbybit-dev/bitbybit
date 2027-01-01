import type * as Inputs from "../../../inputs";
import type { FlatSketch, SketchRule, WayAcross } from "./sketch-types";
import { groupsSharing } from "../solve/rule-groups";
import { lengthAsked, roomOf } from "./flat-sketch";
import { valuesOfRule } from "./rule-kinds";
import { MUCH_LARGER } from "./sketch.constants";

type Drawn = Inputs.Constraints.ConstrainedSketch;

const sizeAsked = ({ constraints = [] }: Drawn, at: number): number => {
    const constraint = constraints[at];
    return constraint === undefined ? 0 : lengthAsked(constraint) ?? 0;
};

const acrossOf = (values: readonly number[], rules: readonly SketchRule[], start: Float64Array): WayAcross => {
    const own = new Set(values);
    const held = rules.flatMap(({ kind, at: [value, other], amounts: [place] }) => (kind === "difference" && other! < 0 && own.has(value!) ? [{ value: value!, place: place! }] : []));
    const [middle, size] = roomOf(values.map(value => start[value]!));
    const [wantedMiddle, wantedSize] = roomOf(held.map(({ place }) => place));
    return held.length === 0 ? { values, size, asked: 0, from: middle, to: middle } : { values, size, asked: wantedSize, from: roomOf(held.map(({ value }) => start[value]!))[0], to: wantedMiddle };
};

export const gatheredStart = (drawn: Drawn, { start, rules, points, unit }: FlatSketch): Float64Array => {
    const gathered = start.slice();
    const firstRadius = 2 * points.size;
    for (const tied of groupsSharing(rules.map(valuesOfRule))) {
        const own = tied.map(at => rules[at]!);
        const values = [...new Set(own.flatMap(valuesOfRule))];
        const radii = values.filter(value => value >= firstRadius);
        const ways = [0, 1].map(way => acrossOf(values.filter(value => value < firstRadius && value % 2 === way), own, start));
        const asked = [...own.map(({ constraint }) => sizeAsked(drawn, constraint) / unit), ...ways.map(way => way.asked)].reduce((most, size) => Math.max(most, size), 0);
        const size = [...ways.map(way => way.size), ...radii.map(radius => 2 * start[radius]!)].reduce((most, one) => Math.max(most, one), 0);
        if (asked > 0 && asked * MUCH_LARGER < size) {
            for (const { values: moved, from, to } of [...ways, { values: radii, from: 0, to: 0 }]) {
                for (const value of moved) {
                    gathered[value] = to + (start[value]! - from) * asked / size;
                }
            }
        }
    }
    return gathered;
};
