import { describe, expect, it } from "vitest";
import type * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { MathBitByBit } from "./math";

type Rule = Inputs.Math.ClosestValuesDto["misses"];

const math = new MathBitByBit();
const closeTo = (received: readonly number[], expected: readonly number[], digits = 8): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((value, at) => expect(received[at], `value ${at}`).toBeCloseTo(value, digits));
};
const onCircle = (radius: number): Rule => ([x, y]) => [Math.hypot(x!, y!) - radius];
const at = (goal: readonly number[]): Rule => values => values.map((value, index) => value - goal[index]!);

describe("the closest values that meet a set of rules", () => {
    it("should size a box for a volume and a shape, within the height it may have", () => {
        // Act
        const { values, met, settled, crossed } = math.closestValues({
            start: [100, 60, 40],
            misses: ([width, height, depth]) => [width! * height! * depth! / 1e6 - 0.33, (width! - 2 * height!) / 100],
            most: [Infinity, 70, Infinity],
        });

        // Assert
        expect({ met, settled, crossed }).toEqual({ met: true, settled: true, crossed: 0 });
        expect(values[0]! * values[1]! * values[2]!).toBeCloseTo(330000, 1);
        expect(values[0]).toBeCloseTo(2 * values[1]!, 5);
        expect(values[1]).toBeLessThanOrEqual(70);
    });

    it("should come to the same values with slopes it is given as with slopes it measures", () => {
        // Arrange
        const inputs: Inputs.Math.ClosestValuesDto = { start: [4, 1], misses: onCircle(5), limits: ([x]) => [3 - x!] };

        // Act
        const measured = math.closestValues(inputs);
        const given = math.closestValues({ ...inputs, slopes: ([x, y]) => [[x! / Math.hypot(x!, y!), y! / Math.hypot(x!, y!)]], limitSlopes: () => [[-1, 0]] });

        // Assert
        closeTo(measured.values, [3, 4], 6);
        closeTo(given.values, [3, 4], 6);
    });

    it("should hold an earlier level and bring a later one as near as it goes", () => {
        // Act
        const found = math.closestValues({ start: [5, 0], misses: values => [...onCircle(5)(values), ...at([30, 40])(values)], levels: [1, 2] });

        // Assert
        closeTo(found.values, [3, 4]);
        expect(found.met).toBe(false);
        expect(found.levels.map(({ met }) => met)).toEqual([true, false]);
        expect(found.levels[1]!.miss).toBeCloseTo(45, 8);
    });

    it("should move a value of a larger pace more, for the same good", () => {
        // Act
        const { values } = math.closestValues({ start: [0, 0], misses: ([x, y]) => [x! + y! - 5], paces: [2, 1] });

        // Assert
        closeTo(values, [4, 1]);
    });

    it("should ask for slopes with the very list the misses were asked for last, so a caller can keep its work", () => {
        // Arrange
        let last: number[] = [];
        const isSame: boolean[] = [];

        // Act
        math.closestValues({
            start: [4, 1],
            misses: values => {
                last = values;
                return onCircle(5)(values);
            },
            slopes: values => {
                isSame.push(values === last);
                return [[values[0]! / Math.hypot(...values), values[1]! / Math.hypot(...values)]];
            },
        });

        // Assert
        expect(isSame.length).toBeGreaterThan(0);
        expect(isSame).toEqual(isSame.map(() => true));
    });

    it("should never step to where a rule has no answer", () => {
        // Act
        const { values, met } = math.closestValues({ start: [9], misses: ([x]) => [Math.sqrt(x!) - 0.1] });

        // Assert
        expect(met).toBe(true);
        expect(values[0]).toBeCloseTo(0.01, 9);
    });

    it("should measure slopes only within the bounds", () => {
        // Arrange
        const asked: number[] = [];

        // Act
        math.closestValues({ start: [0], misses: ([x]) => { asked.push(x!); return [x! - 0.5]; }, least: [0], most: [1] });

        // Assert
        expect(Math.min(...asked)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...asked)).toBeLessThanOrEqual(1);
    });

    it("should look at how the rules bend only within the bounds", () => {
        // Arrange
        const asked: number[] = [];

        // Act
        const { values } = math.closestValues({ start: [0.9], misses: ([x]) => { asked.push(x!); return [2 - x! * x!]; }, slopes: ([x]) => [[-2 * x!]], least: [0], most: [1] });

        // Assert
        closeTo(values, [1]);
        expect(Math.max(...asked)).toBeLessThanOrEqual(1);
    });

    it.each<[string, Inputs.Math.ClosestValuesDto, readonly number[]]>([
        ["is flat past the bound the value rests on", { start: [3], least: [0], most: [3], misses: ([x]) => [5 - Math.min(x!, 3)] }, [3]],
        ["has no answer past a bound", { start: [0.5, 0.2], least: [-1, -1], most: [1, 1], misses: ([x, y]) => [Math.asin(x!) - 2, y!] }, [1, 0]],
        ["has an answer only between two bounds", { start: [3, 0], least: [0, -180], most: [4, 180], misses: ([side, angle]) => [Math.acos((8 - side! * side!) / 8) - 4, angle!] }, [4, 0]],
    ])("should come to an end where a rule %s", (_, inputs, expected) => {
        // Act
        const { values, settled } = math.closestValues(inputs);

        // Assert
        closeTo(values, expected, 5);
        expect(settled).toBe(true);
    });

    it("should leave the values at the start when nothing brings a rule nearer, however often it is asked", () => {
        // Arrange
        const misses: Rule = ([x]) => [1, x! - 0.5];

        // Act
        const first = math.closestValues({ start: [0.5, 3], misses });
        const again = math.closestValues({ start: first.values, misses });

        // Assert
        expect(first).toMatchObject({ values: [0.5, 3], met: false, settled: true });
        expect(again.values).toEqual([0.5, 3]);
    });

    it("should count a place where a rule gives no number later on as one to avoid", () => {
        // Act
        const { values } = math.closestValues({ start: [0], misses: ([x]) => [x! > 1 ? Number.NaN : x! - 3], slopes: ([x]) => [[x! > 1 ? Number.NaN : 1]] });

        // Assert
        expect(values[0]).toBeGreaterThan(0.9);
        expect(values[0]).toBeLessThanOrEqual(1);
    });

    it("should say that it stopped early, and go on from there when asked again", () => {
        // Arrange
        const inputs: Inputs.Math.ClosestValuesDto = { start: [1, 3], misses: ([x, y]) => [x! + y! - 100], passes: 2 };

        // Act
        const first = math.closestValues(inputs);
        const second = math.closestValues({ ...inputs, start: first.values, passes: 120 });

        // Assert
        expect(first).toMatchObject({ settled: false, met: false, passes: 2 });
        closeTo(second.values, [49, 51]);
        expect(second.settled).toBe(true);
    });

    it("should count a miss as met by the tolerance it is given", () => {
        // Arrange
        const circles: Rule = values => [...onCircle(5)(values), ...onCircle(5.001)(values)];

        // Act
        const verdicts = [1e-9, 0.01].map(tolerance => math.closestValues({ start: [4, 1], misses: circles, tolerance }).met);

        // Assert
        expect(verdicts).toEqual([false, true]);
    });

    it("should say how far a limit is crossed when it cannot be kept", () => {
        // Act
        const { crossed, met } = math.closestValues({ start: [3], misses: () => [], limits: ([x]) => [-1 - x!], least: [0] });

        // Assert
        expect(crossed).toBeCloseTo(1, 9);
        expect(met).toBe(false);
    });

    it.each<[string, Partial<Inputs.Math.ClosestValuesDto>, string]>([
        ["a start that is no list of numbers", { start: [Number.NaN, 0] }, "`start` holds NaN at position 0"],
        ["misses that are no numbers at the start", { misses: () => [Number.NaN] }, "`misses` has to give a list of finite numbers; at the start it gave [null]."],
        ["another number of misses later on", { misses: values => (values[0] === 0 ? [1] : [1, 2]) }, "`misses` gave 2 numbers where it has to give 1 number."],
        ["slopes of the wrong size", { slopes: () => [[1]] }, "`slopes` gave 1 number where it has to give 2 numbers."],
        ["slopes that are no numbers at the start", { slopes: () => [[1, Number.NaN]] }, "`slopes` has to give finite numbers; at the start it gave NaN."],
        ["slopes of limits that are no numbers at the start", { limits: () => [1], limitSlopes: () => [[Infinity, 1]] }, "`limitSlopes` has to give finite numbers; at the start it gave Infinity."],
        ["a least that lets no value in", { least: [Infinity, 0] }, "`least` has to hold 2 numbers, one for each value; -Infinity leaves a value open."],
        ["levels that do not add up", { levels: [1, 1] }, "`levels` adds up to 2 rules where `misses` gives 1."],
        ["bounds for another number of values", { least: [0] }, "`least` has to hold 2 numbers, one for each value; -Infinity leaves a value open."],
        ["a least above the most", { least: [0, 2], most: [1, 1] }, "`least` is above `most` at position 1."],
        ["a pace of nothing", { paces: [1, 0] }, "`paces` holds 0 at position 1"],
        ["paces for another number of values", { paces: [1] }, "`paces` holds 1 number for 2 values; it needs one for each."],
        ["no passes", { passes: 0 }, "`passes` must be a whole number 1 or more"],
        ["a tolerance of nothing", { tolerance: 0 }, "`tolerance` must be a finite number above 0"],
    ])("should refuse %s", (_, inputs, message) => {
        // Act
        const solve = (): Inputs.Math.ClosestValues => math.closestValues({ start: [0, 0], misses: ([x, y]) => [x! + y! - 1], ...inputs });

        // Assert
        expect(solve).toThrow(InputError);
        expect(solve).toThrow(message);
    });
});

describe("the singular values of a table", () => {
    it("should put the table together again from its parts", () => {
        // Arrange
        const rows = [[1, 2, 3, 4], [2, 1, 0, -1], [0.5, 0.5, 2, 1]];

        // Act
        const { sizes, left, right } = math.singularValues({ rows });

        // Assert
        const again = rows.map((row, i) => row.map((_, j) => sizes.reduce((sum, size, k) => sum + left[k]![i]! * size * right[k]![j]!, 0)));
        expect(sizes).toEqual([...sizes].sort((first, second) => second - first));
        rows.forEach((row, i) => closeTo(again[i]!, row, 12));
        right.forEach(direction => expect(Math.hypot(...direction)).toBeCloseTo(1, 12));
    });

    it("should give 0 for what a row only repeats, and no direction for it", () => {
        // Act
        const { sizes, right } = math.singularValues({ rows: [[1, 2, 3], [2, 4, 6], [0, 1, 0]] });

        // Assert
        expect(sizes.filter(size => size > 0)).toHaveLength(2);
        expect(sizes[2]).toBe(0);
        expect(right[2]).toEqual([0, 0, 0]);
    });

    it("should take a table without rows, one of nothing but 0 and one with more rows than columns", () => {
        // Act & Assert
        expect(math.singularValues({ rows: [] })).toEqual({ sizes: [], left: [], right: [] });
        expect(math.singularValues({ rows: [[0, 0]] }).sizes).toEqual([0]);
        closeTo(math.singularValues({ rows: [[3], [4]] }).sizes, [5, 0]);
    });

    it.each([1e200, 1e-200])("should measure rows %d times as large just as well", scale => {
        // Act
        const { sizes, left } = math.singularValues({ rows: [[3 * scale, 0], [4 * scale, 0], [0, scale]] });

        // Assert
        closeTo(sizes.map(size => size / scale), [5, 1, 0], 12);
        closeTo(left[0]!, [0.6, 0.8, 0], 12);
    });

    it("should refuse rows of different lengths", () => {
        // Act & Assert
        expect(() => math.singularValues({ rows: [[1, 2], [3]] })).toThrow("`rows[1]` holds 1 number where the first row holds 2.");
        expect(() => math.singularValues({ rows: [[1, Infinity]] })).toThrow(InputError);
    });
});

describe("evenly spread numbers", () => {
    it("should count in the base it is given, from where it is told", () => {
        // Act & Assert
        expect(math.haltonNumbers({ count: 5, base: 2 })).toEqual([0.5, 0.25, 0.75, 0.125, 0.625]);
        closeTo(math.haltonNumbers({ count: 3, base: 3 }), [1 / 3, 2 / 3, 1 / 9], 12);
        expect(math.haltonNumbers({ count: 2, base: 2, skip: 3 })).toEqual([0.125, 0.625]);
        expect(math.haltonNumbers({ count: 0 })).toEqual([]);
    });

    it("should leave no gap much wider than another", () => {
        // Act
        const sorted = math.haltonNumbers({ count: 100, base: 2 }).sort((first, second) => first - second);

        // Assert
        const gaps = [0, ...sorted].map((value, index) => ([...sorted, 1][index]!) - value);
        expect(Math.max(...gaps)).toBeLessThan(0.02);
    });

    it("should refuse a base below 2 and a count that is not whole", () => {
        // Act & Assert
        expect(() => math.haltonNumbers({ base: 1 })).toThrow("`base` must be a whole number 2 or more");
        expect(() => math.haltonNumbers({ count: 1.5 })).toThrow("`count` must be a whole number 0 or more");
    });
});
