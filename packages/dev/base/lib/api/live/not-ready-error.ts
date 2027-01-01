/**
 * What reading a live value fails with while its first answer is still being worked out.
 * @beta
 */
export class NotReadyError extends Error {
    constructor() {
        super("This live value has no answer yet, as it is worked out in the background. Check `ready` first, or read it in another live value, which waits for it.");
        this.name = "NotReadyError";
    }
}

/**
 * What reading a live value fails with once that was ended, as it never has an answer again.
 * @beta
 */
export class EndedError extends NotReadyError {
    constructor() {
        super();
        this.name = "EndedError";
        this.message = "This live value was ended, so it has no answer any more.";
    }
}
