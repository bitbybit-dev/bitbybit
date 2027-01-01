import type { Base } from "@bitbybit-dev/base";
import type { NumberScale } from "./scene-numbers-types";
import type { StrokeOffset } from "./scene-strokes-types";
import type { SceneRgb } from "./scene-style-types";

export type ArrowScales = readonly [first: NumberScale, second: NumberScale, third: NumberScale];

export interface ArrowStand {
    readonly from: Base.Point3;
    readonly ways: readonly Base.Vector3[];
    readonly rest: Base.Vector3;
    readonly unitsPerNumber: number;
    readonly facing: Base.Vector3 | undefined;
    vectorOf(numbers: Base.Vector3): Base.Vector3;
    numbersOf(vector: Base.Vector3): Base.Vector3;
}

export interface ArrowReach {
    readonly back: number;
    readonly most: number;
}

export interface ArrowSeeming {
    readonly nothing: boolean;
    readonly ways: readonly Base.Vector3[];
}

export interface ArrowPull {
    readonly numbers: Base.Vector3;
    readonly way: Base.Vector3 | undefined;
    readonly seeming: ArrowSeeming;
}

export interface ArrowHand {
    readonly x: number;
    readonly y: number;
    readonly free: Base.Vector3;
    readonly unitsPerNumber: number;
    readonly scales: ArrowScales;
    readonly seeming: ArrowSeeming;
}

export interface ArrowFrame {
    readonly from: Base.Point3;
    readonly tip: Base.Point3;
    readonly start: Base.Point3 | undefined;
    readonly ways: readonly Base.Vector3[];
    readonly along: Base.Vector3 | undefined;
    readonly tone: SceneRgb;
    readonly hot: number;
    readonly grab: number;
    readonly visible: number;
}

export interface ArrowInk {
    readonly tone: SceneRgb;
    readonly heat: number;
    readonly visible: number;
}

export interface SeenArrow {
    readonly way: StrokeOffset;
    readonly pixels: number;
}
