import type { Base } from "../../../inputs/base-inputs";

export interface HullFace {
    readonly order: number;
    readonly corners: readonly [number, number, number];
    readonly normal: Base.Vector3;
    readonly offset: number;
    readonly outside: number[];
    farthest: number;
    height: number;
}

export interface WaitingFace {
    readonly face: HullFace;
    readonly height: number;
}

export interface HullEdge {
    readonly from: number;
    readonly to: number;
}
