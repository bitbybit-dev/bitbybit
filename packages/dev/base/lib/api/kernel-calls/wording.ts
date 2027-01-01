/**
 * The singular or the plural of a word, whichever a count asks for.
 * @param count - How many there are
 * @param one - The word for one
 * @param many - The word for any other number
 * @returns The word that fits the count
 */
export function plural(count: number, one: string, many: string): string {
    return count === 1 ? one : many;
}

/**
 * Writes a count and its noun the way English does: `1 pose`, `3 poses`. For a noun whose plural
 * only adds an `s`.
 * @param count - How many there are
 * @param word - The noun for one
 * @returns The count and the noun
 */
export function counted(count: number, word: string): string {
    return `${count} ${plural(count, word, `${word}s`)}`;
}
