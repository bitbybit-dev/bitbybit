import type { StrokeOffset } from "./scene-strokes-types";

export interface KnobState {
    readonly alpha: number;
    readonly hot: number;
    readonly grab: number;
    readonly ways?: readonly StrokeOffset[] | undefined;
}
