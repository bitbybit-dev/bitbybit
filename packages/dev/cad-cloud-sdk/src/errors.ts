/** What a `BitbybitApiError` is made from. */
export interface BitbybitApiErrorOptions {
    code: string;
    message: string;
    statusCode: number;
    details?: unknown | undefined;
    requestId?: string | undefined;
}

export class BitbybitApiError extends Error {
    readonly code: string;
    readonly statusCode: number;
    readonly details?: unknown | undefined;
    readonly requestId?: string | undefined;

    constructor(opts: BitbybitApiErrorOptions) {
        super(opts.message);
        this.name = "BitbybitApiError";
        this.code = opts.code;
        this.statusCode = opts.statusCode;
        this.details = opts.details;
        this.requestId = opts.requestId;
    }
}
