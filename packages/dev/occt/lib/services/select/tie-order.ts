/** OCCT's confusion tolerance: points nearer each other than this count as one. */
export const CONFUSION = 1e-7;

/** The tolerance the kernel's grouping takes as its confusion tolerance, which it never goes below. */
export const TIE_LEVEL = 0;

/** Whether the kernel groups at `tolerance` exactly as it groups elements level with each other. */
export function groupsAreLevels(tolerance: number): boolean {
    return tolerance <= CONFUSION;
}

function positionsIn(among: readonly number[] | undefined): (index: number) => number {
    if (among === undefined) {
        return index => index;
    }
    const positions = new Map<number, number>();
    among.forEach((index, at) => {
        if (!positions.has(index)) {
            positions.set(index, at);
        }
    });
    return index => positions.get(index) ?? index;
}

/** `items` in groups by `keyOf`, from the lowest, each within `tolerance` of the first in its group. */
export function levelsOf<T>(items: readonly T[], keyOf: (item: T) => number, tolerance: number): T[][] {
    const sorted = [...items].sort((a, b) => keyOf(a) - keyOf(b));
    const levels: T[][] = [];
    sorted.forEach(item => {
        const level = levels[levels.length - 1];
        if (level === undefined || keyOf(item) - keyOf(level[0]!) > tolerance) {
            levels.push([item]);
        } else {
            level.push(item);
        }
    });
    return levels;
}

/** The levels the kernel groups at its confusion tolerance, one after the other, each in the order its elements were chosen among. */
export function levelsInOrder(levels: readonly (readonly number[])[], among: readonly number[] | undefined): number[] {
    const positionOf = positionsIn(among);
    return levels.flatMap(level => [...level].sort((a, b) => positionOf(a) - positionOf(b)));
}

/**
 * Each group the kernel made, its elements level with each other, at the kernel's confusion
 * tolerance, kept in the order they were chosen among.
 */
export function groupsInOrder(groups: readonly (readonly number[])[], levels: readonly (readonly number[])[], among: readonly number[] | undefined): number[][] {
    const positionOf = positionsIn(among);
    const levelOf = new Map<number, number>();
    levels.forEach((level, rank) => level.forEach(index => levelOf.set(index, rank)));
    return groups.map(group => [...group].sort((a, b) => levelOf.get(a)! - levelOf.get(b)! || positionOf(a) - positionOf(b)));
}
