import { describe, expect, it } from "vitest";
import type { RuleSet } from "./solve-types";
import { spanOfRules, valuesRead } from "./rule-spans";

const sloped = (all: readonly (readonly (readonly [number, number])[])[]): RuleSet => ({
    values: 9, rules: all.length, limits: 0,
    reads: rule => all[rule]!.map(([value]) => value),
    miss: (rule, _, takeSlope) => {
        all[rule]!.forEach(([value, slope]) => takeSlope?.(value, slope));
        return 0;
    },
    link: () => undefined,
});
const NOWHERE = new Float64Array(9);

describe("the slopes of rules as rows", () => {
    it("should have a column for each value the rules read, in the order they read them", () => {
        // Arrange
        const rules = sloped([[[7, 1]], [[2, 1], [7, 1]], [[4, 1]]]);

        // Act
        const [read, { own, columns, members }] = [valuesRead(rules, [1, 0]), spanOfRules(rules, [1, 0], NOWHERE)];

        // Assert
        expect(read).toStrictEqual([2, 7]);
        expect(own).toStrictEqual([2, 7]);
        expect([...columns]).toStrictEqual([[2, 0], [7, 1]]);
        expect(members).toStrictEqual([1, 0]);
    });

    it("should add up what one rule says about one value in several parts, and take what only rounding leaves for nothing", () => {
        // Arrange
        const rules = sloped([[[0, 0.1], [0, 0.2], [0, -0.3]], [[0, 1], [0, 2]]]);

        // Act
        const { span } = spanOfRules(rules, [0, 1], NOWHERE);

        // Assert
        expect(Array.from(span.lengths)).toStrictEqual([0, 3]);
        expect(span.independent).toStrictEqual([1]);
    });

    it("should take a rule without a number for one that says nothing", () => {
        // Arrange
        const rules = sloped([[[0, NaN], [1, 1]], [[1, 1]]]);

        // Act
        const { span } = spanOfRules(rules, [0, 1], NOWHERE);

        // Assert
        expect(span.independent).toStrictEqual([1]);
        expect(span.repeated).toStrictEqual([{ row: 0, shares: [] }]);
    });

    it("should take further rows after those of the rules", () => {
        // Arrange
        const rules = sloped([[[0, 1], [1, 0]]]);

        // Act
        const { span } = spanOfRules(rules, [0], NOWHERE, { more: Float64Array.from([2, 0, 0, 5]) });

        // Assert
        expect(span.independent).toStrictEqual([0, 2]);
        expect(span.repeated.map(({ row }) => row)).toStrictEqual([1]);
    });
});
