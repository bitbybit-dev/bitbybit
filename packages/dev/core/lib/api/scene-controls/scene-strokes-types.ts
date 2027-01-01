import type { Base } from "@bitbybit-dev/base";
import type { SceneRgb } from "./scene-style-types";

export type StrokeStrength = number | ((share: number) => number);

export type StrokeRow = readonly [offset: number, strength: number];

export type StrokeOffset = Base.Vector2;

export interface StrokeInk {
    readonly color: SceneRgb;
    readonly alpha: StrokeStrength;
}

export interface FilledArc {
    readonly inner: number;
    readonly outer: number;
    readonly from: number;
    readonly to: number;
    readonly innerAlpha: number;
    readonly outerAlpha: number;
}
