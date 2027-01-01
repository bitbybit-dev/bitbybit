import { describe, expect, it } from "vitest";
import type { SketchRule } from "./sketch-types";
import { ruleMiss, shorterOfTurn, valuesOfRule } from "./rule-kinds";
import { ruleLink } from "./rule-links";
import { SharedValues } from "../solve/shared-values";

const VALUES = [0.1, 0.2, 0.9, 0.35, 0.4, 0.8, -0.3, 0.6, 0.25, 0.15];
const RULES: readonly SketchRule[] = ([
    { kind: "difference", at: [2, 0], amounts: [0.5] },
    { kind: "difference", at: [3, -1], amounts: [0.5] },
    { kind: "distance", at: [0, 2, -1, -1], amounts: [0, 0, 0.7] },
    { kind: "distance", at: [0, 4, 8, 9], amounts: [1, -1, 0] },
    { kind: "equalLengths", at: [0, 2, 4, 6], amounts: [] },
    { kind: "side", at: [4, 0, 2, -1], amounts: [0, 0.3] },
    { kind: "side", at: [6, 0, 2, 8], amounts: [-1, 0] },
    { kind: "turn", at: [0, 2, 4, 6], amounts: [Math.PI / 2, Math.PI] },
    { kind: "turn", at: [0, 2, 0, 6], amounts: [1, 2 * Math.PI] },
    { kind: "middle", at: [4, 0, 2], amounts: [] },
    { kind: "midwayOnLine", at: [4, 6, 0, 2], amounts: [] },
    { kind: "squareToLine", at: [4, 6, 0, 2], amounts: [] },
    { kind: "side", at: [4, 0, 2, -1], amounts: [0, 0.3, 1] },
    { kind: "side", at: [4, 0, 2, -1], amounts: [0, 0.3, -1] },
    { kind: "side", at: [6, 0, 2, 8], amounts: [1, 0, -1] },
    { kind: "distance", at: [0, 4, 8, 9], amounts: [1, -1, 0, 1] },
    { kind: "distance", at: [0, 4, 9, 8], amounts: [1, -1, 0, 1] },
    { kind: "turn", at: [-1, -1, 4, 6], amounts: [1, 2 * Math.PI] },
    { kind: "arcLength", at: [0, 2, 4, 8], amounts: [0.7, 1, 1] },
    { kind: "arcLength", at: [0, 2, 4, -1], amounts: [0.7, -1, 4] },
] as const).map(rule => ({ ...rule, constraint: 0, given: [] }));
const named = RULES.map((rule, at) => ({ name: `${rule.kind} ${at}`, rule }));

describe("the rules a sketch is made of", () => {
    it.each(named)("should give slopes that agree with what $name measures", ({ rule }) => {
        // Arrange
        const hair = 1e-6;
        const slopes = VALUES.map(() => 0);

        // Act
        ruleMiss(rule, VALUES, (value, slope) => {
            slopes[value] = slopes[value]! + slope;
        });

        // Assert
        VALUES.forEach((_, at) => {
            const moved = (by: number): number[] => VALUES.map((value, index) => (index === at ? value + by : value));
            expect(slopes[at], `value ${at}`).toBeCloseTo((ruleMiss(rule, moved(-hair)) - ruleMiss(rule, moved(hair))) / (2 * hair), 7);
        });
    });

    it.each(named)("should name every value $name depends on, and no other", ({ rule }) => {
        // Arrange
        const here = ruleMiss(rule, VALUES);

        // Act
        const felt = VALUES.flatMap((_, at) => (Math.abs(ruleMiss(rule, VALUES.map((value, index) => (index === at ? value + 0.037 : value))) - here) > 1e-12 ? [at] : []));

        // Assert
        expect(felt).toStrictEqual([...new Set(valuesOfRule(rule))].sort((first, second) => first - second));
    });

    it.each([1, -1])("should count how far a point is from a line on whichever side it lies, drawn on side %s", drawn => {
        // Arrange
        const beside = (y: number): number[] => [0, 0, 10, 0, 4, y];
        const rule: SketchRule = { kind: "side", at: [4, 0, 2, -1], amounts: [0, 3, drawn], constraint: 0, given: [] };

        // Act
        const misses = [3, -3, 1, -1, 5, 0].map(y => ruleMiss(rule, beside(y)));

        // Assert
        misses.forEach((miss, at) => expect(miss).toBeCloseTo([0, 0, 2, 2, -2, 3][at]!, 12));
    });

    it.each([1, -1])("should let a circle touch another from inside whichever of them is the larger, drawn as %s", drawn => {
        // Arrange
        const rule: SketchRule = { kind: "distance", at: [0, 2, 4, 5], amounts: [1, -1, 0, drawn], constraint: 0, given: [] };

        // Act
        const misses = [[7, 4], [4, 7], [5, 4]].map(radii => ruleMiss(rule, [3, 0, 0, 0, ...radii]));

        // Assert
        misses.forEach((miss, at) => expect(miss).toBeCloseTo([0, 0, -2][at]!, 12));
    });

    it("should measure a turn against the shorter of its lines", () => {
        // Act
        const shorter = shorterOfTurn({ kind: "turn", at: [0, 2, 4, 6], amounts: [0, Math.PI], constraint: 0, given: [] }, [0, 0, 3, 4, 1, 1, 1, 3]);

        // Assert
        expect(shorter).toBe(2);
    });

    it("should give no number for a turn of a line without a length", () => {
        // Act
        const miss = ruleMiss({ kind: "turn", at: [0, 0, 2, 4], amounts: [0, Math.PI], constraint: 0, given: [] }, VALUES);

        // Assert
        expect(miss).toBeNaN();
    });
});

describe("what a rule says about two values once others are known", () => {
    const linked = (...links: readonly (readonly [number, number, number])[]): SharedValues => {
        const known = new SharedValues(VALUES.length);
        for (const [first, second, shift] of links) {
            known.link({ first, second, shift });
        }
        return known;
    };
    const ground = VALUES.length;

    it.each([
        { name: "a distance along a level line", rule: RULES[2]!, known: linked([1, 3, 0]) },
        { name: "a distance along an upright line", rule: RULES[2]!, known: linked([0, 2, 0]) },
        { name: "a distance between points a fixed step apart", rule: RULES[2]!, known: linked([1, 3, 0.2]) },
        { name: "circles that touch, both radii known", rule: { ...RULES[3]!, amounts: [1, 1, 0] }, known: linked([0, 4, 0.1], [8, ground, 0.25], [9, ground, 0.15]) },
        { name: "a point beside a level line", rule: RULES[5]!, known: linked([1, 3, 0]) },
        { name: "a point beside an upright line", rule: RULES[5]!, known: linked([0, 2, 0]) },
        { name: "a circle on a level line", rule: RULES[6]!, known: linked([1, 3, 0], [8, ground, 0.25]) },
        { name: "a point on the side of a level line it lies on", rule: RULES[12]!, known: linked([1, 3, 0]) },
        { name: "a point on the side of an upright line it lies on", rule: RULES[13]!, known: linked([0, 2, 0]) },
        { name: "a circle inside a larger one", rule: RULES[15]!, known: linked([0, 4, 0.05], [8, ground, 0.25], [9, ground, 0.15]) },
        { name: "a circle about a smaller one", rule: RULES[16]!, known: linked([0, 4, 0.05], [8, ground, 0.25], [9, ground, 0.15]) },
        { name: "a line square to a level one", rule: RULES[7]!, known: linked([1, 3, 0]) },
        { name: "a line square to an upright one", rule: RULES[7]!, known: linked([4, 6, 0]) },
        { name: "a line along a level one", rule: { ...RULES[7]!, amounts: [0, Math.PI] }, known: linked([5, 7, 0]) },
        { name: "a middle of a known span", rule: RULES[9]!, known: linked([0, 2, 0.4]) },
        { name: "a far end from a middle", rule: RULES[9]!, known: linked([4, 0, 0.4]) },
        { name: "a near end from a middle", rule: RULES[9]!, known: linked([4, 2, -0.4]) },
    ])("should hold for $name", ({ rule, known }) => {
        // Act
        const link = ruleLink(rule, known, VALUES);
        const place = (value: number): number => known.shiftOf(value) + (known.rootOf(value) === known.rootOf(ground) ? 0 : VALUES[known.rootOf(value)]!);
        if (link !== undefined && link !== "settled") {
            known.link(link);
        }

        // Assert
        expect(link).toHaveProperty("shift");
        expect(ruleMiss(rule, VALUES.map((_, value) => place(value)))).toBeCloseTo(0, 12);
    });

    it.each([
        { name: "a distance between points a known way apart", rule: RULES[2]!, known: linked([0, 2, -0.7], [1, 3, 0]) },
        { name: "a point a known way from a level line", rule: RULES[5]!, known: linked([1, 3, 0], [5, 1, 0.3]) },
        { name: "a level and an upright line at a right angle", rule: RULES[7]!, known: linked([1, 3, 0], [4, 6, 0]) },
        { name: "a middle that is known already", rule: RULES[9]!, known: linked([0, 2, 0.4], [4, 2, 0.2]) },
    ])("should leave nothing to say for $name", ({ rule, known }) => {
        // Act
        const link = ruleLink(rule, known, VALUES);

        // Assert
        expect(link).toBe("settled");
    });

    it("should tell what is one of two ways from what is certain", () => {
        // Arrange
        const level = linked([1, 3, 0]);

        // Act
        const links = [RULES[0]!, RULES[2]!, RULES[5]!, RULES[12]!, RULES[7]!].map(rule => ruleLink(rule, level, VALUES));

        // Assert
        expect(links.map(link => typeof link === "object" && link.isChoice === true)).toStrictEqual([false, true, false, true, false]);
    });

    it.each([
        { name: "a slanted distance", rule: RULES[2]!, known: linked() },
        { name: "a distance shorter than the step it spans", rule: RULES[2]!, known: linked([1, 3, 0.9]) },
        { name: "circles of unknown size", rule: RULES[3]!, known: linked([0, 4, 0]) },
        { name: "a point beside a slanted line", rule: RULES[5]!, known: linked() },
        { name: "an angle that is no quarter turn", rule: RULES[8]!, known: linked([1, 3, 0]) },
        { name: "two slanted lines at a right angle", rule: RULES[7]!, known: linked() },
        { name: "a middle of three loose points", rule: RULES[9]!, known: linked() },
        { name: "two lengths that are equal", rule: RULES[4]!, known: linked([1, 3, 0], [5, 7, 0]) },
    ])("should be left to the search for $name", ({ rule, known }) => {
        // Act
        const link = ruleLink(rule, known, VALUES);

        // Assert
        expect(link).toBeUndefined();
    });
});
