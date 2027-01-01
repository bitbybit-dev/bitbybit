import { describe, expect, it } from "vitest";
import { closestValues } from "./closest-values";
import type { ValueProblem } from "./solve-types";

interface Row {
    readonly miss: (values: ArrayLike<number>) => number;
    readonly slope: (values: ArrayLike<number>) => readonly number[];
}

interface ProblemParts {
    readonly values: number;
    readonly levels: readonly (readonly Row[])[];
    readonly limits?: readonly Row[];
    readonly low?: readonly number[];
    readonly high?: readonly number[];
}

const seeded = (seed: number): (() => number) => {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
};

const problemOf = ({ values, levels, limits = [], low, high }: ProblemParts): ValueProblem => {
    const rows = [...levels.flat(), ...limits];
    let now: ArrayLike<number> = [];
    let end = 0;
    return {
        values, limits: limits.length,
        levels: levels.map(level => (end += level.length)),
        low: Float64Array.from({ length: values }, (_, at) => low?.[at] ?? -Infinity),
        high: Float64Array.from({ length: values }, (_, at) => high?.[at] ?? Infinity),
        pace: new Float64Array(values).fill(1),
        measure: (given, errors) => {
            now = Float64Array.from(given);
            rows.forEach((row, at) => {
                errors[at] = row.miss(now);
            });
        },
        slopes: slopes => {
            rows.forEach((row, at) => slopes.set(row.slope(now), at * values));
        },
    };
};

const sumTo = (goal: number): Row => ({ miss: values => goal - values[0]! - values[1]!, slope: () => [1, 1] });
const valueAt = (at: number, goal: number, count: number): Row => ({ miss: values => goal - values[at]!, slope: () => Array.from({ length: count }, (_, index) => (index === at ? 1 : 0)) });
const onCircle = (radius: number): Row => ({
    miss: values => radius - Math.hypot(values[0]!, values[1]!),
    slope: values => {
        const length = Math.hypot(values[0]!, values[1]!);
        return [values[0]! / length, values[1]! / length];
    },
});
const distanceRow = (first: number, second: number, length: number, count: number): Row => ({
    miss: values => length - Math.hypot(values[2 * first]! - values[2 * second]!, values[2 * first + 1]! - values[2 * second + 1]!),
    slope: values => {
        const [x, y] = [values[2 * first]! - values[2 * second]!, values[2 * first + 1]! - values[2 * second + 1]!];
        const apart = Math.hypot(x, y);
        const slopes = new Array<number>(count).fill(0);
        slopes[2 * first] = x / apart;
        slopes[2 * first + 1] = y / apart;
        slopes[2 * second] = -x / apart;
        slopes[2 * second + 1] = -y / apart;
        return slopes;
    },
});
const closeTo = (received: ArrayLike<number>, expected: readonly number[], digits = 8): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((value, at) => expect(received[at]).toBeCloseTo(value, digits));
};

interface Plane {
    readonly slope: readonly [number, number, number];
    readonly goal: number;
}

interface Planes {
    readonly kept: readonly Plane[];
    readonly wanted: readonly Plane[];
    readonly limits: readonly Plane[];
}

const SAME = 1e-7;
const UNIT: readonly (readonly [number, number, number])[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const SIDES: readonly Plane[] = UNIT.flatMap(([x, y, z]) => [{ slope: [x, y, z], goal: 1 }, { slope: [-x, -y, -z], goal: 0 }] as const);

const randomPlanes = (random: () => number): Planes => {
    const whole = (): number => Math.round(random() * 6 - 3);
    const slope = (): Plane["slope"] => [whole(), whole(), whole()];
    return {
        kept: random() < 0.6 ? [{ slope: slope(), goal: 0 }] : [],
        wanted: Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({ slope: slope(), goal: whole() })),
        limits: random() < 0.5 ? [{ slope: slope(), goal: Math.round(random() * 3) }] : [],
    };
};

const alongPlane = ({ slope }: Plane, values: ArrayLike<number>): number => slope.reduce((sum, part, at) => sum + part * values[at]!, 0);

const rowOf = (plane: Plane): Row => ({ miss: values => plane.goal - alongPlane(plane, values), slope: () => plane.slope });

const planesProblem = ({ kept, wanted, limits }: Planes): ValueProblem =>
    problemOf({ values: 3, levels: [kept.map(rowOf), wanted.map(rowOf)], limits: limits.map(rowOf), low: [0, 0, 0], high: [1, 1, 1] });

const missOfPlanes = ({ wanted }: Planes, values: ArrayLike<number>): number => Math.hypot(...wanted.map(plane => plane.goal - alongPlane(plane, values)));

const isAllowed = ({ kept, limits }: Planes, values: ArrayLike<number>): boolean =>
    kept.every(plane => Math.abs(alongPlane(plane, values) - plane.goal) < SAME) && [...SIDES, ...limits].every(plane => alongPlane(plane, values) <= plane.goal + SAME);

const solvedBy = (rows: readonly (readonly number[])[]): number[] | undefined => {
    const left = rows.map(row => [...row]);
    for (let column = 0; column < left.length; column++) {
        const pivot = left.slice(column).reduce((best, row, at) => (Math.abs(row[column]!) > Math.abs(left[best]![column]!) ? column + at : best), column);
        [left[column], left[pivot]] = [left[pivot]!, left[column]!];
        const own = left[column]!;
        if (Math.abs(own[column]!) < 1e-11) {
            return undefined;
        }
        left.forEach((row, at) => {
            const share = at === column ? 0 : row[column]! / own[column]!;
            row.forEach((_, entry) => {
                row[entry] = row[entry]! - share * own[entry]!;
            });
        });
    }
    return left.map((row, at) => row[left.length]! / row[at]!);
};

const nearestByTrying = (planes: Planes): number => {
    const sides = [...SIDES, ...planes.limits];
    const misses = Array.from({ length: 2 ** sides.length }, (_, mask) => {
        const held = [...planes.kept, ...sides.filter((_side, at) => (mask >> at) % 2 === 1)];
        const pulls = UNIT.map((_, row) => [
            ...UNIT.map((_axis, column) => planes.wanted.reduce((sum, { slope }) => sum + slope[row]! * slope[column]!, row === column ? 1e-9 : 0)),
            ...held.map(({ slope }) => slope[row]!), planes.wanted.reduce((sum, { slope, goal }) => sum + slope[row]! * goal, 0),
        ]);
        const holds = held.map(({ slope, goal }, row) => [...slope, ...held.map((_, column) => (row === column ? -1e-12 : 0)), goal]);
        const values = held.length > UNIT.length + planes.kept.length ? undefined : solvedBy([...pulls, ...holds]);
        return values !== undefined && isAllowed(planes, values) ? missOfPlanes(planes, values) : Infinity;
    });
    return Math.min(...misses);
};

describe("the closest values that satisfy a problem", () => {
    it("should move no farther from the start than a rule asks", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[sumTo(10)]] }), [1, 3]);

        // Assert
        closeTo(found.values, [4, 6]);
        expect(found.isMet).toBe(true);
    });

    it("should leave values that already satisfy everything as they are, in no pass", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[sumTo(4)]] }), [1, 3]);

        // Assert
        expect(Array.from(found.values)).toEqual([1, 3]);
        expect(found.passes).toBe(0);
    });

    it("should stop a value at its bound and let the others take over", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[sumTo(10)]], high: [2, 20] }), [1, 3]);

        // Assert
        closeTo(found.values, [2, 8]);
        expect(found.isMet).toBe(true);
    });

    it("should bring a start outside its bounds inside before anything else", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[]], low: [0, 0], high: [2, 2] }), [-5, 9]);

        // Assert
        expect(Array.from(found.values)).toEqual([0, 2]);
    });

    it("should keep an earlier level exactly while a later one only comes near", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[onCircle(5)], [valueAt(0, 30, 2), valueAt(1, 40, 2)]] });

        // Act
        const found = closestValues(problem, [5, 0]);

        // Assert
        closeTo(found.values, [3, 4]);
        expect(found.areLevelsMet).toEqual([true, false]);
        expect(found.isMet).toBe(false);
        expect(Math.abs(Math.hypot(found.values[0]!, found.values[1]!) - 5)).toBeLessThan(1e-11);
    });

    it("should go on with every value once those that hold nothing have been brought near", () => {
        // Arrange
        const held: Row = { miss: values => 10 - values[0]! - values[1]!, slope: () => [1, 1, 0] };
        const apart: Row = { miss: values => 2 - values[0]! + values[1]!, slope: () => [1, -1, 0] };
        const limit: Row = { miss: values => 4 - values[0]! - values[1]!, slope: () => [1, 1, 0] };

        // Act
        const found = closestValues(problemOf({ values: 3, levels: [[held], [apart, valueAt(2, 5, 3)]], limits: [limit] }), [0, 0, 0]);

        // Assert
        closeTo(found.values, [3, 1, 5]);
        expect(found.areLevelsMet).toEqual([false, true]);
        expect(found.isCutShort).toBe(false);
    });

    it("should leave a place no pull holds: opposite its goal on a circle it still goes round to it", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[onCircle(1)], [valueAt(0, 3, 2), valueAt(1, 0, 2)]] });

        // Act
        const found = closestValues(problem, [-1, 0]);

        // Assert
        closeTo(found.values, [1, 0]);
    });

    it("should stay on its side of a limit and slide along it", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[valueAt(0, 5, 2), valueAt(1, 1, 2)]], limits: [sumTo(4)] });

        // Act
        const found = closestValues(problem, [0, 0]);

        // Assert
        closeTo(found.values, [4, 0]);
        expect(found.isMet).toBe(false);
    });

    it("should come back inside a limit it starts beyond", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[]], limits: [sumTo(4)] }), [5, 3]);

        // Assert
        closeTo(found.values, [3, 1]);
        expect(found.isMet).toBe(true);
    });

    it("should set out a triangle from the lengths of its sides", () => {
        // Arrange
        const sides = [distanceRow(0, 1, 3, 6), distanceRow(1, 2, 4, 6), distanceRow(2, 0, 5, 6)];

        // Act
        const found = closestValues(problemOf({ values: 6, levels: [sides] }), [0, 0, 2, 0.5, 2.2, 3]);

        // Assert
        expect(found.isMet).toBe(true);
        expect(Math.hypot(found.values[0]! - found.values[4]!, found.values[1]! - found.values[5]!)).toBeCloseTo(5, 9);
    });

    it("should share out what sides that cannot meet leave over, and say so", () => {
        // Arrange
        const sides = [distanceRow(0, 1, 1, 6), distanceRow(1, 2, 1, 6), distanceRow(2, 0, 5, 6)];

        // Act
        const found = closestValues(problemOf({ values: 6, levels: [sides] }), [0, 0, 1, 0.5, 2.2, 0]);

        // Assert
        expect(found.isMet).toBe(false);
        closeTo(Array.from(found.errors, Math.abs), [1, 1, 1], 6);
    });

    it("should stop after the passes it is given", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[sumTo(100)]] }), [1, 3], { passes: 2 });

        // Assert
        expect(found.passes).toBe(2);
        expect(found.isMet).toBe(false);
    });

    it("should reach a goal many times farther than its longest single step", () => {
        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[sumTo(1e5)]] }), [1, 3]);

        // Assert
        closeTo(found.values, [49999, 50001], 4);
        expect(found.isMet).toBe(true);
        expect(found.isCutShort).toBe(false);
    });

    it("should say that it was cut short only when passes ran out before it settled", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[sumTo(100)]] });

        // Act
        const [cut, settled] = [closestValues(problem, [1, 3], { passes: 2 }), closestValues(problemOf({ values: 2, levels: [[sumTo(100)]], high: [5, 5] }), [1, 3])];

        // Assert
        expect(cut.isCutShort).toBe(true);
        expect(settled.isCutShort).toBe(false);
        closeTo(settled.values, [5, 5]);
    });

    it("should let go of a bound it met on the way once holding it is wrong", () => {
        // Arrange
        const kept: Row = { miss: values => values[0]! - values[1]! - 2 * values[2]!, slope: () => [-1, 1, 2] };
        const wanted: Row = { miss: values => 3 - 2 * values[1]! + 2 * values[2]!, slope: () => [0, 2, -2] };

        // Act
        const found = closestValues(problemOf({ values: 3, levels: [[kept], [wanted]], low: [0, 0, 0], high: [1, 1, 1] }), [0, 0, 0]);

        // Assert
        closeTo(found.values, [1, 1, 0]);
        closeTo(found.misses, [0, 0, 1]);
    });

    it("should come as near as any allowed values can, compared with every way of holding bounds and limits", () => {
        // Arrange
        const random = seeded(21);
        const problems = Array.from({ length: 300 }, () => randomPlanes(random));

        // Act
        const found = problems.map(problem => closestValues(planesProblem(problem), [0, 0, 0]));

        // Assert
        problems.forEach((planes, at) => {
            const { values } = found[at]!;
            expect(isAllowed(planes, values)).toBe(true);
            expect(missOfPlanes(planes, values)).toBeLessThan(nearestByTrying(planes) + 1e-6);
        });
    });

    it("should end near the values it started from, not wherever its steps led", () => {
        // Arrange
        const wave: Row = { miss: values => 3 * Math.sin(values[0]!) - values[1]!, slope: values => [-3 * Math.cos(values[0]!), 1] };
        const start = [1, -4];
        const along = Array.from({ length: 20001 }, (_, at) => -10 + at / 1000);
        const nearest = Math.min(...along.map(x => Math.hypot(x - start[0]!, 3 * Math.sin(x) - start[1]!)));

        // Act
        const found = closestValues(problemOf({ values: 2, levels: [[wave]] }), start);

        // Assert
        expect(found.isMet).toBe(true);
        expect(Math.hypot(found.values[0]! - start[0]!, found.values[1]! - start[1]!)).toBeLessThan(nearest * 1.1);
    });

    it("should come back to the nearest of the values that satisfy a rule, whatever way it went", () => {
        // Arrange
        const wave = (height: number, times: number): Row => ({ miss: values => height * Math.sin(times * values[0]!) - values[1]!, slope: values => [-height * times * Math.cos(times * values[0]!), 1] });
        const cases = [{ height: 1, times: 3, start: [1, 2] }, { height: 2, times: 1.5, start: [0.4, -1] }, { height: 1.5, times: 2, start: [-0.7, 1.2] }];
        const awayFrom = ([x, y]: readonly number[], values: ArrayLike<number>): number => Math.hypot(values[0]! - x!, values[1]! - y!);
        const nearest = cases.map(({ height, times, start }) => Math.min(...Array.from({ length: 40001 }, (_, at) => awayFrom(start, [-4 + at / 5000, height * Math.sin(times * (-4 + at / 5000))]))));

        // Act
        const found = cases.map(({ height, times, start }) => closestValues(problemOf({ values: 2, levels: [[wave(height, times)]] }), start));

        // Assert
        cases.forEach(({ start }, at) => {
            expect(found[at]!.isMet).toBe(true);
            expect(awayFrom(start, found[at]!.values)).toBeLessThan(nearest[at]! + 1e-4);
        });
    });

    it("should leave a value that nothing asks to move where it is, however far out of reach the goal is", () => {
        // Arrange
        const problem = problemOf({ values: 3, levels: [[{ ...onCircle(5), slope: values => [...onCircle(5).slope(values), 0] }], [valueAt(0, 30, 3), valueAt(1, 40, 3)]] });

        // Act
        const found = closestValues(problem, [5, 0, 0.7]);

        // Assert
        closeTo(found.values, [3, 4, 0.7]);
    });

    it("should go on to the goals when a limit cannot be kept, and say that it was not", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[valueAt(1, 4, 2)]], limits: [{ miss: values => -1 - values[0]!, slope: () => [1, 0] }], low: [0, -9], high: [9, 9] });

        // Act
        const found = closestValues(problem, [3, 0]);

        // Assert
        closeTo(found.values, [0, 4]);
        expect(found.isWithinLimits).toBe(false);
        expect(found.areLevelsMet).toEqual([true]);
        expect(found.isMet).toBe(false);
    });

    it.each([1e-17, 1e-14])("should not be held back by a rule that leans on the values by rounding alone: %d", rounding => {
        // Arrange
        const alike: Row = { miss: values => values[1]! - values[0]!, slope: () => [1, -1] };
        const unfelt: Row = { miss: () => 0, slope: () => [rounding, 3 * rounding] };
        const problem = problemOf({ values: 2, levels: [[unfelt, alike], [valueAt(0, 1, 2)]] });

        // Act
        const found = closestValues(problem, [0, 0]);

        // Assert
        closeTo(found.values, [1, 1]);
        expect(found.isMet).toBe(true);
    });

    it("should share out limits that cannot all be kept, instead of keeping the one it starts within", () => {
        // Arrange
        const problem = problemOf({ values: 1, levels: [], limits: [{ miss: values => -1 - values[0]!, slope: () => [1] }, { miss: values => values[0]! - 3, slope: () => [-1] }] });

        // Act
        const found = closestValues(problem, [5]);

        // Assert
        closeTo(found.values, [1], 6);
        closeTo(found.misses, [Math.hypot(2, 2)], 6);
        expect(found.isCutShort).toBe(false);
    });

    it("should say that it was cut short on the way back inside a limit far off, and get there from the values it gave", () => {
        // Arrange
        const problem = problemOf({ values: 1, levels: [], limits: [valueAt(0, 0, 1)] });

        // Act
        const first = closestValues(problem, [200]);
        const second = closestValues(problem, first.values);

        // Assert
        expect(first).toMatchObject({ isCutShort: true, isWithinLimits: false });
        expect(second).toMatchObject({ isCutShort: false, isWithinLimits: true });
        closeTo(second.values, [0]);
    });

    it("should share out two lengths that cannot both be kept the same way with the bends of its rules at hand, measuring less", () => {
        // Arrange
        const CENTERS = [[0, 0], [3, 0]] as const;
        const wayFrom = (at: 0 | 1, values: ArrayLike<number>): readonly [number, number] => [values[0]! - CENTERS[at][0], values[1]! - CENTERS[at][1]];
        const from = (at: 0 | 1): Row => ({ miss: values => 1 - Math.hypot(...wayFrom(at, values)), slope: values => wayFrom(at, values).map(part => part / Math.hypot(...wayFrom(at, values))) });
        const counting = (): { readonly problem: ValueProblem; readonly now: () => ArrayLike<number>; readonly count: () => number } => {
            const problem = problemOf({ values: 2, levels: [[from(0), from(1)]] });
            let now: ArrayLike<number> = [];
            let count = 0;
            return { now: () => now, count: () => count, problem: { ...problem, measure: (values, errors) => {
                now = Float64Array.from(values);
                count++;
                problem.measure(values, errors);
            } } };
        };
        const [plain, bent] = [counting(), counting()];
        const bends = (shares: Float64Array, into: Float64Array): void => {
            ([0, 1] as const).forEach(row => {
                const [x, y] = wayFrom(row, bent.now());
                [y * y, -x * y, -x * y, x * x].forEach((part, at) => {
                    into[at] = into[at]! + shares[row]! * part / Math.hypot(x, y) ** 3;
                });
            });
        };

        // Act
        const [without, known] = [closestValues(plain.problem, [1.2, 0.9]), closestValues({ ...bent.problem, bends }, [1.2, 0.9])];

        // Assert
        closeTo(without.values, [1.5, 0], 6);
        closeTo(known.values, [1.5, 0], 6);
        expect(known.isMet).toBe(false);
        expect(bent.count()).toBeLessThan(plain.count());
    });

    it("should come back to the nearest pose of a closed chain also when rules repeat what others say", () => {
        // Arrange
        const goal = [2.2, 0.7, 0.9] as const;
        const jointsOf = (turns: ArrayLike<number>): readonly (readonly [number, number])[] => {
            const joints: [number, number][] = [[0, 0]];
            Array.from(turns).reduce((turned, turn) => {
                const [x, y] = joints.at(-1)!;
                joints.push([x + Math.cos(turned + turn), y + Math.sin(turned + turn)]);
                return turned + turn;
            }, 0);
            return joints;
        };
        const endOf = (turns: ArrayLike<number>): readonly [number, number] => jointsOf(turns).at(-1)!;
        const closing: readonly Row[] = [
            { miss: turns => goal[0] - endOf(turns)[0], slope: turns => jointsOf(turns).slice(0, 4).map(([, y]) => y - endOf(turns)[1]) },
            { miss: turns => goal[1] - endOf(turns)[1], slope: turns => jointsOf(turns).slice(0, 4).map(([x]) => endOf(turns)[0] - x) },
            { miss: turns => goal[2] - Array.from(turns).reduce((sum, turn) => sum + turn, 0), slope: () => [1, 1, 1, 1] },
        ];
        const nothing: Row = { miss: () => 0, slope: () => [0, 0, 0, 0] };

        // Act
        const [plain, repeating] = [closing, [...closing, nothing, nothing, nothing]].map(rows => closestValues(problemOf({ values: 4, levels: [rows] }), [-0.6, 0, -0.8, -1]));

        // Assert
        closeTo(plain!.values, [-1.303, 1.2352, 1.317, -0.3492], 3);
        closeTo(repeating!.values, Array.from(plain!.values));
    });

    it("should stay nearest to the values it is told to, wherever the search begins", () => {
        // Arrange
        const problem = problemOf({ values: 2, levels: [[sumTo(4)]] });

        // Act
        const found = closestValues(problem, [9, -3], { near: [1, 0] });

        // Assert
        closeTo(found.values, [2.5, 1.5]);
    });

    it("should come as near with the bends of its rules at hand, whichever of them hold and whichever cannot", () => {
        // Arrange
        const random = seeded(5);
        const between = (least: number, most: number): number => least + (most - least) * random();
        const bentBy = (parts: ProblemParts): ValueProblem => {
            const problem = problemOf(parts);
            const rows = [...parts.levels.flat(), ...parts.limits ?? []];
            let now = new Float64Array(parts.values);
            return { ...problem, measure: (values, errors) => {
                now = Float64Array.from(values);
                problem.measure(values, errors);
            }, bends: (shares, bends) => {
                const hair = 1e-5;
                now.forEach((_, at) => {
                    const [ahead, behind] = [hair, -hair].map(by => rows.map(row => row.slope(now.map((value, index) => (index === at ? value + by : value)))));
                    rows.forEach((_row, row) => {
                        for (let other = 0; other < parts.values; other++) {
                            const place = at * parts.values + other;
                            bends[place] = bends[place]! + shares[row]! * (ahead![row]![other]! - behind![row]![other]!) / (2 * hair);
                        }
                    });
                });
            } };
        };
        const drawn = Array.from({ length: 40 }, () => ({
            start: Array.from({ length: 6 }, () => between(-2, 2)),
            parts: {
                values: 6,
                levels: [[distanceRow(0, 1, between(1, 2), 6), distanceRow(1, 0, between(1, 2), 6)], [distanceRow(1, 2, between(1, 3), 6), valueAt(4, between(-9, 9), 6), valueAt(5, between(-9, 9), 6), valueAt(2, between(-9, 9), 6)]],
                limits: [{ miss: (values: ArrayLike<number>) => 5 - Math.hypot(values[4]!, values[5]!), slope: (values: ArrayLike<number>) => [0, 0, 0, 0, ...[4, 5].map(at => -values[at]! / Math.hypot(values[4]!, values[5]!))] }],
            },
        }));

        // Act
        const found = drawn.map(({ parts, start }) => [closestValues(problemOf(parts), start), closestValues(bentBy(parts), start)] as const);

        // Assert
        for (const [searched, known] of found) {
            expect(known).toMatchObject({ isWithinLimits: true, isCutShort: false, areLevelsMet: searched.areLevelsMet });
            closeTo(known.misses, searched.misses, 3);
        }
    });
});
