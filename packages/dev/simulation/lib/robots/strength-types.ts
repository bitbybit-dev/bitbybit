export type LinkWeightRow = readonly [mass: number, x: number, y: number, z: number];

export interface WeighedLinks {
    readonly links: readonly LinkWeightRow[];
}

export interface WeighedWhole {
    readonly mass: number;
    readonly shares: readonly number[];
}

export type ArmWeights = WeighedLinks | WeighedWhole;

export type ArmStrength = ArmWeights & {
    readonly torques?: readonly number[];
    readonly unlimited?: readonly number[];
    readonly sources: readonly string[];
};

export interface ArmAsked extends WeighedWhole {
    readonly payload: number;
    readonly perMeter: number;
}
