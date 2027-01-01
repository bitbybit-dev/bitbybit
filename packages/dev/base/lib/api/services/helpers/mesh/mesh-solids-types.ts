import type * as Inputs from "../../../inputs";

export type Quad = readonly [first: number, second: number, third: number, fourth: number];

export interface ExtrusionLevel {
    height: number;
    inset: number;
    scale: number;
    turn: number;
}

export interface ExtrusionShape {
    loops: readonly (readonly Inputs.Base.Point2[])[];
    depth: number;
    rounding: number;
    twist: number;
    segments: number;
    scales?: readonly Inputs.Base.Point2[] | undefined;
}
