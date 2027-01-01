import { describe, expect, it } from "vitest";
import type { Spacing } from "./__test__/points-in-space";
import { ALL_PAIRS, CORNERS, spacings } from "./__test__/points-in-space";
import { explainRules } from "./explain-rules";
import { settleRules } from "./settle-rules";
import type { RuleReport, RuleSet } from "./solve-types";

const explained = (points: number, spaced: readonly Spacing[], start: readonly number[] = CORNERS): RuleReport => {
    const rules = spacings(points, spaced);
    return explainRules(rules, settleRules(rules, start));
};
const equal = ALL_PAIRS.map(([first, second]): Spacing => [first, second, 1]);

describe("what rules leave open", () => {
    it("should count the ways a stiff body moves in space", () => {
        // Act
        const { free, loose, repeated, clashes } = explained(4, equal);

        // Assert
        expect({ free, repeated, clashes }).toStrictEqual({ free: 6, repeated: [], clashes: [] });
        expect(loose).toStrictEqual(CORNERS.map(() => true));
    });

    it("should count one way more for each distance left out, and three for a point nothing is said about", () => {
        // Act
        const counts = [explained(4, equal.slice(1)).free, explained(4, equal.slice(2)).free, explained(5, equal, [...CORNERS, 9, 9, 9]).free];

        // Assert
        expect(counts).toStrictEqual([7, 8, 9]);
    });

    it("should name a distance that follows from others, with those", () => {
        // Arrange
        const fifth = [0.5, 0.5, -0.9];
        const start = [...CORNERS, ...fifth];
        const toFifth = [0, 1, 2, 3].map((point): Spacing => [point, 4, Math.hypot(...fifth.map((part, axis) => part - CORNERS[3 * point + axis]!))]);
        const asDrawn = ALL_PAIRS.map(([first, second]): Spacing => [first, second, Math.hypot(...[0, 1, 2].map(axis => CORNERS[3 * first + axis]! - CORNERS[3 * second + axis]!))]);

        // Act
        const { free, repeated } = explained(5, [...asDrawn, ...toFifth], start);

        // Assert
        expect(free).toBe(6);
        expect(repeated).toStrictEqual([{ rule: 9, by: [0, 1, 2, 3, 4, 5, 6, 7, 8] }]);
    });

    it("should name the distances that contradict each other, and only those", () => {
        // Act
        const { clashes, repeated } = explained(5, [...equal, [2, 4, 1], [2, 4, 1.4]], [...CORNERS, 1.3, 1.2, 0.3]);

        // Assert
        expect(clashes).toStrictEqual([{ rules: [6, 7], limits: [] }]);
        expect(repeated).toStrictEqual([]);
    });

    it("should not take points stretched to the full length of a chain for a rule too many", () => {
        // Arrange
        const straight: readonly Spacing[] = [[0, 1, 1], [1, 2, 1], [0, 2, 2]];

        // Act
        const { free, repeated } = explained(3, straight, [0, 0, 0, 1, 0, 0, 2, 0, 0]);

        // Assert
        expect(repeated).toStrictEqual([]);
        expect(free).toBe(6);
    });

    it("should name a rule that is given twice", () => {
        // Act
        const { free, repeated } = explained(4, [...equal, [3, 1, 1]]);

        // Assert
        expect(free).toBe(6);
        expect(repeated).toStrictEqual([{ rule: 6, by: [4] }]);
    });

    it("should name a rule that gives no number as one that cannot hold", () => {
        // Arrange
        const spaced = spacings(6, [...equal, [4, 5, 1]]);
        const rules: RuleSet = { ...spaced, miss: (rule, ...given) => (rule === 6 ? NaN : spaced.miss(rule, ...given)) };

        // Act
        const { clashes, repeated } = explainRules(rules, settleRules(rules, [...CORNERS, 3, 3, 3, 5, 5, 5]));

        // Assert
        expect(clashes).toStrictEqual([{ rules: [6], limits: [] }]);
        expect(repeated).toStrictEqual([]);
    });
});

describe("what plain sums leave open", () => {
    interface Sum {
        readonly parts: readonly number[];
        readonly goal: number;
    }

    const sums = (all: readonly Sum[], limits = 0): RuleSet => ({
        values: all[0]!.parts.length, rules: all.length - limits, limits,
        reads: member => all[member]!.parts.flatMap((part, value) => (part === 0 ? [] : [value])),
        miss: (member, values, takeSlope) => {
            const { parts, goal } = all[member]!;
            parts.forEach((part, value) => part !== 0 && takeSlope?.(value, part));
            return goal - parts.reduce((sum, part, value) => sum + part * values[value]!, 0);
        },
        link: () => undefined,
    });
    const reportOn = (rules: RuleSet, start: readonly number[]): RuleReport => explainRules(rules, settleRules(rules, start));

    it("should tell which values still move, however little one moves beside another", () => {
        // Act
        const { free, loose } = reportOn(sums([{ parts: [3, -1, 0], goal: 0 }, { parts: [0, 0, 1], goal: 4 }]), [1, 1, 1]);
        const steep = reportOn(sums([{ parts: [1000, -1, 0], goal: 0 }, { parts: [0, 0, 1], goal: 4 }]), [1, 1, 1]);

        // Assert
        expect({ free, loose }).toStrictEqual({ free: 1, loose: [true, true, false] });
        expect(steep).toMatchObject({ free: 1, loose: [true, true, false] });
    });

    it("should name a small contradiction beside a large one that hangs together with it", () => {
        // Arrange
        const rules = sums([{ parts: [1, 0, 0], goal: 0 }, { parts: [1, 0, 0], goal: 2 }, { parts: [0, 1, 0], goal: 0 }, { parts: [0, 1, 0], goal: 0.01 }, { parts: [1, 1, -1], goal: 0 }]);

        // Act
        const { clashes, free } = reportOn(rules, [0, 0, 0]);

        // Assert
        expect(clashes).toStrictEqual([{ rules: [0, 1], limits: [] }, { rules: [2, 3], limits: [] }]);
        expect(free).toBe(0);
    });

    it("should name what repeats beside a contradiction, but not a repeat of what is missed", () => {
        // Arrange
        const rules = sums([
            { parts: [1, 0, 0], goal: 0 }, { parts: [1, 0, 0], goal: 1 }, { parts: [1, 0, 0], goal: 1 },
            { parts: [0, 1, 0], goal: 1 }, { parts: [0, 1, 0], goal: 1 }, { parts: [1, 1, -1], goal: 0 },
        ]);

        // Act
        const { clashes, repeated, free } = reportOn(rules, [0, 0, 0]);

        // Assert
        expect(clashes).toStrictEqual([{ rules: [0, 1, 2], limits: [] }]);
        expect(repeated).toStrictEqual([{ rule: 4, by: [3] }]);
        expect(free).toBe(0);
    });

    it("should name the size that a rule can only hold without", () => {
        // Arrange
        const rules = sums([{ parts: [1, 0], goal: -1 }, { parts: [0, 1], goal: 3 }, { parts: [1, 0], goal: 0 }, { parts: [0, 1], goal: 0 }], 2);

        // Act
        const { clashes, repeated } = reportOn(rules, [0.5, 0.5]);

        // Assert
        expect(clashes).toStrictEqual([{ rules: [0], limits: [2] }]);
        expect(repeated).toStrictEqual([]);
    });
});
