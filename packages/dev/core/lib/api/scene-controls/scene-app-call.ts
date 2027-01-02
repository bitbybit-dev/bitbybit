export function reportLater(mistake: unknown): void {
    setTimeout(() => { throw mistake; });
}

export function callApp<T>(call: () => T): T | undefined {
    try {
        return call();
    } catch (mistake) {
        reportLater(mistake);
        return undefined;
    }
}
