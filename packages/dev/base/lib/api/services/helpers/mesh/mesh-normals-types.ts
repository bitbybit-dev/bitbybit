export interface CornerWeights {
    readonly faces: Float64Array;
    readonly lengths: Float64Array;
    readonly weights: ArrayLike<number> | undefined;
    readonly cosine: number;
}

export interface CornerGroup {
    readonly from: number;
    readonly to: number;
    readonly isOneWay: boolean;
    readonly halves: readonly [number, number] | undefined;
}
