export interface FixedCodes {
    readonly literalCodes: Uint16Array;
    readonly literalBits: Uint8Array;
    readonly distanceCodes: Uint16Array;
    readonly lengthSymbols: Uint8Array;
    readonly distanceSymbols: Uint8Array;
}
