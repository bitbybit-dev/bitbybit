import { describe, expect, it } from "vitest";
import type { RuleSet } from "./solve-types";
import type { Spacing } from "./__test__/points-in-space";
import { ALL_PAIRS, CORNERS, spacings } from "./__test__/points-in-space";
import { RuleSettling, settleRules } from "./settle-rules";

const allMet = (rules: RuleSet, values: Float64Array): boolean => Array.from({ length: rules.rules }, (_, rule) => Math.abs(rules.miss(rule, values)) <= 1e-9).every(Boolean);

describe("rules settled in groups", () => {
    it("should bring four points in space to equal distances", () => {
        // Arrange
        const rules = spacings(4, ALL_PAIRS.map(([first, second]) => [first, second, 1]));

        // Act
        const { values, isMet } = settleRules(rules, CORNERS);

        // Assert
        expect(isMet).toBe(true);
        expect(allMet(rules, values)).toBe(true);
    });

    it("should leave every value alone that no rule reads, and what is met already", () => {
        // Arrange
        const start = [...CORNERS, 7, 8, 9];
        const rules = spacings(5, [[0, 1, Math.hypot(1.1, 0.1)]]);

        // Act
        const { values } = settleRules(rules, start);

        // Assert
        expect(Array.from(values)).toStrictEqual(start);
    });

    it("should settle one group although another cannot be", () => {
        // Arrange
        const rules = spacings(4, [[0, 1, 3], [2, 3, 1], [2, 3, 2]]);

        // Act
        const { values, isMet } = settleRules(rules, CORNERS);

        // Assert
        expect(isMet).toBe(false);
        expect(rules.miss(0, values)).toBeCloseTo(0, 9);
        expect(rules.miss(1, values)).toBeCloseTo(-0.5, 6);
        expect(rules.miss(2, values)).toBeCloseTo(0.5, 6);
    });

    it("should begin somewhere else only when nothing is found from where the values are", () => {
        // Arrange
        const steep: RuleSet = {
            values: 1, rules: 1, limits: 0, reads: () => [0],
            miss: (_, values, takeSlope) => {
                const value = values[0]!;
                takeSlope?.(0, (3 * value * value + 20 * value + 1) / 10);
                return -(value * value + 1) * (value + 10) / 10;
            },
            link: () => undefined,
        };
        let asked = 0;
        const elsewhere = (): Float64Array => {
            asked++;
            return Float64Array.from([-9]);
        };

        // Act
        const [stuck, found] = [settleRules(steep, [1]), settleRules(steep, [1], elsewhere)];
        const askedWhenStuck = asked;
        const near = settleRules(steep, [-11], elsewhere);

        // Assert
        expect(stuck.isMet).toBe(false);
        expect(found.isMet).toBe(true);
        expect(found.values[0]).toBeCloseTo(-10, 8);
        expect(near.isMet).toBe(true);
        expect({ askedWhenStuck, asked }).toStrictEqual({ askedWhenStuck: 1, asked: 1 });
    });

    it("should use what a rule says plainly instead of searching for it", () => {
        // Arrange
        let searches = 0;
        const steps: RuleSet = {
            values: 3, rules: 3, limits: 0,
            reads: rule => (rule === 2 ? [2] : [rule, rule + 1]),
            miss: (rule, values, takeSlope) => {
                searches += takeSlope === undefined ? 0 : 1;
                return rule === 2 ? 5 - values[2]! : 1 - values[rule + 1]! + values[rule]!;
            },
            link: (rule, { ground }) => (rule === 2 ? { first: 2, second: ground, shift: 5 } : { first: rule + 1, second: rule, shift: 1 }),
        };

        // Act
        const { values, isMet } = settleRules(steps, [0, 0, 0]);

        // Assert
        expect(Array.from(values)).toStrictEqual([3, 4, 5]);
        expect({ isMet, searches }).toStrictEqual({ isMet: true, searches: 0 });
    });

    it("should move values the less the more of them hang together, so that all of them together move least", () => {
        // Arrange
        const apart: RuleSet = {
            values: 4, rules: 3, limits: 0,
            reads: rule => (rule === 2 ? [0, 3] : [rule, rule + 1]),
            miss: (rule, values, takeSlope) => {
                const [first, second] = rule === 2 ? [0, 3] : [rule, rule + 1];
                takeSlope?.(second, 1);
                takeSlope?.(first, -1);
                return (rule === 2 ? 4 : 0) - values[second]! + values[first]!;
            },
            link: rule => (rule === 2 ? undefined : { first: rule + 1, second: rule, shift: 0 }),
        };

        // Act
        const { values } = settleRules(apart, [0, 0, 0, 0]);

        // Assert
        [-1, -1, -1, 3].forEach((value, at) => expect(values[at]).toBeCloseTo(value, 9));
    });

    it("should move values the less the more they weigh, one by one and where they hang together", () => {
        // Arrange
        const weights = [1, 3, 1, 1];
        const rules: RuleSet = {
            values: 4, rules: 2, limits: 0,
            reads: rule => (rule === 0 ? [0, 1] : [1, 2]),
            miss: (rule, values, takeSlope) => {
                takeSlope?.(rule, -1);
                takeSlope?.(rule + 1, 1);
                return (rule === 0 ? 8 : 0) - values[rule + 1]! + values[rule]!;
            },
            link: rule => (rule === 0 ? undefined : { first: 2, second: 1, shift: 0 }),
            weightOf: value => weights[value]!,
        };

        // Act
        const { values } = settleRules(rules, [0, 0, 4, 5]);

        // Assert
        [-5.6, 2.4, 2.4, 5].forEach((value, at) => expect(values[at]).toBeCloseTo(value, 9));
    });

    it("should weigh two plain rules that disagree instead of keeping the first", () => {
        // Arrange
        const wanted = [0.2, 0.6];
        const rules: RuleSet = {
            values: 1, rules: 2, limits: 0, reads: () => [0],
            miss: (rule, values, takeSlope) => {
                takeSlope?.(0, 1);
                return wanted[rule]! - values[0]!;
            },
            link: (rule, { ground }) => ({ first: 0, second: ground, shift: wanted[rule]! }),
        };

        // Act
        const { values, isMet } = settleRules(rules, [0]);

        // Assert
        expect(isMet).toBe(false);
        expect(values[0]).toBeCloseTo(0.4, 8);
    });

    it("should find a way from a place where none leads downhill", () => {
        // Arrange
        const levelAtTheTop: RuleSet = {
            values: 1, rules: 1, limits: 0, reads: () => [0],
            miss: (_, values, takeSlope) => {
                takeSlope?.(0, -Math.sin(values[0]!));
                return 0.5 - Math.cos(values[0]!);
            },
            link: () => undefined,
        };

        // Act
        const { values, isMet } = settleRules(levelAtTheTop, [0]);

        // Assert
        expect(isMet).toBe(true);
        expect(Math.abs(values[0]!)).toBeCloseTo(Math.PI / 3, 9);
    });

    it("should take what is certain before what is one of two ways, whatever their order", () => {
        // Arrange
        let searches = 0;
        const rules: RuleSet = {
            values: 2, rules: 2, limits: 0, reads: () => [0, 1],
            miss: (rule, values, takeSlope) => {
                searches += takeSlope === undefined ? 0 : 1;
                const gap = values[1]! - values[0]!;
                return rule === 0 ? 2 - Math.abs(gap) : 2 - gap;
            },
            link: (rule, known, values) => (known.between(1, 0) !== undefined ? "settled" : rule === 1 ? { first: 1, second: 0, shift: 2 } : { first: 1, second: 0, shift: values[1]! < values[0]! ? -2 : 2, isChoice: true }),
        };

        // Act
        const { values, isMet } = settleRules(rules, [1, 0]);

        // Assert
        expect(Array.from(values)).toStrictEqual([-0.5, 1.5]);
        expect({ isMet, searches }).toStrictEqual({ isMet: true, searches: 0 });
    });

    it("should choose anew between two ways each time it settles from another place", () => {
        // Arrange
        const apart: RuleSet = {
            values: 2, rules: 1, limits: 0, reads: () => [0, 1],
            miss: (_, values) => 0.2 - Math.abs(values[0]! - values[1]!),
            link: (_, known, values) => (known.between(0, 1) !== undefined ? "settled" : { first: 0, second: 1, shift: values[0]! < values[1]! ? -0.2 : 0.2, isChoice: true }),
        };
        const settling = new RuleSettling(apart, Float64Array.from([0.3, 0]));

        // Act
        const gaps = [0.3, -0.3].map(gap => {
            settling.start[0] = gap;
            settling.settle([0]);
            return settling.values[0]! - settling.values[1]!;
        });

        // Assert
        expect(gaps[0]).toBeCloseTo(0.2, 12);
        expect(gaps[1]).toBeCloseTo(-0.2, 12);
    });

    it("should take the other of two ways when the one it began with does not lead on, and still stay nearest to where it began", () => {
        // Arrange
        const rules: RuleSet = {
            values: 4, rules: 2, limits: 0, reads: () => [2, 3],
            miss: (rule, values, takeSlope) => {
                const gap = values[2]! - values[3]!;
                const slope = rule === 0 ? Math.sign(gap) : 1;
                takeSlope?.(2, slope);
                takeSlope?.(3, -slope);
                return rule === 0 ? 0.2 - Math.abs(gap) : -0.2 - gap;
            },
            link: (rule, known, values) => (rule === 1 ? undefined : known.between(2, 3) !== undefined ? "settled" : { first: 2, second: 3, shift: values[2]! < values[3]! ? -0.2 : 0.2, isChoice: true }),
        };

        // Act
        const { values, isMet } = settleRules(rules, [7, 7, 0.001, 0]);

        // Assert
        expect(isMet).toBe(true);
        expect(values[2]).toBeCloseTo(-0.0995, 9);
        expect(values[3]).toBeCloseTo(0.1005, 9);
    });

    it("should not let an answer nobody can reach carry values far away", () => {
        // Arrange
        const nearerForEver: RuleSet = {
            values: 1, rules: 1, limits: 0, reads: () => [0],
            miss: (_, values, takeSlope) => {
                takeSlope?.(0, 0.5 * Math.exp(-0.5 * values[0]!));
                return 1 + Math.exp(-0.5 * values[0]!);
            },
            link: () => undefined,
        };

        // Act
        const { values, isMet } = settleRules(nearerForEver, [5]);

        // Assert
        expect(isMet).toBe(false);
        expect(values[0]).toBeCloseTo(7, 6);
    });

    it("should settle what it can beside a rule that gives no number", () => {
        // Arrange
        const spaced = spacings(4, [[0, 1, 3], [2, 3, 1]]);
        const rules: RuleSet = { ...spaced, miss: (rule, ...given) => (rule === 1 ? NaN : spaced.miss(rule, ...given)) };

        // Act
        const { values, isMet } = settleRules(rules, CORNERS);

        // Assert
        expect(isMet).toBe(false);
        expect(rules.miss(0, values)).toBeCloseTo(0, 9);
        expect(Array.from(values.slice(6))).toStrictEqual(CORNERS.slice(6));
    });

    it("should measure a plain contradiction only a few times instead of looking for a way from elsewhere", () => {
        // Arrange
        let measured = 0;
        const all = spacings(4, [...ALL_PAIRS.map(([first, second]): Spacing => [first, second, 1]), [2, 3, 1.05]]);

        // Act
        const { isMet } = settleRules({ ...all, miss: (...given) => {
            measured++;
            return all.miss(...given);
        } }, CORNERS);

        // Assert
        expect(isMet).toBe(false);
        expect(measured).toBeLessThan(600);
    });
});

describe("sizes that must not be lost", () => {
    const sized = (goal: number, parts: readonly number[]): RuleSet => ({
        values: parts.length, rules: 1, limits: 1, reads: member => (member === 0 ? parts.map((_, value) => value) : [0]),
        miss: (member, values, takeSlope) => {
            const own = member === 0 ? parts : [1];
            own.forEach((part, value) => takeSlope?.(value, part));
            return (member === 0 ? goal : 0) - own.reduce((sum, part, value) => sum + part * values[value]!, 0);
        },
        link: () => undefined,
    });

    it("should send the search elsewhere where the nearest answer loses one", () => {
        // Act
        const { values, isMet, pressed } = settleRules(sized(-1, [1, 1]), [0.2, 0]);

        // Assert
        expect({ isMet, pressed }).toStrictEqual({ isMet: true, pressed: [] });
        expect(values[0]).toBeCloseTo(0.01, 9);
        expect(values[1]).toBeCloseTo(-1.01, 9);
    });

    it("should be named when a rule can only hold without one", () => {
        // Act
        const { values, isMet, pressed } = settleRules(sized(-1, [1]), [0.2]);

        // Assert
        expect({ isMet, pressed }).toStrictEqual({ isMet: false, pressed: [1] });
        expect(values[0]).toBeCloseTo(0.01, 9);
    });

    it("should be pressed as far round a curved one as the rules want", () => {
        // Arrange
        let measured = 0;
        const roundOrigin: RuleSet = {
            values: 2, rules: 2, limits: 1, reads: () => [0, 1],
            miss: (member, values, takeSlope) => {
                measured++;
                if (member < 2) {
                    const weight = member === 0 ? 1.2 : 1;
                    takeSlope?.(member, weight);
                    return -weight * values[member]!;
                }
                const length = Math.hypot(values[0]!, values[1]!);
                [0, 1].forEach(value => takeSlope?.(value, values[value]! / length));
                return -length;
            },
            link: () => undefined,
        };

        // Act
        const { values, pressed } = settleRules(roundOrigin, [0.15, 0.12]);

        // Assert
        expect(pressed).toStrictEqual([2]);
        expect(values[0]).toBeCloseTo(0, 7);
        expect(values[1]).toBeCloseTo(0.05 * Math.hypot(0.15, 0.12), 9);
        expect(measured).toBeLessThan(2500);
    });

    it("should be found where only a very small one is left", () => {
        // Arrange
        const center = [1.2, 0.6] as const;
        const [lost, small] = [[-0.4, -0.6], [0.002, -1.002]] as const;
        const middle = [(lost[0] + small[0]) / 2 + center[0], (lost[1] + small[1]) / 2 + center[0]] as const;
        const radius = Math.hypot(lost[0] - middle[0], lost[1] - middle[1]);
        const sum = sized(-1, [1, 1]);
        const rules: RuleSet = {
            ...sum, rules: 2, reads: member => (member === 2 ? [0] : [0, 1]),
            miss: (member, values, takeSlope) => {
                if (member !== 1) {
                    return sum.miss(member / 2, values, takeSlope);
                }
                const way = [values[0]! - middle[0], values[1]! - middle[1]];
                const length = Math.hypot(...way);
                way.forEach((part, value) => takeSlope?.(value, part / length));
                return radius - length;
            },
        };

        // Act
        const { values, isMet, pressed } = settleRules(rules, [0.2, 0]);

        // Assert
        expect({ isMet, pressed }).toStrictEqual({ isMet: true, pressed: [] });
        expect(values[0]).toBeCloseTo(0.002, 8);
        expect(values[1]).toBeCloseTo(-1.002, 8);
    });

    it("should be measured by the size they had at first when the values begin where it is lost", () => {
        // Arrange
        const alone: RuleSet = {
            values: 1, rules: 0, limits: 1, reads: () => [0],
            miss: (_, values, takeSlope) => {
                takeSlope?.(0, -1);
                return -values[0]!;
            },
            link: () => undefined,
        };

        // Act
        const [asItBegins, asAtFirst] = [settleRules(alone, [1e-7]), settleRules({ ...alone, sizeAtFirst: () => 0.2 }, [1e-7])];

        // Assert
        expect(asItBegins).toMatchObject({ isMet: true, values: Float64Array.from([1e-7]) });
        expect(asAtFirst.isMet).toBe(true);
        expect(asAtFirst.values[0]).toBeGreaterThan(0.2 * 1e-2);
    });

    it("should be allowed to become as small as the rules say", () => {
        // Act
        const { values, isMet, pressed } = settleRules(sized(0.0004, [1]), [1]);

        // Assert
        expect({ isMet, pressed }).toStrictEqual({ isMet: true, pressed: [] });
        expect(values[0]).toBeCloseTo(0.0004, 9);
    });
});
