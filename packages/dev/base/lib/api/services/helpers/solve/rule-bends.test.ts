import { describe, expect, it } from "vitest";
import type { RuleSet } from "./solve-types";
import { addBends, bentTogether, directionsBent, isBentOnlyDown, openBends } from "./rule-bends";
import { spanOfRules } from "./rule-spans";

const awayFromOrigin: RuleSet = {
    values: 3, rules: 1, limits: 0, reads: () => [1, 2],
    miss: (_, values, takeSlope) => {
        const length = Math.hypot(values[1]!, values[2]!);
        takeSlope?.(1, values[1]! / length);
        takeSlope?.(2, values[2]! / length);
        return 1 - length;
    },
    link: () => undefined,
};
const HERE = [9, 3, 4] as const;

describe("how rules bend", () => {
    it("should be added to a table by how each slope changes, the values left as they were", () => {
        // Arrange
        const values = Float64Array.from(HERE);
        const table = Float64Array.from([1, 0, 0, 0]);

        // Act
        addBends(awayFromOrigin, values, { row: 0, share: 2 }, value => value - 1, 2, table);

        // Assert
        [1 + 2 * 16 / 125, -2 * 12 / 125, -2 * 12 / 125, 2 * 9 / 125].forEach((bend, at) => expect(table[at]).toBeCloseTo(bend, 8));
        expect(Array.from(values)).toStrictEqual([...HERE]);
    });

    it("should be added once for a value that a rule reads twice", () => {
        // Arrange
        const [once, twice] = [new Float64Array(4), new Float64Array(4)];
        const values = Float64Array.from(HERE);

        // Act
        addBends(awayFromOrigin, values, { row: 0, share: 1 }, value => value - 1, 2, once);
        addBends({ ...awayFromOrigin, reads: () => [1, 2, 1] }, values, { row: 0, share: 1 }, value => value - 1, 2, twice);

        // Assert
        expect(twice).toStrictEqual(once);
    });

    it("should leave out the values that have no column", () => {
        // Arrange
        const table = new Float64Array(1);

        // Act
        addBends(awayFromOrigin, Float64Array.from(HERE), { row: 0, share: 1 }, value => (value === 2 ? 0 : undefined), 1, table);

        // Assert
        expect(table[0]).toBeCloseTo(9 / 125, 8);
    });

    it("should be open only across what the rules hold, and only where they are felt", () => {
        // Arrange
        const values = Float64Array.from([0, 5, 0]);
        const spanned = spanOfRules(awayFromOrigin, [0], values);

        // Act
        const [felt, unfelt] = [1e-3, 0.5].map(least => openBends(awayFromOrigin, values, [{ row: 0, share: 1 }], spanned, least));

        // Assert
        expect(Array.from(felt!.felt)).toStrictEqual([0, 0, 0, expect.closeTo(0.2, 8)]);
        expect(Array.from(unfelt!.felt)).toStrictEqual([0, 0, 0, 0]);
        expect(unfelt).toMatchObject({ all: felt!.all, least: 0.5, width: 2 });
    });

    it("should be open the same way seen from either value, where a rule holds a slanted way", () => {
        // Arrange
        const rules: RuleSet = {
            ...awayFromOrigin, rules: 2,
            miss: (rule, values, takeSlope) => {
                if (rule === 0) {
                    return awayFromOrigin.miss(rule, values, takeSlope);
                }
                takeSlope?.(1, 1);
                takeSlope?.(2, 1);
                return -values[1]! - values[2]!;
            },
        };
        const values = Float64Array.from(HERE);

        // Act
        const { felt: bends } = openBends(rules, values, [{ row: 0, share: 1 }], spanOfRules(rules, [1], values), 1e-6);

        // Assert
        [49, -49, -49, 49].forEach((bend, at) => expect(bends[at]).toBeCloseTo(bend / 500, 8));
    });

    it("should give the ways they bend, each once and square to the others, without what is hardly felt", () => {
        // Arrange
        const all = Float64Array.from([3, 4, 0, 0, 3, 4, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 2]);

        // Act
        const directions = directionsBent({ all, felt: new Float64Array(16), least: 0.1, width: 4 });

        // Assert
        [0.6, 0.8, 0, 0, 0, 0, 0, 1].forEach((part, at) => expect(directions[at]).toBeCloseTo(part, 12));
        expect(directions).toHaveLength(8);
    });

    it("should give no way at all where nothing bends", () => {
        // Act
        const directions = directionsBent({ all: new Float64Array(9), felt: new Float64Array(9), least: 0, width: 3 });

        // Assert
        expect(directions).toHaveLength(0);
    });

    it("should be parted into the values that bend together", () => {
        // Act
        const groups = bentTogether(Float64Array.from([0, 0, 3, 0, 0, 0, 0, 0, 3, 0, 1, 0, 0, 0, 0, -2]), 4);

        // Assert
        expect(groups).toStrictEqual([[0, 2], [3]]);
    });

    it.each([
        ["down along every way", [-1, 0, 0, -2], [0, 1], true],
        ["up along one way", [-1, 0, 0, 2], [0, 1], false],
        ["up between two ways that bend down", [-1, 3, 3, -1], [0, 1], false],
        ["flat along one way and down along the other", [-1, 1, 1, -1], [0, 1], true],
        ["down among the values asked about", [5, 0, 0, -2], [1], true],
    ] as const)("should be told apart when they bend %s", (_, bends, rows, isDown) => {
        // Act
        const found = isBentOnlyDown(Float64Array.from(bends), 2, rows);

        // Assert
        expect(found).toBe(isDown);
    });
});
