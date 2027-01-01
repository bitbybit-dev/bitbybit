import type { Base } from "@bitbybit-dev/base";
import type { PadAxis } from "./pad-types";
import type { SceneArrowOptions, ScenePadOptions, SceneShapeOptions } from "./scene-kinds-types";
import type { NumberScale } from "./scene-numbers-types";

export type NumbersOptions = Pick<SceneArrowOptions | ScenePadOptions | SceneShapeOptions, "id" | "values" | "update">;

export type NumberSet = Base.Vector2 | Base.Vector3;

export type NumberScales<N extends NumberSet> = N extends Base.Vector3 ? readonly [first: NumberScale, second: NumberScale, third: NumberScale] : readonly [first: NumberScale, second: NumberScale];

export interface NumberSpot {
    readonly center: Base.Point3;
    readonly way: Base.Vector2;
    readonly out: number;
}

export interface NumberLabels {
    readonly at: Base.Point3;
    readonly note: string | undefined;
    readonly noteAlpha: number;
    readonly alpha: number;
    readonly spotOf: (axis: PadAxis) => NumberSpot;
}
