export function callApp<T>(call: () => T): T | undefined {
    try {
        return call();
    } catch (error) {
        setTimeout(() => { throw error; });
        return undefined;
    }
}
