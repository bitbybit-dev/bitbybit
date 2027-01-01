/**
 * Whether a value is an object with string keys: not null, and not an array.
 * @param value - The value to test
 * @returns Whether it is such an object
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The message of a thrown value: an error's own message, or anything else written as text.
 * @param thrown - What was thrown
 * @returns Its message
 */
export function messageOf(thrown: unknown): string {
    return thrown instanceof Error ? thrown.message : String(thrown);
}

/**
 * Whether a value is a number a calculation can use: not text, NaN or Infinity.
 * @param value - The value to test
 * @returns Whether it is such a number
 */
export function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

/**
 * Whether a value is a promise, or anything else that can be awaited for a value to come.
 * @param value - The value to test
 * @returns Whether it can be awaited
 */
export function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
    return isRecord(value) && typeof value["then"] === "function";
}
