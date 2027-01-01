import type { RuleSet } from "../solve-types";

export type Spacing = readonly [number, number, number];

export const spacings = (points: number, spaced: readonly Spacing[]): RuleSet => ({
    values: 3 * points,
    rules: spaced.length,
    limits: 0,
    reads: rule => [spaced[rule]![0], spaced[rule]![1]].flatMap(point => [3 * point, 3 * point + 1, 3 * point + 2]),
    miss: (rule, values, takeSlope) => {
        const [first, second, wanted] = spaced[rule]!;
        const way = [0, 1, 2].map(axis => values[3 * second + axis]! - values[3 * first + axis]!);
        const length = Math.hypot(...way);
        way.forEach((part, axis) => {
            takeSlope?.(3 * second + axis, part / length);
            takeSlope?.(3 * first + axis, -part / length);
        });
        return wanted - length;
    },
    link: () => undefined,
});

export const CORNERS: readonly number[] = [0, 0, 0, 1.1, 0.1, 0, 0.4, 0.9, -0.1, 0.5, 0.2, 0.7];
export const ALL_PAIRS: readonly (readonly [number, number])[] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
