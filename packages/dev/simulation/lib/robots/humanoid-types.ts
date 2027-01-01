export interface Block {
    readonly outline: readonly [depth: number, width: number];
    readonly corner?: number;
    readonly from: number;
    readonly to: number;
    readonly rounding?: number;
    readonly scales?: readonly (readonly [number, number])[];
}

export interface Limb {
    readonly profile: readonly (readonly [radius: number, height: number])[];
    readonly rounding: number;
}

export type MassShare = readonly [share: number, height: number];
