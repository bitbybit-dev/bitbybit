/**
 * Waits for everything one step made in the background. When one of it fails, the rest is freed as it
 * comes in, so nothing is left that nobody was given.
 * @param given - What the step was given, which is never freed
 * @param free - Frees one of the things made
 * @param make - Makes them, and hands each to `keep` as soon as it is begun
 * @returns What was made
 * @beta
 */
export async function allMade(given: readonly unknown[], free: ((made: unknown) => void) | undefined, make: (keep: (made: unknown) => unknown) => readonly unknown[]): Promise<unknown[]> {
    const begun: unknown[] = [];
    try {
        return await Promise.all(make(made => {
            begun.push(made);
            return made;
        }));
    } catch (error) {
        if (free !== undefined) {
            const freeMade = (made: unknown): void => {
                if (!given.includes(made)) {
                    free(made);
                }
            };
            begun.forEach(made => { Promise.resolve(made).then(freeMade, () => undefined); });
        }
        throw error;
    }
}
