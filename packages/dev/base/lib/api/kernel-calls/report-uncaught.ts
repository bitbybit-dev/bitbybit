/**
 * Tells of an error that nobody is there to catch, as the page tells of any other: its `error`
 * listeners hear of it, and the console shows it.
 * @param error - The error
 * @beta
 */
export const reportUncaught = (error: unknown): void => {
    if (typeof globalThis.reportError === "function") {
        globalThis.reportError(error);
    } else {
        console.error(error);
    }
};
